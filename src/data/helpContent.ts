/**
 * Help sources are the repository README files, one per interface language.
 *
 * `README.md` is the Simplified Chinese document that GitHub shows by default; the other four
 * files carry the same structure in their own language. The interface renders the README of the
 * active language, so the README files are the only manual help source. Keep no separate help copy.
 */
import type { LocaleCode } from '../i18n'

/** README file that carries the help text of each interface language. */
export const HELP_README_FILES: Readonly<Record<LocaleCode, string>> = {
  'zh-CN': 'README.md',
  en: 'README.en.md',
  'zh-TW': 'README.zh-TW.md',
  ja: 'README.ja.md',
  ko: 'README.ko.md'
}

/**
 * Every README in the repository root, keyed by its path.
 *
 * The glob is lazy (`eager: false`) so README documents are split into separate async chunks and
 * only fetched when the user opens the help drawer or invokes `m580_get_help`.
 */
const readmeLoaders = import.meta.glob('../../README*.md', {
  eager: false,
  query: '?raw',
  import: 'default'
}) as Record<string, () => Promise<string>>

/** Document loaders keyed by file name, because the glob keys carry a relative directory. */
const loadersByFileName: ReadonlyMap<string, () => Promise<string>> = new Map(
  Object.entries(readmeLoaders).map(([path, loader]) => [
    path.slice(path.lastIndexOf('/') + 1),
    loader
  ])
)

const helpCache = new Map<string, string>()
const inFlightLoads = new Map<string, Promise<string>>()

async function loadByFileName(fileName: string): Promise<string | undefined> {
  const cached = helpCache.get(fileName)
  if (cached !== undefined) return cached
  const loader = loadersByFileName.get(fileName)
  if (!loader) return undefined
  const existing = inFlightLoads.get(fileName)
  if (existing) return existing
  const pending = loader()
    .then((content) => {
      if (content?.trim()) helpCache.set(fileName, content)
      return content
    })
    .finally(() => {
      inFlightLoads.delete(fileName)
    })
  inFlightLoads.set(fileName, pending)
  return pending
}

/**
 * Load the help Markdown of one language on demand.
 *
 * An unknown language or a README that is missing or fails to load falls back to Simplified
 * Chinese. A missing default help throws instead of publishing an empty help drawer.
 */
export async function loadHelpMarkdown(language: string): Promise<string> {
  const fileName = HELP_README_FILES[language as LocaleCode]
  if (fileName !== undefined) {
    try {
      const localized = await loadByFileName(fileName)
      if (localized?.trim()) return localized
    } catch {
      if (fileName === HELP_README_FILES['zh-CN']) {
        throw new Error('Missing default help document: README.md')
      }
    }
  }
  const fallback = await loadByFileName(HELP_README_FILES['zh-CN'])
  if (!fallback?.trim()) throw new Error('Missing default help document: README.md')
  return fallback
}

/** Return cached help Markdown synchronously if it was already loaded. */
export function getCachedHelpMarkdown(language: string): string | undefined {
  const fileName = HELP_README_FILES[language as LocaleCode] ?? HELP_README_FILES['zh-CN']
  return helpCache.get(fileName)
}
