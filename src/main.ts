import { createApp } from 'vue'
// Base TDesign theme tokens only; individual component styles load on demand with their subpath imports.
import 'tdesign-vue-next/es/style/index.css'
import './styles.css'
import App from './App.vue'
import { DEFAULT_LOCALE, i18n, initLocale, readStoredLocale } from './i18n'
import { installMcpBridge } from './core/mcp'
import { createMcpHandlers, getMcpState } from './mcpHandlers'

function mountApp(): void {
  const app = createApp(App)
  app.use(i18n)
  app.mount('#app')
  installMcpBridge(createMcpHandlers(), getMcpState)
}

if (readStoredLocale() === DEFAULT_LOCALE) {
  mountApp()
} else {
  void initLocale().finally(mountApp)
}
