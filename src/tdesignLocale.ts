import { computed, shallowRef, watch } from 'vue'
import zhCN from 'tdesign-vue-next/es/locale/zh_CN'
import { locale, type LocaleCode } from './i18n'

interface TDesignLocalePack {
  readonly dialog: Record<string, unknown>
  readonly drawer: Record<string, unknown>
}

const localeLoaders: Partial<Record<LocaleCode, () => Promise<{ default: TDesignLocalePack }>>> = {
  en: () => import('tdesign-vue-next/es/locale/en_US'),
  'zh-TW': () => import('tdesign-vue-next/es/locale/zh_TW'),
  ja: () => import('tdesign-vue-next/es/locale/ja_JP'),
  ko: () => import('tdesign-vue-next/es/locale/ko_KR')
}

const localeCache = new Map<LocaleCode, TDesignLocalePack>([['zh-CN', zhCN]])
const currentPack = shallowRef<TDesignLocalePack>(zhCN)
let requestSeq = 0

export async function loadTDesignLocale(target: LocaleCode): Promise<TDesignLocalePack> {
  const cached = localeCache.get(target)
  if (cached) return cached
  const loader = localeLoaders[target]
  if (!loader) return zhCN
  const mod = await loader()
  const pack = mod.default ?? zhCN
  localeCache.set(target, pack)
  return pack
}

watch(
  locale,
  (target) => {
    const cached = localeCache.get(target)
    if (cached) {
      requestSeq += 1
      currentPack.value = cached
      return
    }
    const seq = ++requestSeq
    void loadTDesignLocale(target)
      .then((pack) => {
        if (seq !== requestSeq || locale.value !== target) return
        currentPack.value = pack
      })
      .catch(() => {
        if (seq !== requestSeq) return
        currentPack.value = zhCN
      })
  },
  { immediate: true }
)

export const componentLocale = computed(() => {
  const current = currentPack.value
  // These are the localized TDesign surfaces used by the application.
  return { dialog: { ...current.dialog }, drawer: { ...current.drawer } }
})
