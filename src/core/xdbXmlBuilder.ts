/**
 * Shared `.xdb` XML skeleton constants and DOM builders used by both the new-document flow and
 * the exporter so both paths strictly emit the same Unity Pro XL / Control Expert exchange format.
 */

import { createXmlDocument } from './xml'

/** Project and version values used when a document carries none. */
export const DEFAULT_PROJECT_NAME = 'M580_FB_Explorer'
export const DEFAULT_FILE_VERSION = '0.0.1'
export const DEFAULT_FB_VERSION = '1.30'

/** `content` attribute of a `.xdb` file header; see `docs/requirements.md` section 4. */
export const XDB_FILE_CONTENT = '功能块源文件'

/** Fixed `<fileHeader>` protocol attributes required by Unity Pro XL V13.1. */
export const XDB_FILE_HEADER = {
  company: 'Schneider Automation',
  product: 'Unity Pro XL V13.1 - 180823C',
  content: XDB_FILE_CONTENT,
  DTDVersion: '41'
} as const

/** Fixed `<FBSource>` protection attributes emitted before variables and program sections. */
export const XDB_FB_SOURCE_ATTRIBUTES = [
  { name: 'TypePassword', value: '' },
  { name: 'TypeProtectionLevel', value: '2#0000_0000' },
  { name: 'IsTypePasswordCrypted', value: 'FALSE' }
] as const

export function timestampParts(date: Date): { dateTime: string; dt: string } {
  const pad = (value: number) => String(value).padStart(2, '0')
  const dateTime = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return { dateTime, dt: `dt#${dateTime}` }
}

export function createElement(
  doc: Document,
  tag: string,
  attributes: Record<string, string | undefined> = {}
): Element {
  const element = doc.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined) continue
    element.setAttribute(name, value)
  }
  return element
}

export interface XdbSkeletonOptions {
  fbName: string
  comment?: string
  projectName?: string
  fileVersion?: string
  fbVersion?: string
  now?: Date
}

export interface XdbSkeleton {
  doc: Document
  fbSource: Element
}

/**
 * Create the common `.xdb` DOM skeleton (`FBExchangeFile`, `fileHeader`, `contentHeader`,
 * `FBSource`, optional trimmed `comment`, and the 3 fixed protection `attribute` nodes).
 */
export function createXdbSkeleton(options: XdbSkeletonOptions): XdbSkeleton {
  const now = options.now ?? new Date()
  const { dateTime, dt } = timestampParts(now)
  const doc = createXmlDocument()

  const root = doc.createElement('FBExchangeFile')
  doc.appendChild(root)

  root.appendChild(
    createElement(doc, 'fileHeader', {
      company: XDB_FILE_HEADER.company,
      product: XDB_FILE_HEADER.product,
      dateTime: `date_and_time#${dateTime}`,
      content: XDB_FILE_HEADER.content,
      DTDVersion: XDB_FILE_HEADER.DTDVersion
    })
  )
  root.appendChild(
    createElement(doc, 'contentHeader', {
      name: options.projectName ?? DEFAULT_PROJECT_NAME,
      version: options.fileVersion ?? DEFAULT_FILE_VERSION,
      dateTime: `date_and_time#${dateTime}`
    })
  )

  const fbSource = createElement(doc, 'FBSource', {
    nameOfFBType: options.fbName,
    version: options.fbVersion || DEFAULT_FB_VERSION,
    dateTime: dt
  })
  root.appendChild(fbSource)

  const comment = (options.comment ?? '').trim()
  if (comment) {
    const commentElement = doc.createElement('comment')
    commentElement.textContent = comment
    fbSource.appendChild(commentElement)
  }

  for (const attr of XDB_FB_SOURCE_ATTRIBUTES) {
    fbSource.appendChild(createElement(doc, 'attribute', { name: attr.name, value: attr.value }))
  }

  return { doc, fbSource }
}

/** Create an empty ST `<FBProgram>` section with the placeholder newline expected by Control Expert. */
export function createEmptyStProgram(doc: Document, name: string): Element {
  const program = createElement(doc, 'FBProgram', { name })
  const stSource = doc.createElement('STSource')
  stSource.textContent = '\n'
  program.appendChild(stSource)
  return program
}
