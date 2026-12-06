import { expect, test } from "@playwright/test";
// @ts-expect-error plain JavaScript module
import { simulateBus } from "../../scripts/bus-sim.mjs";
import { applyBusAction, busLegalMoves } from "../../src/stopbus/rules";
import type { BusAction, BusState } from "../../src/stopbus/types";

/**
 * Stop the Bus: the engine against a second, independent reading of the written rules (scripts/bus-sim.mjs).
 * The simulator plays its own games; at each position the engine is handed the simulator's state.
 */

const key = (m: BusAction) =>
  m.type === "starter" ? `starter:${m.card}` : m.type === "draw" ? `draw:${m.from}` : `throw:${m.card}:${m.call ? "call" : "keep"}`;
const sorted = (moves: readonly BusAction[]) => moves.map(key).sort();
const sameCards = (a: readonly string[], b: readonly string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object"
    ? `{${Object.keys(v).sort().map((k) => `${k}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v);

// Everything the rules decide, apart from the shuffle (a play-off redeal shuffles all 52 cards afresh).
function differences(engine: BusState, written: BusState, redeal: boolean): string[] {
  const out: string[] = [];
  const same = (name: string, a: unknown, b: unknown) => {
    if (canonical(a) !== canonical(b)) out.push(`${name}: engine ${JSON.stringify(a)} vs rules ${JSON.stringify(b)}`);
  };
  same("turn", engine.turn, written.turn);
  same("phase", engine.phase, written.phase);
  same("dealer", engine.dealer, written.dealer);
  same("inHand", engine.inHand, written.inHand);
  same("hadTurn", engine.hadTurn, written.hadTurn);
  same("caller", engine.caller, written.caller);
  same("finalTurns", engine.finalTurns, written.finalTurns);
  same("playoff", engine.playoff, written.playoff);
  same("winner", engine.winner, written.winner);
  same("showdowns", engine.showdowns, written.showdowns);
  if (redeal) {
    same("hand sizes", engine.hands.map((h) => h.length), written.hands.map((h) => h.length));
    same("faceUp", engine.faceUp, written.faceUp);
    const all = [...engine.hands.flat(), ...engine.deck, ...engine.faceUp];
    if (new Set(all).size !== 52) out.push("redeal does not hold 52 distinct cards");
  } else {
    written.hands.forEach((h, i) => {
      if (!sameCards(engine.hands[i], h)) out.push(`hand ${i}: engine ${engine.hands[i]} vs rules ${h}`);
    });
    same("deck", engine.deck, written.deck);
    same("faceUp", engine.faceUp, written.faceUp);
  }
  return out;
}

test("the Stop the Bus engine agrees with the written rules for 2 to 8 players", () => {
  let checked = 0;
  const mismatches: string[] = [];
  for (let seats = 2; seats <= 8; seats += 1) {
    for (let g = 0; g < 25; g += 1) {
      const positions = simulateBus(seats, seats * 1000 + g);
      for (const { state, legal, chosen, after } of positions) {
        checked += 1;
        const label = `${seats}p game ${g} move ${checked}`;
        const engineLegal = sorted(busLegalMoves(state as BusState));
        if (JSON.stringify(engineLegal) !== JSON.stringify(sorted(legal))) {
          mismatches.push(`${label} legal moves: engine ${engineLegal} vs rules ${sorted(legal)}`);
          continue;
        }
        const engineAfter = applyBusAction(state as BusState, chosen as BusAction, () => 0.5);
        for (const d of differences(engineAfter, after as BusState, (after as BusState).playoff > (state as BusState).playoff)) {
          mismatches.push(`${label} after ${key(chosen)}: ${d}`);
        }
      }
    }
  }
  expect(mismatches.slice(0, 10)).toEqual([]);
  expect(mismatches.length).toBe(0);
  expect(checked).toBeGreaterThan(3000);
});
