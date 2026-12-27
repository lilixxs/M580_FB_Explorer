import { describe, expect, it } from 'vitest'
import { t } from '../src/i18n'
import { baseTypeName, isWideType, parseAddress, validateForExport, validateVariableName, validateTypeName, validateVariable } from '../src/core/validation'
import type { VariableDef } from '../src/types'

function variable(partial: Partial<VariableDef>): VariableDef {
  return {
    id: 'v',
    name: 'x',
    typeName: 'BOOL',
    category: 'IN',
    topologicalAddress: '',
    defaultValue: '',
    comment: '',
    initValue: '',
    positionPin: null,
    ...partial
  }
}

describe('validation', () => {
  it('rejects case-insensitive duplicates and new system pin names without blocking imported pins', () => {
    const existing = variable({ id: 'old', name: 'xRun' })
    expect(validateVariable(variable({ name: 'XRUN' }), [existing]).errors.join()).toContain('重复')
    expect(validateForExport([existing, variable({ id: 'new', name: 'XRUN' })]).errors.join()).toContain('重复')
    for (const name of ['EN', 'en', 'ENO', 'eno']) expect(validateVariableName(name)).toContain('系统引脚')
    const importedPin = variable({ id: 'pin', name: 'EN' })
    expect(validateVariable(importedPin, [importedPin], 'pin').errors).toEqual([])
    expect(validateVariable(variable({ id: 'old', name: 'EN' }), [existing], 'old').errors.join()).toContain('系统引脚')
  })
  it('validates custom, string, multidimensional and nested array type syntax', () => {
    for (const name of ['MotorStatus', 'BOOL', 'STRING[32]', 'ARRAY[-2..4, 1..3] OF DINT', 'ARRAY[0..1] OF ARRAY[0..2] OF MotorStatus']) {
      expect(validateTypeName(name), name).toBeNull()
    }
    for (const name of ['bad name', '1abc', 'ARRAY[4..2] OF INT', 'ARRAY[0..999999999999999999999] OF INT', 'STRING[0]', 'STRING[65536]']) {
      expect(validateTypeName(name), name).not.toBeNull()
    }
  })
  it('accepts IEC 61131-3 names and rejects hyphens, dots and spaces', () => {
    expect(validateVariableName('DB_LJB_B2A_1_DI1')).toBeNull()
    expect(validateVariableName('_tmp')).toBeNull()
    expect(validateVariableName('x-Start')).toContain('只允许')
    expect(validateVariableName('a.b')).toContain('只允许')
    expect(validateVariableName('')).toContain('不能为空')
  })

  it('resolves array element types for alignment checks', () => {
    expect(baseTypeName('ARRAY[0..9] OF DINT')).toBe('DINT')
    expect(isWideType('REAL')).toBe(true)
    expect(isWideType('ARRAY[0..3] OF UDINT')).toBe(true)
    expect(isWideType('INT')).toBe(false)
    expect(parseAddress('%MW100:8')).toMatchObject({ word: 100, hasTableSuffix: true })
  })

  it('warns about odd 32 bit addresses and invalid addresses', () => {
    const report = validateForExport([
      variable({ id: 'a', name: 'd1', typeName: 'DINT', topologicalAddress: '%MW101' }),
      variable({ id: 'b', name: 'd2', typeName: 'INT', topologicalAddress: '%MW3' }),
      variable({ id: 'c', name: 'd3', typeName: 'INT', topologicalAddress: 'MW100' })
    ])
    expect(report.warnings.some((warning) => warning.includes('奇数'))).toBe(true)
    expect(report.errors.some((error) => error.includes('拓扑地址格式非法'))).toBe(true)
  })

  it('matches case-insensitive and trimmed duplicate names while preserving each variable trimmed name', () => {
    const report = validateForExport([
      variable({ id: 'v1', name: '  xRun  ' }),
      variable({ id: 'v2', name: 'XRUN' })
    ])
    expect(report.errors).toEqual([
      t('core.validation.duplicateName', { name: 'xRun' }),
      t('core.validation.duplicateName', { name: 'XRUN' })
    ])
  })

  it('preserves shared-id and empty-id duplicate semantics and system pin checks in validateForExport', () => {
    // Two variables with the same non-empty id should not be flagged as duplicates of each other
    const sameIdReport = validateForExport([
      variable({ id: 'dup-id', name: 'xSame' }),
      variable({ id: 'dup-id', name: 'XSAME' })
    ])
    expect(sameIdReport.errors).toEqual([])

    // Two variables with empty id should not be flagged as duplicates of each other
    const emptyIdReport = validateForExport([
      variable({ id: '', name: 'xEmptyId' }),
      variable({ id: '', name: 'XEMPTYID' })
    ])
    expect(emptyIdReport.errors).toEqual([])

    // Empty id vs non-empty id with same normalized name should be flagged as duplicates
    const mixedEmptyIdReport = validateForExport([
      variable({ id: '', name: 'xMix' }),
      variable({ id: 'v2', name: 'XMIX' })
    ])
    expect(mixedEmptyIdReport.errors).toEqual([
      t('core.validation.duplicateName', { name: 'xMix' }),
      t('core.validation.duplicateName', { name: 'XMIX' })
    ])

    // Imported EN/ENO with non-empty id are allowed, whereas empty id triggers system pin error
    const pinsReport = validateForExport([
      variable({ id: 'pin-en', name: 'EN', category: 'IN' }),
      variable({ id: 'pin-eno', name: ' eno ', category: 'OUT' }),
      variable({ id: '', name: 'EN', category: 'IN' })
    ])
    expect(pinsReport.errors).toEqual([
      t('core.validation.duplicateName', { name: 'EN' }),
      t('core.validation.nameSystemPin')
    ])
  })

  it('preserves cross-category conflicts, error ordering, and deduplication', () => {
    const report = validateForExport([
      variable({ id: 'v1', name: 'xBad-Name', typeName: 'bad type', category: 'IN', topologicalAddress: 'MW10' }),
      variable({ id: 'v2', name: 'xBad-Name', typeName: 'bad type', category: 'OUT', topologicalAddress: 'MW10' })
    ])
    expect(report.errors).toEqual([
      t('core.validation.nameInvalid'),
      t('core.validation.typeSyntax'),
      t('core.validation.duplicateName', { name: 'xBad-Name' }),
      t('core.validation.addressSyntax', { address: 'MW10' }),
      t('core.validation.mixedCategories', { name: 'XBAD-NAME', first: 'IN', second: 'OUT' })
    ])
    expect(report.warnings).toEqual([])
  })

  it('validates 2000 variables in validateForExport without quadratic slowdown', () => {
    const variables: VariableDef[] = Array.from({ length: 2000 }, (_, index) =>
      variable({
        id: `v_${index}`,
        name: `Var_${index}`,
        typeName: index % 2 === 0 ? 'BOOL' : 'DINT',
        category: index % 3 === 0 ? 'IN' : index % 3 === 1 ? 'OUT' : 'PRIVATE',
        topologicalAddress: index % 50 === 0 ? `%MW${index * 2}` : ''
      })
    )
    const start = performance.now()
    const report = validateForExport(variables)
    const elapsedMs = performance.now() - start

    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(elapsedMs).toBeLessThan(200)
  })
})
