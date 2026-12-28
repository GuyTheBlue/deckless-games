// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  // Your custom configs here
  {
    // scripts/ and pocketbase/ are Node/Go-JSVM runner code, not app code —
    // pb_migrations are executed by PocketBase's Goja VM, where `migrate` is a global.
    ignores: ['scripts/**', 'pocketbase/**', '.output/**']
  }
)
