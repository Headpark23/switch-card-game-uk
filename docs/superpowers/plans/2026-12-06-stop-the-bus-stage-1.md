# Stop the Bus, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Stop the Bus as a small side game in the Switch app: a rules-enforced game against 1 to 7 computers, single games and matches, a rules page, small entry points on Home and Play, and its own stats on Me.

**Architecture:** A self-contained `src/stopbus/` folder holds a pure rules engine (same shape as Switch: state, `busLegalMoves`, `applyBusAction`), scoring, match logic, computer players and storage. One new screen (`BusTable`) and one rules page plug into `Prototype.tsx` as new pages. Nothing in `src/switch/engine` changes. Stage 2 (online) will bundle the same engine into the server, so the engine must stay free of DOM and React imports.

**Tech Stack:** React + TypeScript (Vite), Phosphor icons, Playwright for all tests (pure-logic specs import from `src/` directly, as `tests/e2e/switch-table-talk.spec.ts` does).

**Spec:** `docs/superpowers/specs/2026-12-06-stop-the-bus-design.md`

## Global Constraints

- Rules are sacrosanct: the engine, `docs/RULES-RULINGS.md` and the in-app rules text must say the same thing (spec "Rules" 1-12).
- 2 to 8 players, one 52-card deck, 3 cards each, dealer 4. Values: A 11; K, Q, J, 10 are 10; 2-9 face value. Score = best single-suit total; max 31; call needs 21 or more.
- Mini add-on: no new bottom tab, no Home launch tile, nothing above or equal to Switch content.
- Stop the Bus never touches Switch numbers: not `switchComputerGames`, not the eight Me tiles, streaks, badges, trophies, passport, rivals or legends.
- New storage key only: `switchBusGames` (list, newest first, capped at 2,000 like the computer-game log). Never rename or reset existing keys.
- Do not edit protected runtime files (`src/App.tsx`, `src/main.tsx`, `src/styles.css`, `src/mobile/`, `vite.config.ts`, `worker/index.js`, `scripts/prepare-sites-build.mjs`). Run `npm run check:runtime` before handoff.
- Visual system: warm cream, forest green, gold; felt table; real cards as icons; Phosphor icons in one weight; no emoji icons; no small-caps label above a heading; no thick coloured side stripes.
- Computers: names from `COMPUTER_NAMES_IN_ORDER` in `src/switch/formats/series.ts`; levels Easy / Medium / Hard (ids `relaxed`, `standard`, `sharp`); at least 2 seconds per computer turn; skip animations under reduced motion.
- Phone layout under 640px unchanged in spirit; desktop styling goes in `src/web.css` under `.device-screen-native`.

## Review Focus

1. **Deck runs out mid-game, including during the final turns after a call:** play must continue with the face-up pile turned over (oldest card on top) and the last thrown card left face up. Test in Task 2.
2. **A call made too early** (before every player has had a turn) or below 21: the button is disabled and the engine rejects it. Test in Task 2.
3. **Three-way or repeated ties:** only the tied players play again, the deal moves left among them, and it repeats until there is one winner. Test in Task 2.
4. **8 players on a phone (375px wide):** all seven computer seats, the two piles and your four cards fit without overlap or horizontal scroll. Test in Task 6.
5. **Leaving mid-game and returning:** a half-played game is not counted, and it does not corrupt `switchBusGames`. Test in Task 6.

---

## Ruling: the starter is the dealer's turn (owner decision, 6 Dec 2026)

Putting down the starter card counts as the dealer's turn. So once every other player has had one draw and throw, everyone has had a turn: the player to the dealer's right may call on their first turn, and with 2 players the non-dealer may call on their first turn. Keep this as the constant `STARTER_IS_A_TURN = true` in `src/stopbus/rules.ts`.

---

### Task 1: Rulings, card values and scoring

**Files:**
- Create: `src/stopbus/types.ts`, `src/stopbus/score.ts`
- Modify: `docs/RULES-RULINGS.md` (new section "Stop the Bus (owner decisions, 6 Dec 2026)", items copied from spec "Rules" 1-12, plus the open question above marked as pending)
- Test: `tests/e2e/bus-rules.spec.ts`

**Interfaces:**
- Consumes: `CardId`, `Suit`, `Rank` from `src/switch/engine/types.ts`.
- Produces: `busCardValue(card: CardId): number`, `handScore(hand: readonly CardId[]): number`, `bestSuit(hand: readonly CardId[]): Suit`, `MIN_CALL = 21`, `MAX_SCORE = 31`.

- [ ] **Step 1: Write the failing tests** in `tests/e2e/bus-rules.spec.ts` (`test.describe("Stop the Bus scoring")`):
  - `busCardValue("AS") === 11`, `busCardValue("KH") === 10`, `busCardValue("10D") === 10`, `busCardValue("7C") === 7`
  - `handScore(["AH","KH","5C"]) === 21`
  - `handScore(["AS","KS","QS"]) === 31`
  - `handScore(["7H","7S","7D"]) === 7` (three of a kind means nothing)
  - `handScore(["2H","3S","4D"]) === 4`
  - `handScore(["9C","8C","AH"]) === 17` (best suit wins over the lone ace: 17 > 11)
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-rules.spec.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/stopbus/score.ts`. Parse the rank by stripping the final suit letter.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus rulings and hand scoring`.

### Task 2: Rules engine

**Files:**
- Create: `src/stopbus/rules.ts`
- Modify: `src/stopbus/types.ts`
- Test: `tests/e2e/bus-rules.spec.ts` (new `describe("Stop the Bus engine")`)

**Interfaces:**
- Consumes: Task 1 scoring; `RandomSource` from `src/switch/engine/types.ts`; the shuffled full deck from `src/switch/engine/cards.ts` (use the existing shuffle helper there, or add a local Fisher-Yates helper that takes a `RandomSource`).
- Produces (in `types.ts`):
```ts
export type BusPhase = "starter" | "draw" | "throw" | "showdown" | "over";
export type BusAction =
  | { type: "starter"; card: CardId }
  | { type: "draw"; from: "deck" | "faceUp" }
  | { type: "throw"; card: CardId; call?: boolean };
export interface BusShowdown { readonly scores: readonly number[]; readonly top: readonly number[]; readonly caller: number | null }
export interface BusState {
  readonly seats: number;                 // 2..8, seat 0 is you
  readonly hands: readonly (readonly CardId[])[];
  readonly deck: readonly CardId[];       // top = last element
  readonly faceUp: readonly CardId[];     // top = last element
  readonly dealer: number;
  readonly turn: number;
  readonly phase: BusPhase;
  readonly inHand: readonly number[];     // seats dealt in this hand (narrows in play-offs)
  readonly hadTurn: readonly boolean[];   // per seat, this hand
  readonly caller: number | null;
  readonly finalTurns: readonly number[]; // seats still owed a last turn after the call, in order
  readonly playoff: number;               // 0 for the first hand
  readonly showdowns: readonly BusShowdown[];
  readonly winner: number | null;
}
```
- Produces (in `rules.ts`): `createBus(seats: number, dealer: number, random: RandomSource): BusState`, `busLegalMoves(state: BusState): BusAction[]`, `applyBusAction(state: BusState, action: BusAction, random: RandomSource): BusState` (throws `Error` on an illegal action), `canCall(state: BusState): boolean`, `STARTER_IS_A_TURN = true`.

Behaviour the engine must follow (spec rules 2-11):
- `createBus` deals 3 to each seat in `inHand` (all seats) and 4 to the dealer, phase `"starter"`, turn = dealer.
- `starter`: the dealer puts any card on `faceUp`; the turn passes to the next seat to the left in `inHand`; phase `"draw"`.
- `draw` from `deck` or `faceUp` (top only), then phase `"throw"` with 4 cards in hand. If the deck is empty when drawing from it, first set `deck = faceUp.slice(0, -1).reverse()` and `faceUp = [last]`.
- `throw` of any of the 4 cards, including the one just drawn. `call: true` is legal only when `canCall`: no call yet, every seat in `inHand` has `hadTurn` (counting the dealer's starter only if `STARTER_IS_A_TURN`), and `handScore` after the throw is at least 21.
- After a call, `finalTurns` = the other seats in `inHand` in turn order from the caller's left. Each takes one draw and throw (no further calls). When `finalTurns` is empty, phase `"showdown"`: append a `BusShowdown` with the scores of the `inHand` seats.
- Showdown: a single top score gives `winner`, phase `"over"`. A tie means a new hand: `inHand` = the tied seats, the dealer becomes the next tied seat to the left of the current dealer, `playoff + 1`, reshuffle the whole deck, deal again, phase `"starter"`.

- [ ] **Step 1: Write the failing tests.** Use a seeded `RandomSource` and a helper `withDeck(state, deck, faceUp, hands)` built in the spec file to set exact positions:
  - `createBus(8, 0, rnd)`: the dealer has 4 cards, everyone else 3, and the deck has 52 - 25 = 27 cards
  - the starter can be any of the dealer's 4 cards; afterwards it is seat 1's turn and phase `"draw"`
  - `busLegalMoves` in `"draw"` is exactly the two draws; in `"throw"` it lists all 4 cards, plus `call: true` variants only when allowed
  - you can throw back the card you just drew from `faceUp`
  - in a 4-player game with dealer 0, seats 1 and 2 cannot call on their first turn even holding 31, while seat 3 (to the dealer's right) can; in a 2-player game the non-dealer can call on their first turn
  - you cannot call when the score after the throw is 20
  - after a call by seat 2 in a 4-player game, seats 3, 0 and 1 each get one last turn, then `"showdown"`; the caller gets no further turn
  - empty deck: drawing from the deck turns over `faceUp` minus its top card, the oldest card becomes the new top, and the last thrown card stays face up (also during final turns)
  - a 2-player tie starts a play-off between both players with `playoff === 1` and the deal moved left
  - a 3-way tie for top among 5 players leaves `inHand` as those 3 seats; a second tie among 2 of them leads to `playoff === 2` with only those 2
  - a player holding 31 who does not call does not win until the hand reaches showdown
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-rules.spec.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `src/stopbus/rules.ts` with the signatures and behaviour above. Return new frozen-shape objects; never mutate the input state.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus rules engine`.

### Task 3: Independent written-rules simulator

Mirrors `scripts/table-sim.mjs` and `tests/e2e/switch-rules-sim.spec.ts`: a second, plain-JS reading of the rules, written only from the spec and not by copying `rules.ts`, which must agree with the engine.

**Files:**
- Create: `scripts/bus-sim.mjs` (exports `simulateBus(seats, seed)` returning the list of `{ state summary, legal moves, chosen move }` positions, and runs 500 games when called from the command line)
- Test: `tests/e2e/bus-rules-sim.spec.ts`

**Interfaces:**
- Consumes: Task 2 `createBus`, `busLegalMoves`, `applyBusAction`.
- Produces: `npm run test:bus` script in `package.json` = `playwright test tests/e2e/bus-rules.spec.ts tests/e2e/bus-rules-sim.spec.ts`.

- [ ] **Step 1: Write the failing test** `"the Stop the Bus engine agrees with the written rules for 2 to 8 players"`: for 25 games for each of 2 to 8 seats, at every position the engine's legal moves (as a sorted set) equal the simulator's, and applying the same chosen move gives the same hands, piles, turn and phase. Assert mismatches `=== 0` and positions checked `> 3000`.
- [ ] **Step 2: Run** `npm run test:bus`. Expected: FAIL until the simulator exists.
- [ ] **Step 3: Implement** `scripts/bus-sim.mjs`.
- [ ] **Step 4: Run** `npm run test:bus` and `node scripts/bus-sim.mjs 8 500`. Expected: PASS; the script prints games played and 0 rule breaks.
- [ ] **Step 5: Commit** `test(bus): written-rules simulator agrees with the engine`.

### Task 4: Computer players and matches

**Files:**
- Create: `src/stopbus/ai.ts`, `src/stopbus/match.ts`, `scripts/bus-selfplay.mjs`
- Test: `tests/e2e/bus-ai.spec.ts`

**Interfaces:**
- Consumes: Tasks 1-2; `ComputerLevel` from `src/switch/ai/ai.ts`; `MatchType`, `MATCH_FIRST_TO`, `MATCH_BEST_OF` from `src/switch/formats/series.ts`.
- Produces:
  - `chooseBusAction(state: BusState, level: ComputerLevel, random: RandomSource): BusAction` (always one of `busLegalMoves(state)`)
  - `interface BusMatch { readonly type: MatchType; readonly games: number }` (a single game is `{ type: "best", games: 1 }`)
  - `matchWinner(wins: readonly number[], match: BusMatch, played: number): number | null`: First to N, the first to reach N wins. Best of N, a player wins once nobody can catch the leader, or after N games if exactly one player leads; if several players are level after N games, return null and keep dealing until someone leads
  - `nextDealer(dealer: number, seats: number): number` (one seat to the left)

Levels (builder's call within these bounds):
- **Easy:** keeps its best-suit cards greedily; takes the face-up card only if it raises its score; calls as soon as allowed at 21 or more.
- **Medium:** greedy, with a call threshold that rises with the number of players (for example 26 at 2 players, up to 28 at 8).
- **Hard:** Medium plus not throwing a card that would complete or raise the next player's likely suit (tracked from what they took from the face-up pile), and calling earlier when a rival has just taken a high card in its suit.

- [ ] **Step 1: Write the failing tests:**
  - for 200 random positions per level, `chooseBusAction` returns a move in `busLegalMoves`
  - a Medium dealer at 2 players holding `["AS","KS","QS","2H"]` throws `2H` and calls when allowed
  - `matchWinner([3,1], {type:"first",games:3}, 4) === 0`
  - `matchWinner([2,0], {type:"best",games:3}, 2) === 0` (can't be caught)
  - `matchWinner([1,1,1], {type:"best",games:3}, 3) === null` (level, so play on)
  - `nextDealer(7, 8) === 0`
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-ai.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `ai.ts`, `match.ts` and `scripts/bus-selfplay.mjs` (usage `node scripts/bus-selfplay.mjs 600`; prints the head-to-head win rate for Easy v Medium, Medium v Hard and Easy v Hard at 2 and 4 players).
- [ ] **Step 4: Run** the tests (expected PASS), then `node scripts/bus-selfplay.mjs 600`. Expected: Hard beats Easy in at least 60% of 2-player games, and Medium beats Easy in more than 50%. Tune the tactics until this holds, and record the numbers in the commit message.
- [ ] **Step 5: Commit** `feat(bus): computer players and match rules`.

### Task 5: Stop the Bus game log, stats and account sync

**Files:**
- Create: `src/stopbus/store.ts`, `src/stopbus/stats.ts`
- Modify: `src/switch/sync/sync.ts:15` (add `"switchBusGames"` to `LIST_KEYS`), `src/switch/store/identity.ts` (fold `switchBusGames` entries' `playerId` in `claimMe` the same way as `switchComputerGames`), `docs/STORAGE-KEYS.md` (new section "Stop the Bus (6 Dec 2026)")
- Test: `tests/e2e/bus-stats.spec.ts`

**Interfaces:**
- Consumes: `updateClub`, `readClub` from `src/switch/store/clubStore.ts`; `getMeId` from `src/switch/store/computerLog.ts`.
- Produces:
```ts
export interface BusGame {
  readonly id: string; readonly playedAt: string; readonly playerId: string;
  readonly opponents: number;          // 1..7
  readonly level: ComputerLevel; readonly won: boolean;
  readonly matchId?: string; readonly match?: BusMatch;
  readonly called: boolean; readonly callScore?: number; readonly caughtOut: boolean; // called and someone scored higher at that showdown
  readonly held31: boolean;            // you showed 31 at a showdown in this game
  readonly playoffs: number;           // play-off hands you were in
  readonly rivals: readonly string[];  readonly seconds: number;
  readonly showdowns: readonly { readonly names: readonly string[]; readonly scores: readonly number[]; readonly callerName?: string }[]; // every showdown of the game, for the full record in History
}
getBusGames(extensions): BusGame[]; addBusGame(extensions, game): Record<string, unknown>  // newest first, max 2000, de-duplicated by id
interface BusSummary { played; won; calls; callsWon; callWinRate; averageStop; perfect31s; caughtOut; playoffs; playoffsWon }
summariseBusGames(games: readonly BusGame[]): BusSummary
```
  `averageStop` is the mean `callScore` of games where you called, rounded to one decimal (0 when none). `playoffsWon` counts games with `playoffs > 0` that you won.

- [ ] **Step 1: Write the failing tests:** an `isBusGame` guard drops malformed entries; `addBusGame` keeps only 2,000 entries and replaces a game with the same id; `summariseBusGames` works on a hand-built list of 5 games (exact numbers asserted); `claimMe` moves "you" Stop the Bus games to the claimed id; after `addBusGame`, `getComputerGames` and `summariseComputerGames` are unchanged.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-stats.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the store, stats and the two one-line additions in sync and identity.
- [ ] **Step 4: Run** this spec, `tests/e2e/switch-sync.spec.ts` and `tests/e2e/switch-stats.spec.ts`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus game log and stats, synced with the account`.

### Task 6: The Stop the Bus table

**Files:**
- Create: `src/screens/BusTable.tsx`, `src/styles/06-stop-the-bus.css`
- Modify: `src/prototype.css` (add `@import './styles/06-stop-the-bus.css';`), `src/web.css` (desktop sizes under `.device-screen-native`), `src/Prototype.tsx` (new `Page` value `'Bus'`, `SECTION.Bus = 'Play'`, table pages hide the footer like `'Table'`, and the `tutorial-page` class)
- Test: `tests/e2e/bus-table.spec.ts`

**Interfaces:**
- Consumes: Tasks 1-5; `CardImage`, `CardShower` from `src/components/ui`; `cue` from `src/services/feedback`; `useKeyboard` hide-before-sheet rules.
- Produces: `export interface BusSetup { readonly computers: readonly string[]; readonly level: ComputerLevel; readonly match: BusMatch }` and `export default function BusTable(props: { setup: BusSetup; onExit: () => void; onRules: () => void })`.

Screen anatomy (top to bottom, all inside the felt table):
- Seats for the computers in an arc: name, a dealer pip, a 3-card back fan and a state line (`Choosing`, `Called the bus!`, `Last turn`). The active seat has the red glow used in `TableGame`.
- Centre: the deck (back) and the face-up pile (top card shown) side by side, and a "+ Bus stopped by NAME" banner after a call.
- Your hand: 3 cards, or 4 after drawing, with your live score ("Hearts 24").
- Actions, always inside the phone view:
  - your turn to draw: tap the deck or the face-up card
  - after drawing: select a card, then **Throw**, plus **Throw and stop the bus** (shown only when `canCall` would hold after that throw)
  - dealer's start: select a card, then **Put down to start**
- Showdown sheet: every hand face up with its suit score, the winner, `CardShower` when you win, and a "Play-off: NAMES" panel with **Deal the play-off** for ties. In a match it shows the match score and **Next game**; at the end, **Play again** and **Back to Play**.
- Computer turns: at least 2 seconds each, shown as draw (a card slides from the chosen pile) and then throw. A computer's call is announced before the final turns. The final state is never shown early.

- [ ] **Step 1: Write the failing tests** (run with `?frame=1` at the iPhone and Pixel presets, and `?web=1` at 1280px):
  - with seeded deals, starting a 2-player game where you are the dealer shows 4 cards and **Put down to start**
  - drawing from the face-up pile gives 4 cards, and throwing the same card back is allowed
  - **Throw and stop the bus** is absent on your first turn and absent when the score would be below 21
  - after you call, each computer takes exactly one more turn and then the showdown sheet lists every hand with its score
  - an 8-player game at 375 × 812 shows 7 seats, both piles and 4 cards, with no element overflowing the screen (`scrollWidth <= clientWidth`)
  - leaving mid-game via Back writes nothing to `switchBusGames`; finishing a game writes exactly one entry
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-table.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `BusTable.tsx` and its styles. Allow a test hook for seeded deals in the same way `TableGame` does (see `src/switch/engine/devDecks.ts`).
- [ ] **Step 4: Run** the spec. Expected: PASS. Then take screenshots on iPhone, Pixel and a 1280px laptop with the in-app browser and check them by eye.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus table for 2 to 8 players`.

### Task 7: Entry points and rules page

**Files:**
- Create: `src/screens/BusRules.tsx`, `src/screens/BusSetupPanel.tsx`
- Modify: `src/screens/PlayLobby.tsx` (a "Mini games" row below all Switch modes and the Deal button, with one small card-fan button (same look as the Switch way-to-play picker) "Stop the Bus: 3 cards, one suit, 31 is perfect" that opens `BusSetupPanel` in a `BottomSheet`), `src/screens/HomeHub.tsx` (a small card in `home-lower`, after Recent: "Also in the box: Stop the Bus", with buttons **Play** and **Rules**), `src/Prototype.tsx` (page `'BusRules'` with `SECTION.BusRules = 'Home'`, `startBus(setup: BusSetup)` that sets state and goes to `'Bus'`, plus new `onBus` and `onBusRules` props passed to `PlayLobby` and `HomeHub`)
- Test: `tests/e2e/bus-entry.spec.ts`

**Interfaces:**
- Consumes: `BusSetup` and `BusTable` from Task 6; `chooseComputers` and `COMPUTER_NAMES_IN_ORDER` from `series.ts`; `BottomSheet` and `FeltHeader` (compact).
- Produces: `BusSetupPanel({ onStart: (setup: BusSetup) => void, onRules: () => void })`. Choices: computers 1 to 7 (default 3), pick computers or random, level (Easy / Medium / Hard, default the remembered `switchComputerLevel`), and Single game / First to N (1-5) / Best of N (1, 3, 5, 7, 9). Remember the last choice under `switchBusChoice`.

The rules page has a short teaching story with real cards. It covers: the deal, values, one suit counts, a turn, when you may call, the last turns after a call, the showdown, play-offs, and running out of cards. It ends with **Play Stop the Bus**. Its wording must match `docs/RULES-RULINGS.md`.

- [ ] **Step 1: Write the failing tests:**
  - on Home the Stop the Bus card sits below the launch tiles and Recent, and is not one of the `.home-tile` buttons
  - on Play the "Mini games" row comes after the Deal button in DOM order
  - setup with 7 computers and Best of 3 starts a table with 7 seats
  - the bottom bar shows Play lit on the table and Home lit on the rules page
  - the rules page contains "31", "21" and "play-off"
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-entry.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the panel, rules page and the three modifications.
- [ ] **Step 4: Run** this spec plus `tests/e2e/switch-website.spec.ts` and `tests/e2e/switch-game-types.spec.ts`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus entry points on Home and Play, and its rules page`.

### Task 8: Me section and History

**Files:**
- Create: `src/components/BusStatsCard.tsx`
- Modify: `src/screens/MePage.tsx` (render `BusStatsCard` at the end of the overview, after the name controls; only when at least one Stop the Bus game exists, otherwise a single-line link "Try Stop the Bus" that calls `onBus`), `src/components/HistoryPanel.tsx` (new `EntryKind` and `HistoryCategory` `'bus'`, label "Stop the Bus", empty text "No Stop the Bus games yet."; `'bus'` entries appear only under the `'bus'` filter and are excluded from `'all'`, the streaks and every chart), `src/Prototype.tsx` (pass `onBus` to `MePage`)
- Test: `tests/e2e/bus-me.spec.ts`

**Interfaces:**
- Consumes: `getBusGames`, `summariseBusGames` from Task 5.
- Produces: `BusStatsCard({ games: readonly BusGame[], onHistory: () => void })`. It shows played, won, stops called, how often a call won, average stopping score, perfect 31s, times caught out, and play-offs played and won. The button **All Stop the Bus games** opens History with the `'bus'` filter.

- [ ] **Step 1: Write the failing tests:**
  - with 3 seeded Stop the Bus games (2 won), the card shows Played 3 and Won 2
  - the eight Me tiles show the same numbers as before the games were added
  - the History "Stop the Bus" filter lists 3 rows, each opening the full record (date, players, scores, who called)
  - "Everything" does not list them
- [ ] **Step 2: Run** `npx playwright test tests/e2e/bus-me.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** this spec plus `tests/e2e/switch-history.spec.ts` and `tests/e2e/switch-me-charts.spec.ts`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(bus): Stop the Bus stats on Me and its own History filter`.

### Task 9: Owner notes and full verification

**Files:**
- Modify: `AGENTS.md` (new section "Stop the Bus (owner decisions, 6 Dec 2026)": mini add-on placement, own stats, never in Switch numbers, 2-8 players, rules in RULES-RULINGS, stage 2 online pending)

- [ ] **Step 1:** Add the AGENTS.md section.
- [ ] **Step 2: Run** `npm run check:runtime`, `npm run build` and `npm run test:bus`, then the whole suite with `npx playwright test`. Expected: all PASS. Report any failures with their output.
- [ ] **Step 3:** Start the dev server through `.claude/launch.json` and play one full 4-player game and one Best of 3 in the in-app browser. Check the iPhone, Pixel and laptop layouts and share screenshots.
- [ ] **Step 4: Commit** `docs: record Stop the Bus owner decisions`.
