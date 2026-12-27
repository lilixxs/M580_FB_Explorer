import { createApp, nextTick, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as stCore from '../src/core/st'
import * as variableRefsCore from '../src/core/variableReferences'

const mockState = vi.hoisted(() => ({
  activeMouseHandler: null as
    | ((event: { target: { position: { lineNumber: number; column: number } | null } }) => void)
    | null,
  activeContentHandler: null as (() => void) | null,
  mockModelValue: ''
}))

function getWordAt(source: string, lineNumber: number, column: number) {
  const line = source.split(/\r\n|\r|\n/)[lineNumber - 1] ?? ''
  const idx = column - 1
  if (idx < 0 || idx >= line.length) return null
  if (!/[A-Za-z0-9_]/.test(line[idx])) return null
  let start = idx
  while (start > 0 && /[A-Za-z0-9_]/.test(line[start - 1])) start -= 1
  let end = idx + 1
  while (end < line.length && /[A-Za-z0-9_]/.test(line[end])) end += 1
  return {
    word: line.slice(start, end),
    startColumn: start + 1,
    endColumn: end + 1
  }
}

vi.mock('monaco-editor/esm/vs/editor/editor.worker?worker', () => ({
  default: class MockWorker {}
}))

vi.mock('../src/core/monacoCore', async () => {
  const monaco = await import('monaco-editor/esm/vs/editor/editor.api')
  return { monaco }
})
vi.mock('monaco-editor/esm/vs/basic-languages/xml/xml.contribution', () => ({}))

vi.mock('monaco-editor/esm/vs/editor/editor.api', () => {
  function makeModel(initialValue: string, initialLanguage: string) {
    let language = initialLanguage
    let disposed = false
    mockState.mockModelValue = initialValue
    return {
      getValue: () => mockState.mockModelValue,
      setValue: (next: string) => {
        mockState.mockModelValue = next
      },
      getLanguageId: () => language,
      isDisposed: () => disposed,
      dispose: () => {
        disposed = true
      },
      getWordAtPosition: (pos: { lineNumber: number; column: number }) =>
        getWordAt(mockState.mockModelValue, pos.lineNumber, pos.column),
      getLineCount: () => mockState.mockModelValue.split(/\r\n|\r|\n/).length,
      getLineMaxColumn: (line: number) =>
        (mockState.mockModelValue.split(/\r\n|\r|\n/)[line - 1]?.length ?? 0) + 1,
      getLineContent: (line: number) => mockState.mockModelValue.split(/\r\n|\r|\n/)[line - 1] ?? '',
      getEOL: () => '\n',
      findMatches: () => [],
      getFullModelRange: () => ({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }),
      _setLanguage: (next: string) => {
        language = next
      }
    }
  }

  return {
    KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512 },
    KeyCode: { KeyF: 36, KeyH: 38, KeyG: 37, KeyS: 49, KeyK: 41 },
    languages: {
      getLanguages: () => [],
      register: () => {},
      setMonarchTokensProvider: () => {},
      setLanguageConfiguration: () => {},
      registerCompletionItemProvider: () => ({ dispose: () => {} }),
      registerDocumentFormattingEditProvider: () => ({ dispose: () => {} }),
      CompletionItemKind: { Keyword: 1, Function: 2, Variable: 3, Snippet: 4 },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 }
    },
    editor: {
      defineTheme: () => {},
      createModel: (value: string, language: string) => makeModel(value, language),
      setModelLanguage: (model: ReturnType<typeof makeModel>, language: string) => {
        model._setLanguage(language)
      },
      create: (_el: HTMLElement, options: { value?: string; model?: ReturnType<typeof makeModel> | null }) => {
        let currentModel = options.model ?? makeModel(options.value ?? '', 'st')
        return {
          getValue: () => currentModel?.getValue() ?? '',
          setValue: (next: string) => {
            currentModel?.setValue(next)
          },
          getModel: () => currentModel,
          setModel: (nextModel: ReturnType<typeof makeModel> | null) => {
            currentModel = nextModel as ReturnType<typeof makeModel>
          },
          updateOptions: () => {},
          saveViewState: () => null,
          restoreViewState: () => {},
          setScrollTop: () => {},
          setScrollLeft: () => {},
          getPosition: () => ({ lineNumber: 1, column: 1 }),
          setPosition: () => {},
          revealPositionInCenter: () => {},
          focus: () => {},
          getSelection: () => null,
          setSelection: () => {},
          revealRangeInCenter: () => {},
          createDecorationsCollection: () => ({ set: () => {}, clear: () => {} }),
          onDidChangeModelContent: (cb: () => void) => {
            mockState.activeContentHandler = cb
            return { dispose: () => {} }
          },
          onDidChangeCursorPosition: () => ({ dispose: () => {} }),
          onMouseDown: (
            cb: (event: { target: { position: { lineNumber: number; column: number } | null } }) => void
          ) => {
            mockState.activeMouseHandler = cb
            return { dispose: () => {} }
          },
          addAction: () => ({ dispose: () => {} }),
          getAction: () => null,
          executeEdits: () => true,
          pushUndoStop: () => {},
          dispose: () => {}
        }
      }
    }
  }
})

import CodeEditor from '../src/components/CodeEditor.vue'
import { isSectionAnalysisStale, loadExchangeXml, selectSection } from '../src/actions'
import { state } from '../src/store'

function buildLargeStProgram(lineCount: number): string {
  const lines: string[] = [
    'tonRun(IN := xRun);',
    '(* xRun comment keyword *)',
    'IF tonRun.Q THEN',
    '  xOut := READ_VAR(1, xRun);',
    'END_IF;'
  ]
  for (let i = lines.length; i < lineCount; i += 1) {
    lines.push(`IF xRun THEN iCount := iCount + 1; END_IF; (* line ${i + 1} *)`)
  }
  const sourceA = lines.join('\n')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<STExchangeFile>
  <fileHeader company="Schneider Automation" product="Unity Pro XL V13.1" dateTime="date_and_time#2026-10-17-09:00:00" content="ST" DTDVersion="41"></fileHeader>
  <contentHeader name="LargeFB" version="0.0.1"></contentHeader>
  <program>
    <identProgram name="Main_ST" type="section" task="MAST"></identProgram>
    <STSource>${sourceA}</STSource>
  </program>
  <program>
    <identProgram name="Aux_ST" type="section" task="MAST"></identProgram>
    <STSource>xAux := xRun;</STSource>
  </program>
  <dataBlock>
    <variables name="tonRun" typeName="TON"></variables>
    <variables name="xRun" typeName="BOOL"></variables>
    <variables name="xOut" typeName="BOOL"></variables>
    <variables name="iCount" typeName="INT"></variables>
    <variables name="xAux" typeName="BOOL"></variables>
    <variables name="xNewVar" typeName="BOOL"></variables>
    <variables name="Q" typeName="BOOL"></variables>
    <variables name="IN" typeName="BOOL"></variables>
  </dataBlock>
</STExchangeFile>`
}

let app: App | undefined
let host: HTMLDivElement

async function mountEditor() {
  host = document.createElement('div')
  document.body.appendChild(host)
  const section = state.doc!.sections.find((s) => s.id === state.activeSectionId) ?? state.doc!.sections[0]
  app = createApp(CodeEditor, { section })
  app.mount(host)
  for (let i = 0; i < 40; i += 1) {
    await nextTick()
    if (mockState.activeMouseHandler) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

beforeEach(() => {
  mockState.activeMouseHandler = null
  mockState.activeContentHandler = null
  mockState.mockModelValue = ''
  state.doc = null
  state.calls = []
  state.variableReferences = []
  state.referenceView = 'calls'
  state.referenceFocusNonce = 0
  state.dirty = false
  state.dirtySections = {}
  state.activeSectionId = ''
  state.selectedVariableId = ''
  state.jump = null
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  vi.restoreAllMocks()
})

describe('CodeEditor click-to-link pre-filtering and reference cache reuse', () => {
  it('skips parsing in O(1) when clicking non-declared words on a 2000-line ST section', async () => {
    loadExchangeXml(buildLargeStProgram(2000), 'Large.xst')
    await mountEditor()
    expect(mockState.activeMouseHandler).not.toBeNull()

    const refSpy = vi.spyOn(variableRefsCore, 'extractVariableReferences')
    const callSpy = vi.spyOn(stCore, 'extractRawCalls')

    const start = performance.now()
    // Keyword `IF` on line 3 col 1
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 3, column: 1 } } })
    // Builtin `READ_VAR` on line 4 col 11
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 4, column: 11 } } })
    // Comment word `keyword` on line 2 col 17
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 2, column: 17 } } })
    // Numeric literal `1` on line 4 col 20
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 4, column: 20 } } })
    const elapsed = performance.now() - start

    expect(refSpy).not.toHaveBeenCalled()
    expect(callSpy).not.toHaveBeenCalled()
    expect(state.selectedVariableId).toBe('')
    expect(state.referenceView).toBe('calls')
    expect(elapsed).toBeLessThan(5)
  })

  it('hits cached state.variableReferences on clean 2000-line ST source without re-parsing', async () => {
    loadExchangeXml(buildLargeStProgram(2000), 'Large.xst')
    await mountEditor()
    const xRun = state.doc!.variables.find((v) => v.name === 'xRun')!

    const refSpy = vi.spyOn(variableRefsCore, 'extractVariableReferences')
    const callSpy = vi.spyOn(stCore, 'extractRawCalls')

    const start = performance.now()
    // Click `xRun` in `tonRun(IN := xRun);` on line 1 col 14
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 1, column: 14 } } })
    const elapsed = performance.now() - start

    expect(refSpy).not.toHaveBeenCalled()
    expect(callSpy).not.toHaveBeenCalled()
    expect(state.selectedVariableId).toBe(xRun.id)
    expect(state.referenceView).toBe('references')
    expect(state.jump).toBeNull()
    expect(elapsed).toBeLessThan(10)
  })

  it('preserves semantic exclusions for struct members, comments, and named call parameters', async () => {
    loadExchangeXml(buildLargeStProgram(50), 'Exclusions.xst')
    await mountEditor()

    const refSpy = vi.spyOn(variableRefsCore, 'extractVariableReferences')
    const callSpy = vi.spyOn(stCore, 'extractRawCalls')

    // `Q` in `IF tonRun.Q THEN` (line 3 col 11) — even though `Q` is a declared variable
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 3, column: 11 } } })
    expect(state.selectedVariableId).toBe('')

    // `xRun` inside comment `(* xRun comment keyword *)` (line 2 col 4)
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 2, column: 4 } } })
    expect(state.selectedVariableId).toBe('')

    // `IN` named parameter in `tonRun(IN := xRun);` (line 1 col 8) — even though `IN` is declared
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 1, column: 8 } } })
    expect(state.selectedVariableId).toBe('')

    expect(state.referenceView).toBe('calls')
    expect(refSpy).not.toHaveBeenCalled()
    expect(callSpy).not.toHaveBeenCalled()
  })

  it('incrementally refreshes only the edited section on first click and caches subsequent clicks', async () => {
    loadExchangeXml(buildLargeStProgram(20), 'Dirty.xst')
    const [sectionA, sectionB] = state.doc!.sections
    selectSection(sectionA.id)
    await mountEditor()

    const xNewVar = state.doc!.variables.find((v) => v.name === 'xNewVar')!
    const xOut = state.doc!.variables.find((v) => v.name === 'xOut')!

    // Simulate user typing in Monaco editor
    mockState.mockModelValue = `xNewVar := xOut;\n${mockState.mockModelValue}`
    mockState.activeContentHandler!()

    expect(state.dirtySections[sectionA.id]).toBe(true)
    expect(isSectionAnalysisStale(sectionA.id)).toBe(true)
    expect(isSectionAnalysisStale(sectionB.id)).toBe(false)

    const refSpy = vi.spyOn(variableRefsCore, 'extractVariableReferences')
    const callSpy = vi.spyOn(stCore, 'extractRawCalls')

    // First click on newly added `xNewVar` (line 1 col 1)
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 1, column: 1 } } })

    expect(refSpy).toHaveBeenCalledTimes(1)
    expect(callSpy).toHaveBeenCalledTimes(1)
    expect(state.selectedVariableId).toBe(xNewVar.id)
    expect(state.referenceView).toBe('references')
    expect(state.variableReferences.some((r) => r.sectionId === sectionA.id && r.targetId === xNewVar.id)).toBe(true)
    // Unsaved XML dirty state must remain true!
    expect(state.dirtySections[sectionA.id]).toBe(true)
    expect(state.dirty).toBe(true)
    expect(isSectionAnalysisStale(sectionA.id)).toBe(false)

    // Second click on `xOut` (line 1 col 12) in the same dirty section hits cache
    refSpy.mockClear()
    callSpy.mockClear()
    mockState.activeMouseHandler!({ target: { position: { lineNumber: 1, column: 12 } } })

    expect(refSpy).not.toHaveBeenCalled()
    expect(callSpy).not.toHaveBeenCalled()
    expect(state.selectedVariableId).toBe(xOut.id)
    expect(state.dirtySections[sectionA.id]).toBe(true)
  })
})
