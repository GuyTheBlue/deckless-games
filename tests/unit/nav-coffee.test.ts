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
import LandingPage from '../../app/pages/index.vue'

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

describe('NavBar — MENU link restored', () => {
  it('has the brand linking home AND a MENU nav link pointing at "/"', async () => {
    const wrapper = await mountNav()

    const homeLinks = wrapper.findAll('a[href="/"]')
    expect(homeLinks).toHaveLength(2)

    const brand = homeLinks.find(link => link.attributes('aria-label') === "Guy's Games home")
    expect(brand).toBeDefined()
    expect(brand!.text()).toContain("Guy's Games")

    const nav = wrapper.find('nav')
    expect(nav.exists()).toBe(true)
    const menuLink = nav.find('a[href="/"]')
    expect(menuLink.exists()).toBe(true)
    expect(menuLink.text()).toMatch(/\bmenu\b/i)
  })

  it('does NOT host the coffee coin in the nav bar', async () => {
    const wrapper = await mountNav()

    expect(wrapper.find('[data-coffee-coin]').exists()).toBe(false)
  })
})

describe('Landing page — Buy Me a Coffee is its own element', () => {
  it('renders the coin outside the nav bar', async () => {
    const wrapper = await mountSuspended(LandingPage)
    mounted.push(wrapper)

    const coin = wrapper.find('[data-coffee-coin]')
    expect(coin.exists()).toBe(true)
    expect(coin.attributes('aria-label')).toBe('Buy me a coffee')
    expect(coin.find('[data-pixel-coin]').exists()).toBe(true)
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

describe('Buy Me a Coffee banner overlay', () => {
  it('stays shut until the coin is clicked, then shows the copy + the link out', async () => {
    expect(bannerEl()).toBeNull()

    const wrapper = await mountCoffee()
    await wrapper.find('[data-coffee-coin]').trigger('click')
    await settle()

    const copy = bannerEl()
    expect(copy).not.toBeNull()
    expect(copy!.textContent?.trim()).toBe('buy me a coffee. every bit helps. thanks')

    const openContent = document.querySelector<HTMLElement>('[data-slot="content"][data-state="open"]')!

    const link = openContent.querySelector<HTMLAnchorElement>('[data-coffee-link]')
    expect(link).not.toBeNull()
    expect(link!.getAttribute('href')).toBe('https://buymeacoffee.com/guymeaker')
    expect(link!.getAttribute('target')).toBe('_blank')
    expect(link!.getAttribute('rel')).toContain('noopener')

    // The handle is spelled out too, so nobody has to tap blind.
    expect(openContent.querySelector('[data-coffee-handle]')?.textContent?.trim())
      .toBe('buymeacoffee.com/guymeaker')

    // The banner carries a second, larger coin — same sprite component.
    expect(openContent.querySelector('[data-pixel-coin]')).not.toBeNull()
    expect(openContent.querySelectorAll('[data-pixel-coin] rect').length).toBeGreaterThan(80)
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
