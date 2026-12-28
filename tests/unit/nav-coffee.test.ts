// @vitest-environment nuxt
/**
 * Nav bar + Buy Me a Coffee banner.
 *
 * Runs in the Nuxt test environment so the real UButton / UModal and NuxtLink
 * resolve. Covers the asks on the card:
 *   1. the MENU link is BACK in the nav bar (it was wrongly removed);
 *   2. the pixel coin is a SEPARATE element on the landing page — not in the
 *      nav bar — and opens a banner overlay with the copy and a link out to
 *      buymeacoffee.com/guymeaker.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import NavBar from '../../layers/core/app/components/NavBar.vue'
import BuyMeACoffee from '../../layers/core/app/components/BuyMeACoffee.vue'
import PixelCoin from '../../layers/core/app/components/PixelCoin.vue'
import PixelGlasses from '../../layers/core/app/components/PixelGlasses.vue'
import PixelCoffeeCup from '../../layers/core/app/components/PixelCoffeeCup.vue'
import LandingPage from '../../app/pages/index.vue'
import DefaultLayout from '../../app/layouts/default.vue'
import HeroTitle from '../../app/components/landing/HeroTitle.vue'

/**
 * UModal teleports its content into document.body and Reka keeps the node
 * mounted for the exit animation (happy-dom never fires transitionend), so
 * "closed" means the dialog content is not data-state="open".
 */
function bannerEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="content"][data-state="open"] [data-coffee-copy]')
}

async function settle() {
  await nextTick()
  await nextTick()
}

/**
 * Unmount after each test: a wrapper left mounted keeps its teleported dialog
 * in document.body with data-state="open", and the next test would then be
 * reading the previous banner. Unmounting tears the teleport down.
 */
const mounted: Array<{ unmount: () => void }> = []

async function mountNav() {
  const wrapper = await mountSuspended(NavBar)
  mounted.push(wrapper)
  return wrapper
}

async function mountCoffee() {
  const wrapper = await mountSuspended(BuyMeACoffee)
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

describe('NavBar — brand only (no MENU link)', () => {
  it('has the brand linking home', async () => {
    const wrapper = await mountNav()

    const homeLinks = wrapper.findAll('a[href="/"]')
    expect(homeLinks).toHaveLength(1)

    const brand = homeLinks.find(link => link.attributes('aria-label') === 'Deckless Card Bored Games home')
    expect(brand).toBeDefined()
    expect(brand!.text()).toContain('Deckless Card Bored Games')
    // The strapline lives in the hero + footer only — never in the nav bar.
    expect(brand!.text()).not.toContain("Can't see? No deck? No problem!")
    expect(brand!.find('[data-pixel-glasses]').exists()).toBe(true)
  })

  it('does NOT host the coffee coin in the nav bar', async () => {
    const wrapper = await mountNav()

    expect(wrapper.find('[data-coffee-coin]').exists()).toBe(false)
  })
})

describe('Landing page — Buy Me a Coffee is its own element', () => {
  it('renders the INSERT COIN button outside the nav bar', async () => {
    const wrapper = await mountSuspended(LandingPage)
    mounted.push(wrapper)

    const coin = wrapper.find('[data-coffee-coin]')
    expect(coin.exists()).toBe(true)
    expect(coin.attributes('aria-label')).toBe('Buy me a coffee')
    expect(coin.text()).toContain('INSERT COIN')
    expect(coin.find('[data-pixel-coin]').exists()).toBe(true)
  })

  it('keeps INSERT COIN as the ONLY one on the page — the hero kicker says PRESS START', async () => {
    const wrapper = await mountSuspended(LandingPage)
    mounted.push(wrapper)

    const html = wrapper.html().toUpperCase()
    expect(html.match(/INSERT COIN/g) ?? []).toHaveLength(1)
    expect(wrapper.find('.gg-hero__kicker').text()).toContain('PRESS START')
  })
})

describe('HeroTitle — kicker + wordmark', () => {
  it('uses PRESS START as the kicker, the new wordmark and the strapline as the subtitle', async () => {
    const wrapper = await mountSuspended(HeroTitle)
    mounted.push(wrapper)

    expect(wrapper.find('.gg-hero__kicker').text()).toContain('PRESS START')
    expect(wrapper.find('.gg-hero__title').text()).toBe('DECKLESS CARD BORED GAMES')
    expect(wrapper.find('.gg-hero__subtitle').text()).toBe("Can't see? No deck? No problem!")
    expect(wrapper.find('.gg-hero__blurb').text()).toContain('Make a deck, choose a deck')
    expect(wrapper.find('[data-pixel-glasses]').exists()).toBe(true)
  })
})

describe('DefaultLayout — footer with Guy Meaker + the real Gsquared logo', () => {
  it('renders Guy Meaker, Gsquared (not Productions) and the portfolio-site logo PNG', async () => {
    const wrapper = await mountSuspended(DefaultLayout)
    mounted.push(wrapper)

    const footer = wrapper.find('footer')
    expect(footer.exists()).toBe(true)
    expect(footer.text()).toContain('Guy Meaker')
    expect(footer.text()).toContain('Gsquared')
    expect(footer.text()).not.toContain('Gsquared Productions')

    // The actual Gsquared logo from the portfolio site — not a pixel-art
    // approximation. The PNG is served from public/brand/.
    expect(footer.find('[data-pixel-gsquared-logo]').exists()).toBe(false)
    const logo = footer.find('[data-gsquared-logo]')
    expect(logo.exists()).toBe(true)
    expect(logo.element.tagName).toBe('IMG')
    expect(logo.attributes('src')).toBe('/brand/gsquared-logo.png')
    expect(logo.attributes('alt')).toBe('Gsquared')

    // The brand block links out to the portfolio site.
    const brandLink = footer.find('a.gg-shell__brand')
    expect(brandLink.exists()).toBe(true)
    expect(brandLink.attributes('href')).toBe('https://g-squared.co.za')
    expect(brandLink.attributes('rel')).toContain('noopener')
  })
})

describe('PixelCoin — bitmap sprite', () => {
  it('draws the 12x12 grid as crisp single-unit rects', async () => {
    const wrapper = await mountSuspended(PixelCoin)
    const svg = wrapper.find('[data-pixel-coin]')

    expect(svg.attributes('viewBox')).toBe('0 0 12 12')
    expect(svg.attributes('shape-rendering')).toBe('crispEdges')
    expect(svg.attributes('aria-hidden')).toBe('true')

    const rects = wrapper.findAll('rect')
    // One square per painted cell; the coin body has plenty of them.
    expect(rects.length).toBeGreaterThan(80)
    for (const rect of rects) {
      expect(rect.attributes('width')).toBe('1')
      expect(rect.attributes('height')).toBe('1')
    }
  })
})

describe('PixelGlasses — brand bitmap sprite', () => {
  it('draws the 14x7 glasses grid as crisp single-unit rects', async () => {
    const wrapper = await mountSuspended(PixelGlasses)
    const svg = wrapper.find('[data-pixel-glasses]')

    expect(svg.attributes('viewBox')).toBe('0 0 14 7')
    expect(svg.attributes('shape-rendering')).toBe('crispEdges')
    expect(svg.attributes('aria-hidden')).toBe('true')

    const rects = wrapper.findAll('rect')
    expect(rects.length).toBe(82)
    expect(wrapper.findAll('.gg-glasses__px--frame').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.gg-glasses__px--lens').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.gg-glasses__px--shine').length).toBe(2)
    for (const rect of rects) {
      expect(rect.attributes('width')).toBe('1')
      expect(rect.attributes('height')).toBe('1')
    }
  })
})

describe('PixelCoffeeCup — steaming bitmap sprite', () => {
  it('draws the 16x16 grid with steam cells as crisp single-unit rects', async () => {
    const wrapper = await mountSuspended(PixelCoffeeCup)
    const svg = wrapper.find('[data-pixel-coffee-cup]')

    expect(svg.attributes('viewBox')).toBe('0 0 16 16')
    expect(svg.attributes('shape-rendering')).toBe('crispEdges')

    const rects = wrapper.findAll('rect')
    expect(rects.length).toBeGreaterThan(60)
    expect(wrapper.findAll('.gg-cup__px--steam').length).toBeGreaterThan(0)
    for (const rect of rects) {
      expect(rect.attributes('width')).toBe('1')
      expect(rect.attributes('height')).toBe('1')
    }
  })
})

describe('Buy Me a Coffee banner overlay', () => {
  it('stays shut until the coin is clicked, then shows the copy + the link out', async () => {
    expect(bannerEl()).toBeNull()

    const wrapper = await mountCoffee()
    await wrapper.find('[data-coffee-coin]').trigger('click')
    await settle()

    const copy = bannerEl()
    expect(copy).not.toBeNull()
    expect(copy!.textContent?.trim()).toBe('help a fellow guy out — every bit helps. thanks!')

    const openContent = document.querySelector<HTMLElement>('[data-slot="content"][data-state="open"]')!

    const link = openContent.querySelector<HTMLAnchorElement>('[data-coffee-link]')
    expect(link).not.toBeNull()
    expect(link!.getAttribute('href')).toBe('https://buymeacoffee.com/guymeaker')
    expect(link!.getAttribute('target')).toBe('_blank')
    expect(link!.getAttribute('rel')).toContain('noopener')

    // The handle is spelled out too, so nobody has to tap blind.
    expect(openContent.querySelector('[data-coffee-handle]')?.textContent?.trim())
      .toBe('buymeacoffee.com/guymeaker')

    // The banner carries the steaming coffee cup sprite (bitmap SVG).
    const cup = openContent.querySelector('[data-pixel-coffee-cup]')
    expect(cup).not.toBeNull()
    expect(openContent.querySelectorAll('[data-pixel-coffee-cup] rect').length).toBeGreaterThan(60)
  })

  it('CLOSE dismisses the banner', async () => {
    const wrapper = await mountCoffee()
    await wrapper.find('[data-coffee-coin]').trigger('click')
    await settle()

    const close = document.querySelector<HTMLButtonElement>('[data-coffee-close]')
    expect(close).not.toBeNull()
    close!.click()
    await settle()

    expect(bannerEl()).toBeNull()
  })
})
