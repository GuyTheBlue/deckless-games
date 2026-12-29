# Layer: trivia

The Friends trivia rules engine — pure functions, no Vue, no Nuxt.

| Path | What |
|---|---|
| `app/utils/trivia-engine.ts` | `shuffle`, `filterQuestions`, `pickQuestions`, `createSession`, `isCorrectAnswer`, `answerCurrentCard` (verdict correct/incorrect, always editable, score recounted from the deck), `revealCurrentCard`, `advanceSession`, `previousCard` (free navigation back), `sessionProgress`. Auto-imported app-wide. |
| `app/utils/card-reading.ts` | Read-aloud mode: 1 card = X questions, 1 turn = 1 card, N turns = N cards. `createCardReadingSession`, `turnOfCard`, `questionsOfTurn`, `goToCard`/`nextCard`/`prevCard` + `goToQuestion`/`nextQuestion`/`prevQuestion` (free navigation), `revealAnswer`/`setRevealed`, `setMark` (always editable), `markOfQuestion`, `readerFor`/`answererFor` (reader rotates per turn), `scoreSummary`, `playerTallies`, `isDeckComplete`, `finishSession`, `maxTurnsFor` (turns ceiling = floor(matching questions ÷ per card), no fixed cap). Also the slot palette: `SLOT_PALETTE`, `defaultSlotColours`, `normaliseSlotColours`, `slotColourAt`. |
| `app/utils/card-reading-settings.ts` | Game-type settings + localStorage persistence (`deckless-games:card-reading:settings`): questions per card, turns, difficulty, player mode/count, colour per question slot. `defaultCardReadingSettings`, `normaliseCardReadingSettings`, `readCardReadingSettings`/`writeCardReadingSettings` (any `Storage`), `forecastPack` + `forecastUsageText`/`forecastPackText` (potential cards = available ÷ per card, rounded down, never capped; same number is `maxTurns`, the turns ceiling the UI caps the turns input at). |

The question bank itself is `data/friends-questions.json` at the project root
(read by `app/composables/useQuestions.ts`), and the play UI is
`app/pages/game/[id].vue` + `app/components/game/`.

Card-reading mode UI: `app/pages/game/clever-decks.vue` +
`app/components/card-reading/` + `app/composables/useCardReading.ts`.
The model is the physical card: setup asks for **questions per card** (X) and
**turns** (N), deals X × N questions into N cards of X questions each, plays one
card per turn, and rotates the reader one seat per turn when 2+ players are
seated. Each question on a card has its own reveal state and verdict.

Toggling: `GUY_GAMES_LAYER_TRIVIA=false` drops the layer — the landing menu
hides the Friends Trivia card (the games registry filters on
`runtimeConfig.public.features.trivia`) and `/game/*` redirects home. Removing
the layer from the repo as well means deleting `app/pages/game/` and
`app/components/game/`, which are the only files that call the engine.

Note: a layer's `~` alias points at the LAYER's srcDir, not the root app's —
that is why the engine imports the shared types by relative path.
