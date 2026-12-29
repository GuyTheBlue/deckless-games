/**
 * Web Storage shim for Node >= 25 — keeps `localStorage` defined in happy-dom
 * tests (same pattern as tappdraw's vitest.setup.ts).
 *
 * Node 25 added a global `localStorage` whose getter returns `undefined`
 * without --localstorage-file; happy-dom's copy is skipped because the name
 * already exists on globalThis. Installed per test file as a fresh in-memory
 * store; a working implementation is left alone.
 */
const SHIM_MARKER = Symbol.for('deckless-games.vitest.memoryStorage')

function isOwnShim(value: unknown): boolean {
  return typeof value === 'object' && value !== null
    && (value as Record<symbol, unknown>)[SHIM_MARKER] === true
}

function createMemoryStorage(): Storage {
  const data = new Map<string, string>()

  const storage: Storage = {
    get length(): number {
      return data.size
    },
    clear(): void {
      data.clear()
    },
    getItem(key: string): string | null {
      return data.get(String(key)) ?? null
    },
    key(index: number): string | null {
      return Array.from(data.keys())[index] ?? null
    },
    removeItem(key: string): void {
      data.delete(String(key))
    },
    setItem(key: string, value: string): void {
      data.set(String(key), String(value))
    }
  }

  Object.defineProperty(storage, SHIM_MARKER, { value: true })

  return storage
}

function installStorage(name: 'localStorage' | 'sessionStorage'): void {
  const scope = globalThis as unknown as Record<string, unknown>
  const existing = scope[name]

  if (existing !== undefined && !isOwnShim(existing)) return

  Object.defineProperty(globalThis, name, {
    value: createMemoryStorage(),
    configurable: true,
    writable: true
  })
}

installStorage('localStorage')
installStorage('sessionStorage')
