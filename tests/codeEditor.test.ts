import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createNewBlockDocument,
  formatActiveSection,
  jumpToCall,
  loadDemoFile,
  loadExchangeXml,
  replaceInActiveSection,
  selectSection
} from '../src/actions'
import { setLocale } from '../src/i18n'
import { activeSection, state } from '../src/store'

interface MockViewState {
  position: { lineNumber: number; column: number }
  scrollTop: number
  scrollLeft: number
}

interface MockModel {
  id: number
  value: string
  language: string
  disposed: boolean
  getValue: ReturnType<typeof vi.fn<() => string>>
  setValue: ReturnType<typeof vi.fn<(v: string) => void>>
  getLanguageId: () => string
  isDisposed: () => boolean
  dispose: ReturnType<typeof vi.fn<() => void>>
  getLineCount: () => number
  getLineMaxColumn: (line: number) => number
  getLineContent: (line: number) => string
  getEOL: () => string
  getFullModelRange: () => { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
  findMatches: ReturnType<typeof vi.fn>
}

interface MockEditor {
  model: MockModel | null
  readOnly: boolean
  position: { lineNumber: number; column: number }
  scrollTop: number
  scrollLeft: number
  disposed: boolean
  decorationsClearCount: number
  decorationsSetCount: number
  contentListeners: Array<() => void>
  cursorListeners: Array<(e: { position: { lineNumber: number; column: number } }) => void>
  revealHistory: Array<{ model: MockModel | null; lineNumber: number; column: number }>
  getModel: () => MockModel | null
  setModel: ReturnType<typeof vi.fn<(model: MockModel | null) => void>>
  getValue: ReturnType<typeof vi.fn<() => string>>
  setValue: ReturnType<typeof vi.fn<(v: string) => void>>
  updateOptions: ReturnType<typeof vi.fn<(opts: { readOnly?: boolean }) => void>>
  saveViewState: ReturnType<typeof vi.fn<() => MockViewState>>
  restoreViewState: ReturnType<typeof vi.fn<(viewState: MockViewState | null) => void>>
  getPosition: () => { lineNumber: number; column: number }
  setPosition: ReturnType<typeof vi.fn<(pos: { lineNumber: number; column: number }) => void>>
  revealPositionInCenter: ReturnType<typeof vi.fn<(pos: { lineNumber: number; column: number }) => void>>
  setSelection: ReturnType<typeof vi.fn>
  revealRangeInCenter: ReturnType<typeof vi.fn>
  setScrollTop: (top: number) => void
  setScrollLeft: (left: number) => void
  focus: ReturnType<typeof vi.fn>
  getSelection: () => null
  getAction: () => null
  createDecorationsCollection: () => { clear: () => void; set: (items: unknown[]) => void }
  onDidChangeModelContent: (cb: () => void) => { dispose: () => void }
  onDidChangeCursorPosition: (cb: (e: { position: { lineNumber: number; column: number } }) => void) => { dispose: () => void }
  onMouseDown: () => { dispose: () => void }
  addAction: () => { dispose: () => void }
  dispose: ReturnType<typeof vi.fn<() => void>>
  simulateUserEdit: (nextValue: string) => void
}

const mockHarness = vi.hoisted(() => ({
  failLoad: false,
  modelCounter: 0,
  createdModels: [] as MockModel[],
  editors: [] as MockEditor[],
  createEditorCalls: 0,
  completionRegisterCalls: 0,
  formattingRegisterCalls: 0,
  registeredLanguages: new Set<string>(['xml']),
  reset() {
    this.failLoad = false
    this.modelCounter = 0
    this.createdModels = []
    this.editors = []
    this.createEditorCalls = 0
    this.completionRegisterCalls = 0
    this.formattingRegisterCalls = 0
    this.registeredLanguages = new Set<string>(['xml'])
  }
}))

vi.mock('monaco-editor/esm/vs/editor/editor.worker?worker', () => ({
  default: class FakeWorker {}
}))
vi.mock('monaco-editor/esm/vs/basic-languages/xml/xml.contribution', () => ({}))
vi.mock('../src/core/monacoCore', () => {
  function makeModel(initialValue: string, initialLanguage: string): MockModel {
    const model: MockModel = {
      id: ++mockHarness.modelCounter,
      value: initialValue,
      language: initialLanguage,
      disposed: false,
      getValue: vi.fn(() => model.value),
      setValue: vi.fn((v: string) => {
        model.value = v
      }),
      getLanguageId: () => model.language,
      isDisposed: () => model.disposed,
      dispose: vi.fn(() => {
        model.disposed = true
      }),
      getLineCount: () => model.value.split('\n').length,
      getLineMaxColumn: (line: number) => {
        const lines = model.value.split('\n')
        return (lines[line - 1]?.length ?? 0) + 1
      },
      getLineContent: (line: number) => model.value.split('\n')[line - 1] ?? '',
      getEOL: () => '\n',
      getFullModelRange: () => {
        const lines = model.value.split('\n')
        return {
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: lines.length,
          endColumn: (lines[lines.length - 1]?.length ?? 0) + 1
        }
      },
      findMatches: vi.fn(() => [])
    }
    mockHarness.createdModels.push(model)
    return model
  }

  return {
    monaco: {
      KeyMod: { CtrlCmd: 2048 },
      KeyCode: { KeyS: 49 },
      Range: class FakeRange {
        constructor(
          public startLineNumber: number,
          public startColumn: number,
          public endLineNumber: number,
          public endColumn: number
        ) {}
      },
      languages: {
        CompletionItemKind: { Variable: 1, Class: 2, Function: 3, Keyword: 4, Snippet: 5 },
        CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
        getLanguages: () => Array.from(mockHarness.registeredLanguages).map((id) => ({ id })),
        register: ({ id }: { id: string }) => {
          mockHarness.registeredLanguages.add(id)
        },
        setLanguageConfiguration: vi.fn(),
        setMonarchTokensProvider: vi.fn(),
        registerCompletionItemProvider: vi.fn(() => {
          mockHarness.completionRegisterCalls += 1
          return { dispose: vi.fn() }
        }),
        registerDocumentFormattingEditProvider: vi.fn(() => {
          mockHarness.formattingRegisterCalls += 1
          return { dispose: vi.fn() }
        })
      },
      editor: {
        defineTheme: vi.fn(),
        createModel: vi.fn((value: string, language: string) => makeModel(value, language)),
        setModelLanguage: vi.fn((model: MockModel, language: string) => {
          model.language = language
        }),
        create: vi.fn((_host: HTMLElement, options: { model?: MockModel | null; readOnly?: boolean }) => {
          if (mockHarness.failLoad) {
            throw new Error('Mock Monaco init failure')
          }
          mockHarness.createEditorCalls += 1
          const editor: MockEditor = {
            model: options.model ?? null,
            readOnly: Boolean(options.readOnly),
            position: { lineNumber: 1, column: 1 },
            scrollTop: 0,
            scrollLeft: 0,
            disposed: false,
            decorationsClearCount: 0,
            decorationsSetCount: 0,
            contentListeners: [],
            cursorListeners: [],
            revealHistory: [],
            getModel: () => editor.model,
            setModel: vi.fn((model: MockModel | null) => {
              editor.model = model
            }),
            getValue: vi.fn(() => editor.model?.value ?? ''),
            setValue: vi.fn((v: string) => {
              if (editor.model) {
                editor.model.value = v
                for (const cb of editor.contentListeners) cb()
              }
            }),
            updateOptions: vi.fn((opts: { readOnly?: boolean }) => {
              if (typeof opts.readOnly === 'boolean') editor.readOnly = opts.readOnly
            }),
            saveViewState: vi.fn(() => ({
              position: { ...editor.position },
              scrollTop: editor.scrollTop,
              scrollLeft: editor.scrollLeft
            })),
            restoreViewState: vi.fn((viewState: MockViewState | null) => {
              if (!viewState) return
              editor.position = { ...viewState.position }
              editor.scrollTop = viewState.scrollTop
              editor.scrollLeft = viewState.scrollLeft
            }),
            getPosition: () => ({ ...editor.position }),
            setPosition: vi.fn((pos: { lineNumber: number; column: number }) => {
              editor.position = { ...pos }
            }),
            revealPositionInCenter: vi.fn((pos: { lineNumber: number; column: number }) => {
              editor.revealHistory.push({
                model: editor.model,
                lineNumber: pos.lineNumber,
                column: pos.column
              })
            }),
            setSelection: vi.fn(),
            revealRangeInCenter: vi.fn(),
            setScrollTop: (top: number) => {
              editor.scrollTop = top
            },
            setScrollLeft: (left: number) => {
              editor.scrollLeft = left
            },
            focus: vi.fn(),
            getSelection: () => null,
            getAction: () => null,
            createDecorationsCollection: () => ({
              clear: () => {
                editor.decorationsClearCount += 1
              },
              set: () => {
                editor.decorationsSetCount += 1
              }
            }),
            onDidChangeModelContent: (cb: () => void) => {
              editor.contentListeners.push(cb)
              return { dispose: vi.fn() }
            },
            onDidChangeCursorPosition: (cb: (e: { position: { lineNumber: number; column: number } }) => void) => {
              editor.cursorListeners.push(cb)
              return { dispose: vi.fn() }
            },
            onMouseDown: () => ({ dispose: vi.fn() }),
            addAction: () => ({ dispose: vi.fn() }),
            dispose: vi.fn(() => {
              editor.disposed = true
            }),
            simulateUserEdit: (nextValue: string) => {
              if (!editor.model) throw new Error('No active model')
              editor.model.value = nextValue
              for (const cb of editor.contentListeners) cb()
            }
          }
          mockHarness.editors.push(editor)
          return editor
        })
      }
    }
  }
})

import CodeEditor from '../src/components/CodeEditor.vue'

const MULTI_SECTION_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<FBExchangeFile>
  <FBSource nameOfFBType="MultiSecFB">
    <inputParameters>
      <variables name="xRun" typeName="BOOL"></variables>
    </inputParameters>
    <FBProgram name="SecA">
      <STSource>xRun := TRUE;
SecB();
(* line 3 *)
(* line 4 *)</STSource>
    </FBProgram>
    <FBProgram name="SecB">
      <STSource>(* section B line 1 *)
xRun := FALSE;
HelperCall();
(* section B line 4 *)</STSource>
    </FBProgram>
    <FBProgram name="SecXml">
      <FBDSource><network></network></FBDSource>
    </FBProgram>
  </FBSource>
</FBExchangeFile>`

async function flushEditorMount(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10))
    await nextTick()
    if (!host.querySelector('.editor-note')?.textContent?.includes('正在加载')) break
  }
}

let app: App | undefined
let host: HTMLDivElement

function mountReactiveEditor(): void {
  host = document.createElement('div')
  document.body.appendChild(host)
  const Wrapper = defineComponent({
    setup() {
      return () => (activeSection.value ? h(CodeEditor, { section: activeSection.value }) : null)
    }
  })
  app = createApp(Wrapper)
  app.mount(host)
}

beforeEach(async () => {
  mockHarness.reset()
  await setLocale('zh-CN')
  loadExchangeXml(MULTI_SECTION_XML, 'MultiSecFB.xdb')
})

afterEach(() => {
  app?.unmount()
  app = undefined
  host?.remove()
})

describe('CodeEditor single Monaco instance with multi-ITextModel & sync guard', () => {
  it('reuses one Monaco instance across ST and XML section switches and preserves per-section models and viewState', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    expect(mockHarness.createEditorCalls).toBe(1)
    expect(mockHarness.createdModels).toHaveLength(1)
    const editor = mockHarness.editors[0]
    const [secA, secB, secXml] = state.doc!.sections

    // Position and scroll in section A.
    editor.position = { lineNumber: 3, column: 5 }
    editor.scrollTop = 120
    editor.decorationsClearCount = 0

    // Switch to section B.
    selectSection(secB.id)
    await nextTick()

    expect(mockHarness.createEditorCalls).toBe(1)
    expect(mockHarness.createdModels).toHaveLength(2)
    expect(editor.model).toBe(mockHarness.createdModels[1])
    expect(editor.readOnly).toBe(false)
    expect(editor.decorationsClearCount).toBeGreaterThanOrEqual(1)
    expect(editor.position).toEqual({ lineNumber: 1, column: 1 })
    expect(editor.scrollTop).toBe(0)

    // Switch to XML section: readOnly becomes true and language is xml.
    selectSection(secXml.id)
    await nextTick()

    expect(mockHarness.createEditorCalls).toBe(1)
    expect(mockHarness.createdModels).toHaveLength(3)
    expect(editor.model?.getLanguageId()).toBe('xml')
    expect(editor.readOnly).toBe(true)

    // Switch back to section A: cached model & viewState are restored without creating a new model.
    selectSection(secA.id)
    await nextTick()

    expect(mockHarness.createEditorCalls).toBe(1)
    expect(mockHarness.createdModels).toHaveLength(3)
    expect(editor.model).toBe(mockHarness.createdModels[0])
    expect(editor.readOnly).toBe(false)
    expect(editor.position).toEqual({ lineNumber: 3, column: 5 })
    expect(editor.scrollTop).toBe(120)
    expect(host.querySelector('.editor-head')?.textContent).toContain('行 3 : 列 5')
  })

  it('calls editor.getValue() only once per keystroke and never triggers redundant editor.setValue()', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    const editor = mockHarness.editors[0]
    editor.getValue.mockClear()
    editor.setValue.mockClear()

    editor.simulateUserEdit('xRun := TRUE;\n(* typed 1 *)')
    await nextTick()

    expect(editor.getValue).toHaveBeenCalledTimes(1)
    expect(editor.setValue).not.toHaveBeenCalled()
    expect(state.doc!.sections[0].stSource).toBe('xRun := TRUE;\n(* typed 1 *)')

    editor.simulateUserEdit('xRun := TRUE;\n(* typed 12 *)')
    await nextTick()

    expect(editor.getValue).toHaveBeenCalledTimes(2)
    expect(editor.setValue).not.toHaveBeenCalled()
  })

  it('still syncs external mutations from formatActiveSection and replaceInActiveSection into the active model', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    const editor = mockHarness.editors[0]
    editor.position = { lineNumber: 2, column: 3 }
    editor.setValue.mockClear()

    replaceInActiveSection('TRUE', 'FALSE')
    await nextTick()

    expect(editor.setValue).toHaveBeenCalledTimes(1)
    expect(editor.model?.value).toContain('xRun := FALSE;')
    expect(editor.position).toEqual({ lineNumber: 2, column: 3 })

    editor.setValue.mockClear()
    state.doc!.sections[0].stSource = 'if xRun then\nxRun:=FALSE;\nend_if;'
    await nextTick()
    expect(editor.setValue).toHaveBeenCalledTimes(1)

    editor.setValue.mockClear()
    formatActiveSection()
    await nextTick()
    expect(editor.setValue).toHaveBeenCalledTimes(1)
    expect(editor.model?.value).toContain('IF xRun THEN')
  })

  it('switches to the target section model before revealing line/column on cross-section jumps', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    const editor = mockHarness.editors[0]
    const secB = state.doc!.sections[1]
    const callInSecB = state.calls.find((call) => call.sectionId === secB.id)!
    expect(callInSecB).toBeTruthy()

    jumpToCall(callInSecB)
    await nextTick()

    expect(editor.revealHistory).toHaveLength(1)
    const reveal = editor.revealHistory[0]
    expect(reveal.model).toBe(editor.model)
    expect(reveal.model?.value).toContain('HelperCall();')
    expect(reveal.lineNumber).toBe(callInSecB.line)
    expect(reveal.column).toBe(callInSecB.column)
  })

  it('disposes all cached ITextModels when replacing the document or unmounting', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    const editor = mockHarness.editors[0]
    const [secA, secB, secXml] = state.doc!.sections
    selectSection(secB.id)
    await nextTick()
    selectSection(secXml.id)
    await nextTick()

    const firstDocModels = [...mockHarness.createdModels]
    expect(firstDocModels).toHaveLength(3)
    expect(firstDocModels.every((m) => !m.isDisposed())).toBe(true)

    // Loading a demo replaces state.doc and must dispose all previous models.
    await loadDemoFile(0)
    await nextTick()

    expect(firstDocModels.every((m) => m.isDisposed())).toBe(true)
    expect(mockHarness.createEditorCalls).toBe(1)
    expect(editor.model).not.toBeNull()
    expect(editor.model?.isDisposed()).toBe(false)

    // Creating a new block disposes the demo's models as well.
    const demoModel = editor.model!
    expect(createNewBlockDocument('NewBlockTest', '')).toBeNull()
    await nextTick()
    expect(demoModel.isDisposed()).toBe(true)
    const newBlockModel = editor.model!
    expect(newBlockModel.isDisposed()).toBe(false)

    // Unmounting disposes remaining models and the editor.
    app!.unmount()
    app = undefined
    expect(newBlockModel.isDisposed()).toBe(true)
    expect(editor.disposed).toBe(true)
    expect(secA.id).toBeTruthy()
  })

  it('refreshes localized formatting provider without recreating editor, models, or duplicate completion providers', async () => {
    mountReactiveEditor()
    await flushEditorMount()

    const editor = mockHarness.editors[0]
    const initialModel = editor.model!
    expect(mockHarness.completionRegisterCalls).toBe(1)
    expect(mockHarness.formattingRegisterCalls).toBe(1)

    await setLocale('en')
    await nextTick()

    expect(mockHarness.createEditorCalls).toBe(1)
    expect(mockHarness.completionRegisterCalls).toBe(1)
    expect(mockHarness.formattingRegisterCalls).toBe(2)
    expect(editor.model).toBe(initialModel)
    expect(initialModel.isDisposed()).toBe(false)
  })

  it('remains functional in fallback textarea mode across section switches', async () => {
    mockHarness.failLoad = true
    mountReactiveEditor()
    await flushEditorMount()

    const area = host.querySelector<HTMLTextAreaElement>('textarea.editor-fallback')!
    expect(area).toBeTruthy()
    expect(area.readOnly).toBe(false)
    expect(area.value).toContain('SecB();')

    const [, secB, secXml] = state.doc!.sections
    selectSection(secB.id)
    await nextTick()
    expect(area.readOnly).toBe(false)
    expect(area.value).toContain('HelperCall();')

    selectSection(secXml.id)
    await nextTick()
    expect(area.readOnly).toBe(true)
    expect(area.value).toContain('<FBDSource>')
  })
})
