# Layer: core

The app shell — everything that should exist even with every game feature off.

| Path | What |
|---|---|
| `app/components/NavBar.vue` | Retro top bar: brand + home link. Sits in `layouts/default.vue`. |
| `app/composables/useAuth.ts` | Auth stub. PocketBase auth (nuxt-pb-js / PB SDK) slots in here later; today it reports signed-out and refuses sign-in. |

Toggling: set `GUY_GAMES_LAYER_CORE=false` (or drop it from `LAYER_FLAGS` in
`nuxt.config.ts`) to build without the shell. The default layout references
`<NavBar />`, so drop the layout usage too if you switch core off.
