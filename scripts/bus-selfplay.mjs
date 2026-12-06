#!/usr/bin/env node
// Measures the Stop the Bus computer levels head to head: Easy v Medium, Medium v Hard and Easy v Hard, at 2 and 4
// players. At 4 players two seats play each level, alternating round the table. Each
// pair of games swaps the seats and keeps the dealer, so both levels deal equally often.
// Usage: node scripts/bus-selfplay.mjs [games=600] [seed=12345]
// The engine is TypeScript, so (like scripts/ai-selfplay.mjs) it is bundled with rolldown into a temporary file first.
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = "\0bus-selfplay-entry";
const bundle = await rolldown({
  input: ENTRY,
  platform: "node",
  logLevel: "warn",
  plugins: [
    {
      name: "bus-selfplay-entry",
      resolveId: (id) => (id === ENTRY ? id : null),
      load: (id) =>
        id === ENTRY
          ? [
              `export { applyBusAction, createBus } from ${JSON.stringify(path.join(root, "src/stopbus/rules.ts"))};`,
              `export { chooseBusAction, rememberBusAction } from ${JSON.stringify(path.join(root, "src/stopbus/ai.ts"))};`,
            ].join("\n")
          : null,
    },
  ],
});
const { output } = await bundle.generate({ format: "esm" });
await bundle.close();
const file = path.join(mkdtempSync(path.join(os.tmpdir(), "bus-selfplay-")), "engine.mjs");
writeFileSync(file, output[0].code);
const { applyBusAction, createBus, chooseBusAction, rememberBusAction } = await import(pathToFileURL(file).href);

const games = Number(process.argv[2] ?? 600);
let seed = Number(process.argv[3] ?? 12345);
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

/** One game; `levels[seat]` is that seat's level. Returns the winning seat. */
function play(levels, dealer) {
  let state = createBus(levels.length, dealer, random);
  let memory;
  for (let guard = 0; state.phase !== "over"; guard += 1) {
    if (guard > 5000) throw new Error("A game ran on too long");
    const action = chooseBusAction(state, levels[state.turn], random, memory);
    memory = rememberBusAction(memory, state, action);
    state = applyBusAction(state, action, random);
  }
  return state.winner;
}

/** Share of games won by level `b` against level `a`. */
function versus(a, b, seats) {
  let wins = 0;
  for (let game = 0; game < games; game += 1) {
    // Swap which level sits first every other game so neither side always sits in the same seats.
    const first = game % 2 === 0 ? a : b;
    const second = first === a ? b : a;
    const levels = Array.from({ length: seats }, (_, seat) => (seat % 2 === 0 ? first : second));
    // Rotate the dealer every two games, not every game, or it would always land on the same level's seat.
    const winner = play(levels, Math.floor(game / 2) % seats);
    if (levels[winner] === b) wins += 1;
  }
  const rate = wins / games;
  return { rate, margin: 1.96 * Math.sqrt((rate * (1 - rate)) / games) };
}

const NAMES = { relaxed: "Easy", standard: "Medium", sharp: "Hard" };
const PAIRS = [
  ["relaxed", "standard"],
  ["standard", "sharp"],
  ["relaxed", "sharp"],
];
console.log(`Stop the Bus self-play, ${games} games per line (fair share 50%)`);
for (const seats of [2, 4]) {
  console.log(`\n${seats} players${seats > 2 ? " (two seats each)" : ""}`);
  for (const [a, b] of PAIRS) {
    const { rate, margin } = versus(a, b, seats);
    console.log(`  ${NAMES[b].padEnd(6)} beats ${NAMES[a].padEnd(6)} ${(rate * 100).toFixed(1)}% ±${(margin * 100).toFixed(1)}`);
  }
}
