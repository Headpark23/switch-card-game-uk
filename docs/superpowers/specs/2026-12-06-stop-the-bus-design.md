# Stop the Bus: a mini side game inside Switch

Design, 6 December 2026. Owner decisions are marked as such; anything marked "builder's call" or "my call" is a proposal the owner has not ruled on.

## Intent

Add a second, smaller card game, **Stop the Bus**, to the Switch app. It is a mini add-on, not a second headline game: Switch keeps all of its billing, tabs and home tiles. Stop the Bus should be playable against the computer and online with friends, with its own small set of stats that never touch the Switch record.

Why: the owner plays it on real card nights alongside Switch and wants the same app to cover it, without diluting Switch.

## Goals

- A complete, rules-enforced game of Stop the Bus against 1 to 7 computers (2 to 8 at the table).
- The same game online at a private table of friends and family, with computers filling empty seats.
- "First to N wins" and "Best of N" matches, reusing the Switch match formats.
- A short rules page for Stop the Bus.
- Its own section on Me with Stop the Bus stats.

## Non-goals (for now)

- No new bottom tab, no Home launch tile, no hero billing.
- Stop the Bus results do not count towards the Switch record, streaks, badges, trophies, passport or the nine Me tiles (owner decision).
- No guided practice game or coach, no puzzles, no Score-tab logging of real nights, no club sync of Stop the Bus results. These can follow later.
- No tournament formats (Knock Out, Last One Out, Group Play, Cup, Darts, Dominoes) for Stop the Bus.
- No generic multi-game engine refactor (approach B, rejected).

## Anti-goals

- Anything that changes Switch rules, the Switch engine, Switch stats or existing storage keys.
- Stop the Bus looking like it is on equal footing with Switch.
- Any seat seeing another seat's hand or the deck order online.

## Rules (owner decisions, 6 Dec 2026)

To be recorded as a new "Stop the Bus" section in `docs/RULES-RULINGS.md` and treated as sacrosanct like the Switch rulings.

1. **Players and deck:** 2 to 8 players, one standard 52-card deck, no jokers.
2. **Deal:** everyone gets 3 cards; the dealer gets 4.
3. **Starter:** the dealer places any one of their four cards face up to start the face-up pile. The lowest is common, but it is the dealer's free choice.
4. **Values:** Ace 11; King, Queen, Jack and 10 are 10; 2 to 9 are their face value.
5. **Score:** only cards of one suit count; a hand scores its best single-suit total. A♥ K♥ 5♣ scores 21. Three of a kind means nothing. The best possible hand is 31.
6. **A turn:** play goes round from the dealer's left. Take either the top face-up card or the top card of the deck, then throw any one card face up, so you hold 3. You may throw back the very card you just took. Nobody may look below the top card of either pile.
7. **Calling "Stop the bus":** after drawing and throwing on your turn, you may call if your hand scores **21 or more**. Nobody may call until every player has had at least one turn; the dealer putting down the starter counts as the dealer's turn (owner decision, 6 Dec 2026). Holding 31 does not win on its own; you must still call.
8. **After a call:** every other player gets exactly one more turn (draw and throw). The caller does not. Then all hands are shown.
9. **Winner:** the highest score wins. A caller who is beaten simply loses; there is no extra penalty.
10. **Ties:** there are no draws. If two or more players tie for the top score, only those tied play another hand as a play-off; everyone else is out of that game. Play-offs repeat until one player wins, and only the play-off winner wins the game. The deal moves one seat to the left for each play-off hand. *(Owner decision, 6 Dec 2026; applies with 2 players too.)*
11. **Deck runs out:** turn the face-up pile over to make a new deck, leaving the last card thrown face up.
12. **Games:** one hand (plus any play-offs) is one game, and every game has exactly one winner, so a match never sees a draw. Matches use "First to N wins" (1 to 5) or "Best of N" (1, 3, 5, 7, 9), as in Switch.

## Where it lives (owner: a mini add-on, not equal billing)

- **Home:** one small card, "Also in the box: Stop the Bus", below the existing content. It is not a launch tile.
- **Play:** a "Mini games" row below all the Switch modes in the lobby. Picking it opens a compact Stop the Bus setup (number of computers 1 to 7, pick computers or random, level, Single game / First to N / Best of N).
- **Play with friends:** "Stop the Bus" appears as one more way to play when starting a table, below the Switch modes.
- **Rules:** a short Stop the Bus rules page under Home > Learn rules, linked from the Home card and the setup screen.
- **Me:** a "Stop the Bus" section of its own, below the Switch content.

## Stats (owner decision: own section)

Stored under new keys only (to be added to `docs/STORAGE-KEYS.md`), never in `switchComputerGames` or other Switch keys. Both computer and online games count. The section shows:

- games played and won
- stops called, and how often a call won
- average stopping score
- perfect 31s
- times caught out (called and was beaten)
- play-offs played and won

## Approaches

- **A. Separate mini-game alongside Switch (chosen by the owner).** Its own rules engine, computer tactics and table screen in their own folder, reusing what is already game-neutral: felt table, card art, computer names and voices, match formats, online room plumbing (masked views, absent-player countdown, codes). Low risk to Switch.
- **B. Generalise the engine into a multi-game framework, then port both games.** Cleaner for many future games, but reworks the working Switch engine, table screen and online server. Rejected: risks Switch for a small add-on and goes against "don't rebuild working features".
- **C. Computer-only first, online bolted on later.** Fastest to try, but the rules and table would need rework once the server and 8 seats arrive. Rejected in favour of A.

**Delivery (owner decision): A, in two stages.**

1. **Stage 1:** rules engine and rulings, computer players, table screen (up to 8 seats), Play entry and setup, Home card, rules page, Me section and stats storage.
2. **Stage 2:** online with friends, using the same rules engine from stage 1 (bundled into the server the same way `npm run build:engine` bundles Switch today), with an 8-seat online layout.

## How it fits the existing code (for the builder)

- New code in its own folder (for example `src/stopbus/`): a pure rules engine with the same shape as Switch (`state`, `legalMoves`, `applyAction`), scoring, and computer tactics. Nothing in `src/switch/engine` changes.
- A simulation script and a test proving the engine follows the written rules, mirroring `scripts/table-sim.mjs` and `tests/switch-rules-sim.spec.ts`.
- Table screen built from the existing felt table and card components, with an 8-seat layout. Moves are walked step by step (draw, throw, call) like `src/switch/presentation.ts`; the final state is never shown early.
- Match formats reuse `MatchType`, `MATCH_FIRST_TO` and `MATCH_BEST_OF` from `src/switch/formats/series.ts`.
- Online: `api/_room.js` gains a Stop the Bus game kind whose moves are handled by the Stop the Bus engine; Switch room behaviour is unchanged. The server alone sees hands and the deck, and sends each seat a masked view. Absent-player countdown (30 s warning, computer plays at 40 s) applies as in Switch.
- Protected runtime files (`src/App.tsx`, `src/mobile/`, etc.) are not touched.

## Left to the builder (my calls, to be checked by the owner)

- Computer levels reuse Easy / Medium / Hard; tactics (when to call, what to throw, when to take the face-up card) are designed for Stop the Bus and measured with a self-play script.
- Computer think time: at least 2 seconds per turn (draw and throw shown as one turn), not Switch's 5 seconds, because 8 seats would otherwise drag. Table talk: the existing generic reactions and voices only.
- "Average stopping score" is the caller's score at the moment of the call.
- Stop the Bus games appear in Me > History with a "Stop the Bus" label and tap through to the full record, in keeping with "Nobody loses a score", but they are excluded from every Switch number.
- Stop the Bus stats follow a signed-in account across devices, like Switch stats, under their own keys.
- Online tables take up to 8 people, with computers in any empty seats.
- Dealer moves one seat to the left after each game in a match.
- Reactions and banter reuse the existing reaction set; no Stop the Bus card talk in stage 1.
- No replays of Stop the Bus games in stage 1.
- Home card and Me section styling follow the existing cream, forest-green and gold system, in a visibly smaller treatment than Switch.
