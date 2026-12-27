import type * as Monaco from 'monaco-editor'

let monacoPromise: Promise<typeof Monaco> | null = null
let xmlLanguagePromise: Promise<void> | null = null

/**
 * Load the minimal Monaco Editor runtime on demand.
 *
 * The worker class must be registered on `self.MonacoEnvironment` before `editor.api` is evaluated,
 * so the worker module is always imported and wired first. Subsequent calls reuse the in-flight or
 * resolved promise; a failed attempt resets the cache so later retries can succeed.
 */
export function loadMonaco(): Promise<typeof Monaco> {
  if (!monacoPromise) {
    monacoPromise = (async () => {
      const workerModule = await import('monaco-editor/esm/vs/editor/editor.worker?worker')
      const EditorWorker = workerModule.default
      ;(self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
        getWorker: () => new EditorWorker()
      }
      const { monaco } = await import('./monacoCore')
      return monaco
    })().catch((error) => {
      monacoPromise = null
      throw error
    })
  }
  return monacoPromise
}

/**
 * Load Monaco's built-in XML tokenizer on demand for non-ST read-only sections.
 *
 * Kept out of `loadMonaco()` so opening an ST section never fetches XML language chunks.
 */
export function ensureXmlLanguage(): Promise<void> {
  if (!xmlLanguagePromise) {
    xmlLanguagePromise = import('monaco-editor/esm/vs/basic-languages/xml/xml.contribution')
      .then(() => undefined)
      .catch((error) => {
        xmlLanguagePromise = null
        throw error
      })
  }
  return xmlLanguagePromise
}
