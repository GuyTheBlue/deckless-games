/**
 * Component-local 8-bit skin for the Nuxt UI components the deck flow wears
 * (template picker, deck card, section dialogs, name dialog).
 *
 * These are `:ui` overrides built from the EXISTING NES tokens in
 * `assets/css/main.css` — the shared theme and the design tokens are never
 * touched here; every map only restyles the single component that wears it.
 * The same strings lived inside SettingsPanel.vue and PlayersDialog.vue; the
 * deck flow has more components than one file, so they live in one place.
 */

const BTN_BASE = 'font-pixel uppercase rounded-none border-3 min-h-11 px-3 py-2 text-[10px] leading-tight tracking-[0.08em] disabled:opacity-40'

export const BTN_PRIMARY = `${BTN_BASE} border-[var(--color-nes-black)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] disabled:bg-[var(--color-nes-yellow)]`
export const BTN_OUTLINE = `${BTN_BASE} border-[var(--color-nes-cyan)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] active:bg-[var(--color-nes-cyan)] active:text-[var(--color-nes-black)] disabled:bg-transparent`
export const BTN_GHOST = `${BTN_BASE} border-[var(--color-nes-white)] bg-transparent text-[var(--color-nes-white)] hover:bg-[var(--color-nes-white)] hover:text-[var(--color-nes-black)] disabled:bg-transparent`

export const INPUT_UI = {
  base: 'font-pixel rounded-none w-full min-h-11 bg-[var(--color-nes-black)] text-[var(--color-nes-yellow)] ring-0 border-2 border-[var(--color-nes-cyan)] text-[10px] px-2 py-2 placeholder:text-[var(--color-nes-white)]/45 focus-visible:outline-2 focus-visible:outline-[var(--color-nes-yellow)] disabled:opacity-50'
}

export const CARD_UI = {
  root: 'rounded-none border-2 border-[var(--color-nes-cyan)]/40 bg-[var(--color-nes-black)]/60 ring-0 divide-[var(--color-nes-cyan)]/25',
  header: 'p-3',
  body: 'p-3',
  footer: 'p-3'
}

const BADGE_BASE = 'font-pixel rounded-none text-[8px] px-1.5 py-0.5 tracking-[0.08em] uppercase border-2'
export const BADGE_DEFAULT_UI = { base: `${BADGE_BASE} border-[var(--color-nes-cyan)] bg-[var(--color-nes-cyan)] text-[var(--color-nes-black)]` }
/** A user-made deck: filled white chip (system/default decks wear cyan). */
export const BADGE_CUSTOM_UI = { base: `${BADGE_BASE} border-[var(--color-nes-white)] bg-[var(--color-nes-white)] text-[var(--color-nes-black)]` }
export const BADGE_ACTIVE_UI = { base: `${BADGE_BASE} border-[var(--color-nes-yellow)] bg-[var(--color-nes-yellow)] text-[var(--color-nes-black)]` }
export const BADGE_TAG_UI = { base: `${BADGE_BASE} border-[var(--color-nes-cyan)]/50 bg-transparent text-[var(--color-nes-cyan)]` }

/** Palette swatch: fixed 30px square, the colour itself rides on style. */
const SWATCH_BASE = 'rounded-none p-0 w-[30px] h-[30px] min-w-[30px] min-h-[30px] border-2 border-[var(--color-nes-black)] bg-transparent hover:bg-transparent active:bg-transparent'
export const SWATCH_ON_UI = `gg-swatch--on ${SWATCH_BASE}`
export const SWATCH_OFF_UI = `gg-swatch ${SWATCH_BASE}`

export const MODAL_UI = {
  overlay: 'bg-black/75',
  content: 'rounded-none border-4 border-[var(--color-nes-cyan)] bg-[var(--color-nes-black)] text-[var(--color-nes-white)]',
  header: 'p-4',
  body: 'p-4',
  footer: 'p-4',
  title: 'font-pixel text-[11px] uppercase tracking-[0.1em] text-[var(--color-nes-yellow)]',
  description: 'font-pixel text-[9px] leading-relaxed text-[var(--color-nes-white)]/80',
  close: 'text-[var(--color-nes-white)] hover:bg-[var(--color-nes-cyan)] hover:text-[var(--color-nes-black)] rounded-none'
}
