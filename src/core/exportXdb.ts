import { t } from '../i18n'
import type { ExportResult, ParsedDocument, ProgramSection, VariableCategory, VariableDef } from '../types'
import { stripVarBlocks } from './st'
import { dedupe, isWideType, parseAddress, validateForExport } from './validation'
import { parseXml, serializeDocument } from './xml'
import { createElement, createEmptyStProgram, createXdbSkeleton, timestampParts } from './xdbXmlBuilder'

export { timestampParts }

export class ExportValidationError extends Error {
  readonly errors: string[]

  constructor(errors: string[]) {
    super(t('core.exportXdb.validationFailed', { errors: errors.join('；') }))
    this.name = 'ExportValidationError'
    this.errors = errors
  }
}

const PIN_CATEGORIES: VariableCategory[] = ['IN', 'OUT', 'IN_OUT']

const CATEGORY_CONTAINERS: Partial<Record<VariableCategory, string>> = {
  IN: 'inputParameters',
  OUT: 'outputParameters',
  IN_OUT: 'inOutParameters',
  PUBLIC: 'publicLocalVariables',
  PRIVATE: 'privateLocalVariables'
}

export function sanitizeIdentifier(value: string, fallback = 'Exported_FB'): string {
  const cleaned = value.trim().replace(/[^A-Za-z0-9_\u00C0-\u00D6\u00D8-\u00DF\u00E0-\u00F6\u00F8-\u00FF]/g, '_')
  return cleaned.replace(/^_+/, '') || fallback
}

function alignAddress(variable: VariableDef, warnings: string[]): string {
  const address = variable.topologicalAddress.trim()
  if (!address) return ''
  if (!/^%MW/i.test(address)) return address
  if (!isWideType(variable.typeName)) return address
  const info = parseAddress(address)
  if (info.word === null || info.hasBitSuffix || info.hasTableSuffix) return address
  const word = info.word
  if (word % 2 === 0) return address
  const aligned = address.replace(/^(%[A-Z]{1,3}\d+)/, (prefix) => {
    return prefix.slice(0, -String(word).length) + String(word + 1)
  })
  warnings.push(
    t('core.exportXdb.addressAligned', { name: variable.name, address, aligned })
  )
  return aligned
}

export interface ExportOptions {
  now?: Date
  projectName?: string
  fileVersion?: string
}

export function buildXdb(document_: ParsedDocument, options: ExportOptions = {}): ExportResult {
  const report = validateForExport(document_.variables)
  if (report.errors.length > 0) {
    throw new ExportValidationError(report.errors)
  }

  const warnings = [...report.warnings]
  const fbName = sanitizeIdentifier(document_.fbName || document_.sections[0]?.name || 'Exported_FB')
  const { doc, fbSource } = createXdbSkeleton({
    fbName,
    comment: document_.comment,
    projectName: options.projectName ?? document_.projectName,
    fileVersion: options.fileVersion ?? document_.fileVersion,
    fbVersion: document_.fbVersion,
    now: options.now
  })

  const effectiveVariables: VariableDef[] = document_.variables.map((variable) => {
    if (variable.category === 'GLOBAL') {
      warnings.push(t('core.exportXdb.globalMerged', { name: variable.name }))
      return {
        ...variable,
        category: 'PRIVATE' as VariableCategory,
        initValue: variable.initValue.trim() || variable.defaultValue.trim()
      }
    }
    return variable
  })

  for (const category of ['IN', 'OUT', 'IN_OUT', 'PUBLIC', 'PRIVATE'] as VariableCategory[]) {
    const containerTag = CATEGORY_CONTAINERS[category]
    if (!containerTag) continue
    const items = effectiveVariables.filter((variable) => variable.category === category)
    if (items.length === 0) continue
    const container = doc.createElement(containerTag)
    fbSource.appendChild(container)
    items.forEach((variable, position) => {
      container.appendChild(buildVariableElement(doc, variable, PIN_CATEGORIES.includes(category) ? position + 1 : null, warnings))
    })
  }

  for (const section of document_.sections) {
    fbSource.appendChild(buildProgramElement(doc, section, warnings))
  }

  if (document_.sections.length === 0) {
    warnings.push(t('core.exportXdb.emptyBody'))
    fbSource.appendChild(createEmptyStProgram(doc, fbName))
  }

  const xml = serializeDocument(doc, { declaration: true })
  return { xml, fileName: `${fbName}.xdb`, warnings: dedupe(warnings) }
}

function buildVariableElement(
  doc: Document,
  variable: VariableDef,
  positionPin: number | null,
  warnings: string[]
): Element {
  const topologicalAddress = alignAddress(variable, warnings)
  const element = createElement(doc, 'variables', {
    name: variable.name.trim(),
    typeName: variable.typeName.trim(),
    topologicalAddress: topologicalAddress || undefined
  })

  const comment = variable.comment.trim()
  if (comment) {
    const commentElement = doc.createElement('comment')
    commentElement.textContent = comment.slice(0, 1024)
    element.appendChild(commentElement)
  }

  if (positionPin !== null) {
    element.appendChild(createElement(doc, 'attribute', { name: 'PositionPin', value: String(positionPin) }))
  }

  const initValue = variable.initValue.trim() || (variable.category === 'GLOBAL' ? variable.defaultValue.trim() : '')
  const effectiveInit = initValue
  if (effectiveInit) {
    element.appendChild(createElement(doc, 'variableInit', { value: effectiveInit }))
  }

  return element
}

function buildProgramElement(doc: Document, section: ProgramSection, warnings: string[]): Element {
  const program = createElement(doc, 'FBProgram', {
    name: sanitizeIdentifier(section.name, 'FBProgram')
  })

  if (section.language === 'ST') {
    const stripped = stripVarBlocks(section.stSource)
    if (stripped.removed > 0) {
      warnings.push(t('core.exportXdb.varStripped', { name: section.name, count: stripped.removed }))
    }
    const stSource = doc.createElement('STSource')
    stSource.textContent = `\n${stripped.source.replace(/\r\n?/g, '\n')}\n`
    program.appendChild(stSource)
    return program
  }

  if (!section.xmlSource.trim()) {
    warnings.push(t('core.exportXdb.nonStSkipped', { name: section.name }))
    return program
  }

  try {
    const wrapper = parseXml(`<wrapper>${section.xmlSource}</wrapper>`)
    for (const child of Array.from(wrapper.documentElement.children)) {
      if (child.tagName === 'identProgram') continue
      program.appendChild(doc.importNode(child, true))
    }
  } catch (error) {
    warnings.push(
      t('core.exportXdb.nonStParseFailed', { name: section.name, message: (error as Error).message })
    )
  }

  return program
}
