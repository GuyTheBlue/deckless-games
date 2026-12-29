import { test, expect } from '@playwright/test'
import { waitForHydration } from './helpers'

/**
 * Browser E2E — landing page layout (kanban:t_a3990dec@deckless-games).
 *
 * Anonymous landing: hero (PRESS START kicker, title, strapline, blurb), guest
 * nav (LOGIN, no ACCOUNT/SIGN OUT), the TRIVIA › CLEVER DECKS box, the LONELY
 * DECKS card (1 DEVICE pill, Friends pack) next to the POPULAR DECKS coming
 * soon card (2+ devices), the four coming-soon categories, the footer (real
 * Gsquared logo + Guy Meaker + PRESS START), the Buy Me a Coffee banner placed
 * right after Clever Decks ONLY when the page scrolls, and the INSERT COIN
 * modal. Signed-in-only shelves (golden decks, CONTINUE, history) stay absent.
 */
test.describe('browser e2e — landing page layout', () => {
  test('anonymous landing renders hero, categories, coming soon, footer, coffee banner and coin modal', async ({ page }) => {
    await page.goto('/')
    await waitForHydration(page)

    /* ---- hero ---------------------------------------------------------- */
    await expect(page.locator('.gg-hero__kicker')).toHaveText('> PRESS START')
    await expect(page.locator('.gg-hero__title')).toHaveText('DECKLESS CARD BORED GAMES')
    await expect(page.locator('.gg-hero__subtitle')).toHaveText("Can't see? No deck? No problem!")
    await expect(page.locator('.gg-hero__blurb')).toContainText('Deckless Card Bored Games — where having a deck')

    /* ---- guest nav (desktop viewport) ---------------------------------- */
    await expect(page.locator('.gg-nav__brand')).toBeVisible()
    await expect(page.locator('.gg-nav__brand-name')).toHaveText('Deckless Card Bored Games')
    await expect(page.locator('[data-nav-login]')).toBeVisible()
    await expect(page.locator('[data-nav-account]')).toHaveCount(0)
    await expect(page.locator('[data-nav-signout]')).toHaveCount(0)

    /* ---- categories: TRIVIA › CLEVER DECKS ------------------------------ */
    await expect(page.locator('[data-category="trivia"] .gg-cats__group-title')).toHaveText('TRIVIA')
    const clever = page.locator('[data-category="clever-decks"]')
    await expect(clever).toBeVisible()
    await expect(clever.locator('.gg-clever__title')).toHaveText('CLEVER DECKS')
    await expect(clever.locator('.gg-clever__blurb')).toContainText('Trivia games, one device')

    /* ---- LONELY DECKS card (1 device) ----------------------------------- */
    const lonely = page.locator('[data-deck="lonely"]')
    await expect(lonely).toBeVisible()
    await expect(lonely).toHaveAttribute('href', '/game/clever-decks')
    await expect(lonely.locator('[data-device-count]')).toHaveText('1 DEVICE')
    await expect(lonely.locator('.gg-deckchoice__title')).toHaveText('LONELY DECKS')
    await expect(lonely).toContainText('PACKS AVAILABLE')
    await expect(lonely.locator('[data-friends-logo]')).toHaveText('F•R•I•E•N•D•S')
    await expect(lonely.locator('[data-bbt-logo]')).toHaveText('The Big Bang Theory')
    await expect(lonely.locator('.gg-deckchoice__cta')).toHaveText('PRESS START >')

    /* ---- POPULAR DECKS coming-soon card (2+ devices) -------------------- */
    const popular = page.locator('[data-deck="popular"]')
    await expect(popular).toBeVisible()
    await expect(popular).toHaveAttribute('aria-disabled', 'true')
    await expect(popular.locator('.gg-deckchoice__label')).toHaveText('2+ devices')
    await expect(popular.locator('.gg-deckchoice__title')).toHaveText('POPULAR DECKS')
    await expect(popular.locator('[data-coming-soon]')).toHaveText('COMING SOON — IN DEVELOPMENT')

    /* ---- coming-soon categories ----------------------------------------- */
    const soon = page.locator('[data-coming-soon-count="4"] [data-category]')
    await expect(soon).toHaveCount(4)
    await expect(soon.locator('.gg-soon__title')).toHaveText([
      "DECKS WE'VE SEEN",
      'ODD DECKS',
      'BIG DECKS / FANCY DECKS',
      'NAUGHTY DECKS'
    ])
    await expect(soon.locator('[data-coming-soon]')).toHaveText([
      'COMING SOON',
      'COMING SOON',
      'COMING SOON',
      'COMING SOON'
    ])

    /* ---- signed-in shelves stay absent for a guest ---------------------- */
    await expect(page.locator('[data-golden-decks]')).toHaveCount(0)
    await expect(page.locator('[data-resume-games]')).toHaveCount(0)
    await expect(page.locator('[data-game-history]')).toHaveCount(0)
    await expect(page.locator('[data-sessions-warning]')).toHaveCount(0)

    /* ---- footer --------------------------------------------------------- */
    const footer = page.locator('.gg-shell__footer')
    await expect(footer.locator('[data-gsquared-logo]')).toHaveAttribute('src', '/brand/gsquared-logo.png')
    await expect(footer).toContainText('Deckless Card Bored Games')
    await expect(footer).toContainText("Can't see? No deck? No problem!")
    await expect(footer).toContainText('Guy Meaker')
    await expect(footer).toContainText('PRESS START')

    /* ---- coffee banner: only once the page scrolls, after Clever Decks -- */
    await page.setViewportSize({ width: 390, height: 600 })
    await page.reload()
    await waitForHydration(page)

    const banner = page.locator('[data-coffee-banner]')
    await expect(banner).toBeVisible()
    await expect(banner.locator('[data-coffee-banner-copy]')).toHaveText('Someone needs to stay awake to make all this. And free. Please buy me a coffee :)')
    await expect(banner.locator('[data-coffee-banner-link]')).toHaveAttribute('href', 'https://buymeacoffee.com/guymeaker')

    const order = await page.evaluate(() => {
      const bannerEl = document.querySelector('[data-coffee-banner]')
      const cleverEl = document.querySelector('[data-category="clever-decks"]')
      const soonEl = document.querySelector('.gg-cats__soon')
      if (!bannerEl || !cleverEl || !soonEl) return { present: false, afterClever: false, beforeSoon: false }
      const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING
      return {
        present: true,
        afterClever: Boolean(cleverEl.compareDocumentPosition(bannerEl) & FOLLOWING),
        beforeSoon: Boolean(bannerEl.compareDocumentPosition(soonEl) & FOLLOWING)
      }
    })
    expect(order).toEqual({ present: true, afterClever: true, beforeSoon: true })

    // And it is NOT there while the page fits on screen (tall desktop viewport).
    await page.setViewportSize({ width: 1280, height: 2400 })
    await page.reload()
    await waitForHydration(page)
    await expect(page.locator('[data-coffee-banner]')).toHaveCount(0)

    /* ---- INSERT COIN modal ---------------------------------------------- */
    await page.click('[data-coffee-coin]')
    await expect(page.locator('[data-coffee-copy]')).toHaveText('help a fellow guy out — every bit helps. thanks!')
    await expect(page.locator('[data-coffee-handle]')).toHaveText('buymeacoffee.com/guymeaker')
    await expect(page.locator('[data-coffee-link]')).toBeVisible()
    await page.click('[data-coffee-close]')
    await expect(page.locator('[data-coffee-copy]')).toBeHidden()
  })
})
