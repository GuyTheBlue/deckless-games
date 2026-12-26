# Layer: trivia

The Friends trivia rules engine — pure functions, no Vue, no Nuxt.

| Path | What |
|---|---|
| `app/utils/trivia-engine.ts` | `shuffle`, `filterQuestions`, `pickQuestions`, `createSession`, `isCorrectAnswer`, `answerCurrentCard`, `revealCurrentCard`, `advanceSession`, `sessionProgress`. Auto-imported app-wide. |

The question bank itself is `data/friends-questions.json` at the project root
(read by `app/composables/useQuestions.ts`), and the play UI is
`app/pages/game/[id].vue` + `app/components/game/`.

Toggling: `GUY_GAMES_LAYER_TRIVIA=false` drops the layer — the landing menu
hides the Friends Trivia card (the games registry filters on
`runtimeConfig.public.features.trivia`) and `/game/*` redirects home. Removing
the layer from the repo as well means deleting `app/pages/game/` and
`app/components/game/`, which are the only files that call the engine.

Note: a layer's `~` alias points at the LAYER's srcDir, not the root app's —
that is why the engine imports the shared types by relative path.
