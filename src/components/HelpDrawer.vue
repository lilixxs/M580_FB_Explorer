<script setup lang="ts">
import { ref, watch } from 'vue'
import { Drawer as TDrawer } from 'tdesign-vue-next/es/drawer'
import { locale, setLocale, t, type LocaleCode } from '../i18n'
import { setStatus } from '../actions'
import { state } from '../store'

const props = defineProps<{ visible: boolean }>()

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void
}>()

const renderedCache = new Map<LocaleCode, string>()
const helpHtml = ref('')
const loading = ref(false)
const errorMessage = ref('')
let requestSeq = 0

async function loadHelpFor(targetLocale: LocaleCode): Promise<void> {
  const cached = renderedCache.get(targetLocale)
  if (cached !== undefined) {
    requestSeq += 1
    helpHtml.value = cached
    errorMessage.value = ''
    loading.value = false
    return
  }

  const seq = ++requestSeq
  loading.value = true
  errorMessage.value = ''
  try {
    const [{ loadHelpMarkdown }, { renderMarkdown }] = await Promise.all([
      import('../data/helpContent'),
      import('../core/markdown')
    ])
    const markdown = await loadHelpMarkdown(targetLocale)
    if (seq !== requestSeq || !props.visible || locale.value !== targetLocale) return
    const html = renderMarkdown(markdown)
    renderedCache.set(targetLocale, html)
    state.helpMarkdown = markdown
    helpHtml.value = html
  } catch (error) {
    if (seq !== requestSeq) return
    const message = (error as Error).message || String(error)
    errorMessage.value = t('app.helpLoadFailed', { error: message })
    setStatus(errorMessage.value, 'error')
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(
  [() => props.visible, locale],
  ([visible, currentLocale]) => {
    if (!visible) return
    void loadHelpFor(currentLocale)
  },
  { immediate: true }
)

/**
 * README 语言导航链接在帮助抽屉内切换界面语言，不打开 Markdown 文件。
 * 该处理只改变语言：当前文档、ST 源码和「有修改」标记保持不变。
 */
async function onHelpLinkClick(event: MouseEvent): Promise<void> {
  const target = event.target
  if (!(target instanceof Element)) return
  const link = target.closest('[data-help-language]')
  if (!link) return
  event.preventDefault()
  const ok = await setLocale(String(link.getAttribute('data-help-language') ?? ''))
  if (!ok) {
    setStatus(t('app.localeLoadFailed'), 'error')
  }
}
</script>

<template>
  <TDrawer
    :visible="props.visible"
    :header="t('app.helpTitle')"
    size="min(760px, 96vw)"
    :footer="false"
    @update:visible="(value: boolean) => emit('update:visible', value)"
  >
    <div v-if="loading && !helpHtml" class="empty-hint" data-testid="help-loading">{{ t('app.helpLoading') }}</div>
    <div v-else-if="errorMessage" class="empty-hint" data-testid="help-error">{{ errorMessage }}</div>
    <div v-else class="markdown" v-html="helpHtml" @click="onHelpLinkClick"></div>
  </TDrawer>
</template>
