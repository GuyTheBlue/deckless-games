import type { MaybeRefOrGetter } from 'vue'
import { toValue } from 'vue'

/**
 * One call per page = the full SEO + social-card set (kanban:t_9a32987c@deckless-games):
 * title, description, keywords, author, robots, canonical, Open Graph and
 * Twitter Card tags. Replaces the bare useSeoMeta() calls so every page
 * carries matching og / twitter values, an absolute og:image and a
 * canonical URL derived from the route path (query strings excluded).
 */
export interface PageSeoOptions {
  title: MaybeRefOrGetter<string>
  description: MaybeRefOrGetter<string>
  /** Robots directive; defaults to index/follow. Error/utility pages pass 'noindex'. */
  robots?: string
  /** Social preview image path; defaults to the site 1200×630 OG image. */
  image?: string
  imageAlt?: string
  /** Open Graph type; defaults to 'website'. */
  type?: 'website' | 'article'
}

export function usePageSeo(options: PageSeoOptions) {
  const origin = useSiteOrigin()
  const route = useRoute()

  const url = computed(() => absoluteUrl(origin, route.path))
  const image = computed(() => absoluteUrl(origin, options.image ?? OG_IMAGE_PATH))
  const imageAlt = options.imageAlt ?? OG_IMAGE_ALT
  const robots = options.robots ?? 'index, follow'
  const type = options.type ?? OG_TYPE

  useSeoMeta({
    title: () => toValue(options.title),
    description: () => toValue(options.description),
    author: SITE_AUTHOR,
    robots,
    ogTitle: () => toValue(options.title),
    ogDescription: () => toValue(options.description),
    ogType: type,
    ogUrl: () => url.value,
    ogSiteName: SITE_NAME,
    ogImage: () => image.value,
    ogImageWidth: OG_IMAGE_WIDTH,
    ogImageHeight: OG_IMAGE_HEIGHT,
    ogImageAlt: imageAlt,
    ogImageType: OG_IMAGE_TYPE,
    ogLocale: OG_IMAGE_LOCALE,
    twitterCard: TWITTER_CARD,
    twitterTitle: () => toValue(options.title),
    twitterDescription: () => toValue(options.description),
    twitterImage: () => image.value,
    twitterImageAlt: imageAlt
  })

  useHead({
    meta: [
      { name: 'keywords', content: SEO_KEYWORDS_META }
    ],
    link: [{ rel: 'canonical', href: () => url.value }]
  })
}
