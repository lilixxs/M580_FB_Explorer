/**
 * Build a brand new, empty function block document (.xdb) without a file on disk.
 *
 * The XML is assembled with the same DOM factory the exporter uses (`core/xml.ts`) so the result
 * obeys the repository exchange rules: UTF-8, `company="Schneider Automation"`,
 * `product="Unity Pro XL V13.1 - 180823C"`, `DTDVersion="41"`, an explicit XML declaration and no
 * self closing tags. The single ST program section is empty and holds no `VAR` declaration block.
 *
 * The generated XML is fed straight back through `parseExchange`, so the new document flows through
 * the ordinary variable / ST editor / save / export / re-parse path.
 */

import { NAME_RE, type ParsedDocument } from '../types'
import { t } from '../i18n'
import { parseExchange } from './parseExchange'
import { serializeDocument } from './xml'
import {
  DEFAULT_FB_VERSION,
  DEFAULT_FILE_VERSION,
  DEFAULT_PROJECT_NAME,
  createEmptyStProgram,
  createXdbSkeleton
} from './xdbXmlBuilder'

export { DEFAULT_FB_VERSION, DEFAULT_FILE_VERSION, DEFAULT_PROJECT_NAME }

export interface NewBlockOptions {
  /** Function block type name; must satisfy `validateBlockName`. */
  fbName: string
  /** Optional function block comment; an empty comment omits the `<comment>` node. */
  comment?: string
  projectName?: string
  fileVersion?: string
  now?: Date
}

/**
 * Validate a function block type name.
 *
 * Returns `null` when the name is usable, otherwise a Chinese message for the caller to display.
 * `EN` and `ENO` are rejected because Control Expert reserves them as system pins.
 */
export function validateBlockName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return t('app.newBlock.nameRequired')
  if (!NAME_RE.test(trimmed)) {
    return t('app.newBlock.nameInvalid')
  }
  if (['EN', 'ENO'].includes(trimmed.toUpperCase())) {
    return t('app.newBlock.nameReserved')
  }
  return null
}

/** Serialize an empty .xdb: no variables and one empty ST program section. */
export function buildEmptyXdbXml(options: NewBlockOptions): string {
  const name = options.fbName.trim()
  const { doc, fbSource } = createXdbSkeleton({
    fbName: name,
    comment: options.comment,
    projectName: options.projectName,
    fileVersion: options.fileVersion,
    now: options.now
  })

  // One empty ST program section; the parser normalizes the placeholder newline away.
  fbSource.appendChild(createEmptyStProgram(doc, name))

  return serializeDocument(doc, { declaration: true })
}

/**
 * Build and parse an empty function block document.
 *
 * Throws when the name is invalid or the generated XML cannot be parsed; callers surface the
 * message instead of installing a broken document.
 */
export function createEmptyDocument(options: NewBlockOptions): ParsedDocument {
  const error = validateBlockName(options.fbName)
  if (error) throw new Error(error)
  const name = options.fbName.trim()
  return parseExchange(buildEmptyXdbXml(options), `${name}.xdb`)
}
