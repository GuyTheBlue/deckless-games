/**
 * Integration-tier setup — runs in every vitest worker before the suites.
 *
 * PocketBase's JS SDK realtime (`subscribe()`) uses a global `EventSource`,
 * which Node does not expose. Ported from tappdraw's integration setup: a real
 * polyfill when the `eventsource` package is available, otherwise a minimal
 * stub so importing/subscribing code never throws in a node worker.
 */
const scope = globalThis as unknown as { EventSource?: unknown }

if (!scope.EventSource) {
  try {
    const mod = await import('eventsource') as { EventSource?: unknown; default?: unknown }
    scope.EventSource = mod.EventSource ?? mod.default ?? undefined
  }
  catch {
    // Minimal no-op stub — integration suites do not rely on realtime events;
    // this only keeps SDK module paths that touch EventSource from throwing.
    scope.EventSource = class EventSourceStub {
      onerror: ((event: unknown) => void) | null = null
      addEventListener(): void {}
      removeEventListener(): void {}
      close(): void {}
    }
  }
}
