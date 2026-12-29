/**
 * Is the page taller than the viewport? Pure check so the "more rows
 * (scrollable)" rule behind the Buy Me a Coffee banner can be unit tested
 * without a real browser layout engine.
 */
export function isPageScrollable(scrollHeight: number, viewportHeight: number): boolean {
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(viewportHeight)) return false
  return scrollHeight > viewportHeight
}
