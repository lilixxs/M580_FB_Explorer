export interface DemoFileMeta {
  label: string
  fileName: string
}

export interface DemoFile extends DemoFileMeta {
  xml: string
}

export const DEMO_FILES: ReadonlyArray<DemoFileMeta> = [
  { label: '示例功能块 .xdb', fileName: 'LGF_DemoMotor.xdb' },
  { label: '示例程序段 .xst', fileName: 'Demo_Main.xst' },
  { label: '通讯功能块 .xdb', fileName: 'ModbusTCP_Client.xdb' }
]

export async function loadDemoXml(index: number): Promise<DemoFile> {
  const safeIndex = index >= 0 && index < DEMO_FILES.length ? index : 0
  const meta = DEMO_FILES[safeIndex]
  if (safeIndex === 0) {
    const { DEMO_XDB } = await import('./demoBuiltins')
    return { ...meta, xml: DEMO_XDB }
  }
  if (safeIndex === 1) {
    const { DEMO_XST } = await import('./demoBuiltins')
    return { ...meta, xml: DEMO_XST }
  }
  const { default: xml } = await import('../../fixtures/ModbusTCP_Client.xdb?raw')
  return { ...meta, xml }
}

/** Tree-shakeable re-exports for unit tests that parse built-in demo XML directly. */
export { DEMO_XDB, DEMO_XST } from './demoBuiltins'
