import { expect, test } from "@playwright/test";
import { chooseBusAction, rememberBusAction, type BusMemory } from "../../src/stopbus/ai";
import { matchWinner, nextDealer } from "../../src/stopbus/match";
import { applyBusAction, busLegalMoves, createBus } from "../../src/stopbus/rules";
import type { BusState } from "../../src/stopbus/types";
import type { ComputerLevel } from "../../src/switch/ai/ai";
import type { RandomSource } from "../../src/switch/engine/types";

function seeded(seed: number): RandomSource {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS: readonly ComputerLevel[] = ["relaxed", "standard", "sharp"];

test.describe("Stop the Bus computer players", () => {
  for (const level of LEVELS) {
    test(`${level}: 200 random positions, every choice is a legal move`, () => {
      const random = seeded(level.length * 101);
      let checked = 0;
      let game = 0;
      while (checked < 200) {
        const seats = 2 + (game % 7);
        let state: BusState = createBus(seats, game % seats, random);
        let memory: BusMemory | undefined;
        game += 1;
        for (let step = 0; step < 400 && state.phase !== "over"; step += 1) {
          const legal = busLegalMoves(state);
          const action = chooseBusAction(state, level, random, memory);
          expect(legal).toContainEqual(action);
          checked += 1;
          memory = rememberBusAction(memory, state, action);
          state = applyBusAction(state, action, random);
        }
        expect(state.phase).toBe("over");
      }
    });
  }

  test("a Medium dealer at 2 players holding AS KS QS 2H throws 2H and calls when allowed", () => {
    const base = createBus(2, 0, seeded(3));
    // The dealer's starter, then seat 1's turn, so everyone has had a turn: the dealer has drawn and holds four.
    const state: BusState = {
      ...base,
      hands: [["AS", "KS", "QS", "2H"], ["3C", "4D", "5H"]],
      deck: ["9C", "8D", "7H"],
      faceUp: ["6C", "JD"],
      phase: "throw",
      turn: 0,
      hadTurn: [true, true],
    };
    expect(chooseBusAction(state, "standard", seeded(1))).toEqual({ type: "throw", card: "2H", call: true });
  });

  test("a dealer puts down the card that least hurts its hand as the starter", () => {
    const state: BusState = { ...createBus(2, 0, seeded(4)), hands: [["AS", "KS", "QS", "2H"], ["3C", "4D", "5H"]] };
    for (const level of LEVELS) expect(chooseBusAction(state, level, seeded(1))).toEqual({ type: "starter", card: "2H" });
  });

  test("Easy calls as soon as it is allowed at 21 or more", () => {
    const base = createBus(2, 0, seeded(5));
    const state: BusState = {
      ...base,
      hands: [["AS", "KS", "3D", "2H"], ["3C", "4D", "5H"]],
      deck: ["9C", "8D", "7H"],
      faceUp: ["6C", "JD"],
      phase: "throw",
      turn: 0,
      hadTurn: [true, true],
    };
    const action = chooseBusAction(state, "relaxed", seeded(1));
    expect(action).toMatchObject({ type: "throw", call: true });
  });

  test("Easy takes the face-up card only when it raises its score", () => {
    const base = createBus(2, 0, seeded(6));
    const draw = (top: string): BusState => ({
      ...base,
      hands: [["2C", "3D", "4H"], ["AS", "KS", "5H"]],
      deck: ["9C", "8D", "7H"],
      faceUp: ["6C", top],
      phase: "draw",
      turn: 1,
      hadTurn: [true, false],
    });
    expect(chooseBusAction(draw("QS"), "relaxed", seeded(1))).toEqual({ type: "draw", from: "faceUp" });
    expect(chooseBusAction(draw("2D"), "relaxed", seeded(1))).toEqual({ type: "draw", from: "deck" });
  });

  test("the computer only reasons from what a player at the table could see", () => {
    // Two positions identical for seat 1 but with different hidden cards: the same choice either way.
    const base = createBus(3, 0, seeded(8));
    const position = (other: readonly string[], deck: readonly string[]): BusState => ({
      ...base,
      hands: [other, ["AS", "KS", "5H"], ["2D", "3D", "4D"]],
      deck,
      faceUp: ["6C", "QH"],
      phase: "draw",
      turn: 1,
      hadTurn: [true, false, false],
    });
    for (const level of LEVELS) {
      const a = chooseBusAction(position(["7C", "8C", "9C"], ["QS", "JS", "10S"]), level, seeded(2));
      const b = chooseBusAction(position(["QS", "JS", "10S"], ["7C", "8C", "9C"]), level, seeded(2));
      expect(a).toEqual(b);
    }
  });
});

test.describe("Stop the Bus matches", () => {
  test("First to N: the first to reach N wins", () => {
    expect(matchWinner([3, 1], { type: "first", games: 3 }, 4)).toBe(0);
    expect(matchWinner([2, 1], { type: "first", games: 3 }, 3)).toBeNull();
  });

  test("Best of N: a lead nobody can catch wins early", () => {
    expect(matchWinner([2, 0], { type: "best", games: 3 }, 2)).toBe(0);
    expect(matchWinner([1, 1], { type: "best", games: 3 }, 2)).toBeNull();
  });

  test("Best of N: level after N games means play on until someone leads", () => {
    expect(matchWinner([1, 1, 1], { type: "best", games: 3 }, 3)).toBeNull();
    expect(matchWinner([2, 1, 1], { type: "best", games: 3 }, 4)).toBe(0);
  });

  test("a single game is best of one", () => {
    expect(matchWinner([0, 1], { type: "best", games: 1 }, 1)).toBe(1);
  });

  test("the deal moves one seat to the left", () => {
    expect(nextDealer(7, 8)).toBe(0);
    expect(nextDealer(0, 2)).toBe(1);
  });
});
