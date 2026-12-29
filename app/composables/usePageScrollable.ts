import { isPageScrollable } from '~/utils/page-scroll'

/**
 * Reactive "is the page taller than the viewport?" flag.
 *
 * Starts false (SSR and first paint) and measures after mount, on resize and
 * whenever the body resizes. The landing page uses it to show the Buy Me a
 * Coffee banner only once the page has more rows than fit on screen.
 */
export function usePageScrollable() {
  const scrollable = ref(false)
  let observer: ResizeObserver | null = null

  function measure() {
    if (!import.meta.client) return
    const doc = document.documentElement
    const body = document.body
    const scrollHeight = Math.max(doc?.scrollHeight ?? 0, body?.scrollHeight ?? 0)
    scrollable.value = isPageScrollable(scrollHeight, window.innerHeight)
  }

  onMounted(() => {
    measure()
    window.addEventListener('resize', measure)
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      observer = new ResizeObserver(measure)
      observer.observe(document.body)
    }
  })

  onBeforeUnmount(() => {
    if (!import.meta.client) return
    window.removeEventListener('resize', measure)
    observer?.disconnect()
    observer = null
  })

  return scrollable
}
