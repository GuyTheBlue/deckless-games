// @vitest-environment nuxt
/**
 * usePageSeo head-tag tests (kanban:t_9a32987c@deckless-games).
 *
 * Mounts a probe component that calls usePageSeo() and checks that the full
 * social-card + SEO set lands in the document head: title, description,
 * keywords, author, robots, canonical link, Open Graph and Twitter Card tags
 * (with absolute URLs built from the site origin).
 */
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { usePageSeo } from '../../app/composables/usePageSeo'

function meta(selector: string): string | null {
  return document.head.querySelector<HTMLMetaElement>(selector)?.getAttribute('content') ?? null
}

function link(selector: string): string | null {
  return document.head.querySelector<HTMLLinkElement>(selector)?.getAttribute('href') ?? null
}

const Probe = defineComponent({
  setup() {
    usePageSeo({
      title: 'Probe Page — Deckless Card Bored Games',
      description: 'Probe description with card games and no lights needed.'
    })
    return () => h('div', { 'data-probe': true })
  }
})

describe('usePageSeo — head tags', () => {
  it('writes title, description, keywords, author, robots, canonical, OG and Twitter tags', async () => {
    const wrapper = await mountSuspended(Probe)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(wrapper.find('[data-probe]').exists()).toBe(true)

    expect(document.title).toBe('Probe Page — Deckless Card Bored Games')
    expect(meta('meta[name="description"]')).toBe('Probe description with card games and no lights needed.')
    expect(meta('meta[name="keywords"]')).toContain('card games')
    expect(meta('meta[name="keywords"]')).toContain('virtual card games')
    expect(meta('meta[name="keywords"]')).toContain('trivia card games')
    expect(meta('meta[name="keywords"]')).toContain('no lights needed card games')
    expect(meta('meta[name="author"]')).toBe('Guy Meaker')
    expect(meta('meta[name="robots"]')).toBe('index, follow')

    // Open Graph — full card set, absolute URLs.
    expect(meta('meta[property="og:title"]')).toBe('Probe Page — Deckless Card Bored Games')
    expect(meta('meta[property="og:description"]')).toBe('Probe description with card games and no lights needed.')
    expect(meta('meta[property="og:type"]')).toBe('website')
    expect(meta('meta[property="og:site_name"]')).toBe('Deckless Card Bored Games')
    expect(meta('meta[property="og:url"]')).toMatch(/^https?:\/\/.+\//)
    expect(meta('meta[property="og:image"]')).toMatch(/^https?:\/\/.+\/og\/og-image\.png$/)
    expect(meta('meta[property="og:image:width"]')).toBe('1200')
    expect(meta('meta[property="og:image:height"]')).toBe('630')
    expect(meta('meta[property="og:image:alt"]')).toContain('Deckless Card Bored Games')

    // Twitter Card — summary_large_image with the same title/description/image.
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(meta('meta[name="twitter:title"]')).toBe('Probe Page — Deckless Card Bored Games')
    expect(meta('meta[name="twitter:description"]')).toBe('Probe description with card games and no lights needed.')
    expect(meta('meta[name="twitter:image"]')).toMatch(/^https?:\/\/.+\/og\/og-image\.png$/)

    // Canonical URL.
    expect(link('link[rel="canonical"]')).toMatch(/^https?:\/\/.+\//)

    wrapper.unmount()
  })

  it('honours a robots override (noindex for private pages)', async () => {
    const NoindexProbe = defineComponent({
      setup() {
        usePageSeo({
          title: 'Private — Deckless Card Bored Games',
          description: 'Private page.',
          robots: 'noindex, nofollow'
        })
        return () => h('div')
      }
    })

    const wrapper = await mountSuspended(NoindexProbe)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(meta('meta[name="robots"]')).toBe('noindex, nofollow')
    wrapper.unmount()
  })
})
