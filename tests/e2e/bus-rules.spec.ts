import { expect, test } from "@playwright/test";
import { applyBusAction, busLegalMoves, canCall, createBus, STARTER_IS_A_TURN } from "../../src/stopbus/rules";
import { busCardValue, handScore } from "../../src/stopbus/score";
import type { BusState, CardId } from "../../src/stopbus/types";
import type { RandomSource } from "../../src/switch/engine/types";

test.describe("Stop the Bus scoring", () => {
  test("card values: ace 11, court cards and ten 10, others face value", () => {
    expect(busCardValue("AS")).toBe(11);
    expect(busCardValue("KH")).toBe(10);
    expect(busCardValue("10D")).toBe(10);
    expect(busCardValue("7C")).toBe(7);
  });

  test("a hand scores its best single-suit total", () => {
    expect(handScore(["AH", "KH", "5C"])).toBe(21);
    expect(handScore(["AS", "KS", "QS"])).toBe(31);
    expect(handScore(["2H", "3S", "4D"])).toBe(4);
    expect(handScore(["9C", "8C", "AH"])).toBe(17);
  });

  test("three of a kind means nothing", () => {
    expect(handScore(["7H", "7S", "7D"])).toBe(7);
  });
});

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

/** Sets exact positions: deck and faceUp list bottom first (top = last element). */
function withDeck(
  state: BusState,
  deck: readonly CardId[],
  faceUp: readonly CardId[],
  hands: readonly (readonly CardId[])[],
  extra: Partial<BusState> = {},
): BusState {
  return { ...state, deck, faceUp, hands, ...extra };
}

/** A 4-player hand in the draw phase, dealer 0, the starter already down. */
function afterStarter(seats: number, dealer = 0): BusState {
  const state = createBus(seats, dealer, seeded(7));
  return applyBusAction(state, { type: "starter", card: state.hands[dealer][0] }, seeded(1));
}

function turn(state: BusState, from: "deck" | "faceUp", card: CardId, call = false): BusState {
  const drawn = applyBusAction(state, { type: "draw", from }, seeded(1));
  return applyBusAction(drawn, call ? { type: "throw", card, call } : { type: "throw", card }, seeded(1));
}

test.describe("Stop the Bus engine", () => {
  test("the deal: dealer 4 cards, everyone else 3, the rest in the deck", () => {
    const state = createBus(8, 0, seeded(1));
    expect(state.hands[0]).toHaveLength(4);
    for (let seat = 1; seat < 8; seat += 1) expect(state.hands[seat]).toHaveLength(3);
    expect(state.deck).toHaveLength(52 - 25);
    expect(state.faceUp).toHaveLength(0);
    expect(state.phase).toBe("starter");
    expect(state.turn).toBe(0);
    expect(state.inHand).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(STARTER_IS_A_TURN).toBe(true);
    const all = new Set([...state.deck, ...state.hands.flat()]);
    expect(all.size).toBe(52);
  });

  test("the starter can be any of the dealer's four cards, then it is seat 1's turn to draw", () => {
    const state = createBus(8, 0, seeded(2));
    const moves = busLegalMoves(state);
    expect(moves).toEqual(state.hands[0].map((card) => ({ type: "starter", card })));
    for (const card of state.hands[0]) {
      const next = applyBusAction(state, { type: "starter", card }, seeded(1));
      expect(next.faceUp).toEqual([card]);
      expect(next.hands[0]).toHaveLength(3);
      expect(next.hands[0]).not.toContain(card);
      expect(next.turn).toBe(1);
      expect(next.phase).toBe("draw");
      expect(next.hadTurn[0]).toBe(true);
    }
    expect(state.hands[0]).toHaveLength(4);
  });

  test("legal moves: the two draws, then any of the four cards, with calls only when allowed", () => {
    const base = afterStarter(2);
    const state = withDeck(base, ["2C", "3C", "QS"], ["4D"], [["5D", "6D", "7D"], ["AS", "KS", "9H"]]);
    expect(busLegalMoves(state)).toEqual([
      { type: "draw", from: "deck" },
      { type: "draw", from: "faceUp" },
    ]);
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(drawn.phase).toBe("throw");
    expect(drawn.hands[1]).toEqual(["AS", "KS", "9H", "QS"]);
    expect(drawn.deck).toEqual(["2C", "3C"]);
    const moves = busLegalMoves(drawn);
    const throws = moves.filter((move) => move.type === "throw" && !move.call);
    expect(throws).toHaveLength(4);
    const calls = moves.filter((move) => move.type === "throw" && move.call);
    // Throwing the 9H keeps 31, the QS or KS keeps 21; throwing the AS leaves 20.
    expect(calls).toEqual([
      { type: "throw", card: "KS", call: true },
      { type: "throw", card: "9H", call: true },
      { type: "throw", card: "QS", call: true },
    ]);
    expect(() => applyBusAction(drawn, { type: "throw", card: "AS", call: true }, seeded(1))).toThrow();
    expect(() => applyBusAction(drawn, { type: "throw", card: "2C" }, seeded(1))).toThrow();
    expect(() => applyBusAction(state, { type: "throw", card: "AS" }, seeded(1))).toThrow();
  });

  test("you can throw back the card you just took from the face-up pile", () => {
    const base = afterStarter(2);
    const state = withDeck(base, ["2C", "3C"], ["4D", "8H"], [["5D", "6D", "7D"], ["AS", "KS", "9H"]]);
    const drawn = applyBusAction(state, { type: "draw", from: "faceUp" }, seeded(1));
    expect(drawn.faceUp).toEqual(["4D"]);
    expect(drawn.hands[1]).toContain("8H");
    const thrown = applyBusAction(drawn, { type: "throw", card: "8H" }, seeded(1));
    expect(thrown.faceUp).toEqual(["4D", "8H"]);
    expect(thrown.hands[1]).toEqual(["AS", "KS", "9H"]);
    expect(thrown.turn).toBe(0);
    expect(thrown.phase).toBe("draw");
  });

  test("nobody calls until everyone has had a turn; the dealer's starter counts", () => {
    const base = afterStarter(4);
    const best: CardId[] = ["AS", "KS", "QS"];
    let state = withDeck(base, ["2C", "3C", "4C", "5C", "6C"], ["2D"], [["5D", "6D", "7D"], best, ["AH", "KH", "QH"], ["AD", "KD", "QD"]]);
    expect(canCall(state)).toBe(false);
    // Seat 1 holds 31 on its first turn but cannot call.
    let drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(canCall(drawn)).toBe(false);
    expect(busLegalMoves(drawn).some((move) => move.type === "throw" && move.call)).toBe(false);
    state = applyBusAction(drawn, { type: "throw", card: "6C" }, seeded(1));
    // Seat 2 likewise.
    drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(drawn.turn).toBe(2);
    expect(canCall(drawn)).toBe(false);
    state = applyBusAction(drawn, { type: "throw", card: "5C" }, seeded(1));
    // Seat 3, to the dealer's right, is last round and may call on its first turn.
    drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(drawn.turn).toBe(3);
    expect(canCall(drawn)).toBe(true);
    const called = applyBusAction(drawn, { type: "throw", card: "4C", call: true }, seeded(1));
    expect(called.caller).toBe(3);
  });

  test("with two players the non-dealer may call on their first turn", () => {
    const base = afterStarter(2);
    const state = withDeck(base, ["2C", "QS"], ["2D"], [["5D", "6D", "7D"], ["AS", "KS", "9H"]]);
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(canCall(drawn)).toBe(true);
  });

  test("you cannot call when your score after the throw is 20", () => {
    const base = afterStarter(2);
    const state = withDeck(base, ["2C", "QS"], ["2D"], [["5D", "6D", "7D"], ["KS", "JS", "9H"]]);
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    // K, J, Q of spades: throwing the 9H keeps 30, throwing any spade leaves 20.
    expect(() => applyBusAction(drawn, { type: "throw", card: "KS", call: true }, seeded(1))).toThrow();
    expect(() => applyBusAction(drawn, { type: "throw", card: "QS", call: true }, seeded(1))).toThrow();
    expect(applyBusAction(drawn, { type: "throw", card: "9H", call: true }, seeded(1)).caller).toBe(1);
  });

  test("after a call each other player gets exactly one more turn, then the showdown", () => {
    const base = afterStarter(4);
    let state = withDeck(
      base,
      ["2C", "3C", "4C", "5C", "6C", "7C", "8C"],
      ["2D"],
      [["5D", "6D", "7D"], ["2H", "3H", "4H"], ["AS", "KS", "9S"], ["8D", "9D", "3S"]],
      { hadTurn: [true, true, false, true] },
    );
    state = { ...state, turn: 2 };
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    state = applyBusAction(drawn, { type: "throw", card: "8C", call: true }, seeded(1));
    expect(state.caller).toBe(2);
    expect(state.finalTurns).toEqual([3, 0, 1]);
    expect(state.turn).toBe(3);
    state = turn(state, "deck", "7C");
    expect(state.turn).toBe(0);
    expect(canCall(applyBusAction(state, { type: "draw", from: "deck" }, seeded(1)))).toBe(false);
    state = turn(state, "deck", "6C");
    expect(state.turn).toBe(1);
    expect(state.showdowns).toHaveLength(0);
    state = turn(state, "deck", "5C");
    expect(state.finalTurns).toEqual([]);
    expect(state.showdowns).toEqual([{
      scores: [18, 9, 30, 17],
      hands: [["5D", "6D", "7D"], ["2H", "3H", "4H"], ["AS", "KS", "9S"], ["8D", "9D", "3S"]],
      top: [2],
      caller: 2,
    }]);
    expect(state.winner).toBe(2);
    expect(state.phase).toBe("over");
    expect(busLegalMoves(state)).toEqual([]);
    expect(state.hands[2]).toEqual(["AS", "KS", "9S"]);
  });

  test("when the deck runs out the face-up pile turns over, the last card thrown staying face up", () => {
    const base = afterStarter(2);
    const state = withDeck(base, [], ["2D", "3D", "4D", "5D"], [["5H", "6H", "7H"], ["AS", "KS", "9H"]]);
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    // The oldest card, 2D, becomes the top of the new deck and is drawn.
    expect(drawn.hands[1]).toContain("2D");
    expect(drawn.deck).toEqual(["4D", "3D"]);
    expect(drawn.faceUp).toEqual(["5D"]);
  });

  test("the deck turns over during the last turns after a call too", () => {
    const base = afterStarter(2);
    let state = withDeck(base, ["8C"], ["2D", "3D"], [["5H", "6H", "7H"], ["AS", "KS", "9H"]]);
    state = turn(state, "deck", "8C", true);
    expect(state.caller).toBe(1);
    expect(state.deck).toEqual([]);
    expect(state.faceUp).toEqual(["2D", "3D", "8C"]);
    const drawn = applyBusAction(state, { type: "draw", from: "deck" }, seeded(1));
    expect(drawn.hands[0]).toContain("2D");
    expect(drawn.deck).toEqual(["3D"]);
    expect(drawn.faceUp).toEqual(["8C"]);
  });

  test("a two-player tie starts a play-off between both, the deal moving left", () => {
    const base = afterStarter(2);
    let state = withDeck(base, ["2C", "3C", "4C"], ["2D"], [["AH", "KH", "5C"], ["AS", "KS", "9H"]]);
    state = turn(state, "deck", "9H", true);
    state = turn(state, "deck", "3C");
    expect(state.showdowns).toEqual([{
      scores: [21, 21],
      hands: [["AH", "KH", "5C"], ["AS", "KS", "4C"]],
      top: [0, 1],
      caller: 1,
    }]);
    expect(state.winner).toBeNull();
    expect(state.playoff).toBe(1);
    expect(state.inHand).toEqual([0, 1]);
    expect(state.dealer).toBe(1);
    expect(state.turn).toBe(1);
    expect(state.phase).toBe("starter");
    expect(state.caller).toBeNull();
    expect(state.finalTurns).toEqual([]);
    expect(state.hands[1]).toHaveLength(4);
    expect(state.hands[0]).toHaveLength(3);
    expect(state.faceUp).toEqual([]);
    expect(state.deck).toHaveLength(52 - 7);
    expect(new Set([...state.deck, ...state.hands.flat()]).size).toBe(52);
    expect(state.hadTurn).toEqual([false, false]);
    const started = applyBusAction(state, { type: "starter", card: state.hands[1][0] }, seeded(1));
    expect(started.turn).toBe(0);
    expect(started.hadTurn).toEqual([false, true]);
  });

  test("play-offs narrow to the tied players each time, the deal moving left", () => {
    const base = createBus(5, 0, seeded(3));
    // Seat 4 is the last to go round; it calls and seats 0, 1, 2, 3 take their last turns.
    let state = withDeck(
      { ...base, phase: "draw", turn: 4, hadTurn: [true, true, true, true, false] },
      ["2C", "3C", "4C", "5C", "6C", "7C"],
      ["2D"],
      [["4H", "5H", "6H"], ["AS", "KS", "9H"], ["3D", "4D", "5D"], ["AH", "KH", "8D"], ["AD", "KD", "9C"]],
    );
    state = turn(state, "deck", "7C", true);
    expect(state.caller).toBe(4);
    for (const card of ["6C", "5C", "4C", "3C"] as CardId[]) state = turn(state, "deck", card);
    expect(state.showdowns[0]).toEqual({
      scores: [15, 21, 12, 21, 21],
      hands: [["4H", "5H", "6H"], ["AS", "KS", "9H"], ["3D", "4D", "5D"], ["AH", "KH", "8D"], ["AD", "KD", "9C"]],
      top: [1, 3, 4],
      caller: 4,
    });
    expect(state.playoff).toBe(1);
    expect(state.inHand).toEqual([1, 3, 4]);
    expect(state.dealer).toBe(1);
    expect(state.hands[0]).toEqual([]);
    expect(state.hands[2]).toEqual([]);
    expect(state.hands[1]).toHaveLength(4);
    expect(state.deck).toHaveLength(52 - 10);

    // The new dealer's starter counts; play passes 1 -> 3 -> 4, skipping seats who are out.
    state = applyBusAction(state, { type: "starter", card: state.hands[1][0] }, seeded(1));
    expect(state.turn).toBe(3);
    state = withDeck(
      state,
      ["2C", "3C", "4C", "5C"],
      ["2S"],
      [[], ["AH", "KH", "QH"], [], ["AS", "KS", "QS"], ["AD", "KD", "3H"]],
    );
    state = turn(state, "deck", "5C");
    expect(state.turn).toBe(4);
    state = turn(state, "deck", "4C", true);
    expect(state.finalTurns).toEqual([1, 3]);
    state = turn(state, "deck", "3C");
    state = turn(state, "deck", "2C");
    expect(state.showdowns[1]).toEqual({
      scores: [31, 31, 21],
      hands: [["AH", "KH", "QH"], ["AS", "KS", "QS"], ["AD", "KD", "3H"]],
      top: [1, 3],
      caller: 4,
    });
    expect(state.playoff).toBe(2);
    expect(state.inHand).toEqual([1, 3]);
    expect(state.dealer).toBe(3);
    expect(state.winner).toBeNull();
    expect(state.hands[4]).toEqual([]);
    expect(state.hands[3]).toHaveLength(4);
  });

  test("a tied showdown keeps the tied hands' cards after the play-off redeal", () => {
    const base = afterStarter(3);
    let state = withDeck(base, ["2C", "3C", "4C", "5C"], ["2D"], [["4H", "5H", "6H"], ["AS", "KS", "9H"], ["AD", "KD", "8S"]]);
    state = turn(state, "deck", "9H");
    state = turn(state, "deck", "4C", true);
    state = turn(state, "deck", "3C");
    state = turn(state, "deck", "2C");
    expect(state.playoff).toBe(1);
    expect(state.inHand).toEqual([1, 2]);
    // The redeal has replaced everyone's cards, but the showdown still shows what was held.
    expect(state.hands[1]).not.toEqual(["AS", "KS", "5C"]);
    expect(state.showdowns[0].hands).toEqual([["4H", "5H", "6H"], ["AS", "KS", "5C"], ["AD", "KD", "8S"]]);
    expect(state.showdowns[0].scores).toEqual([15, 21, 21]);
    expect(state.showdowns[0].top).toEqual([1, 2]);
  });

  test("holding 31 without calling does not win until the showdown", () => {
    const base = afterStarter(2);
    let state = withDeck(base, ["2C", "3C", "4C", "5C"], ["2D"], [["4H", "5H", "6H"], ["AS", "KS", "QS"]]);
    state = turn(state, "deck", "5C");
    expect(state.winner).toBeNull();
    expect(state.phase).toBe("draw");
    expect(state.turn).toBe(0);
    state = turn(state, "deck", "4C");
    state = turn(state, "deck", "3C");
    expect(state.winner).toBeNull();
    state = turn(state, "deck", "2C");
    expect(state.winner).toBeNull();
    expect(state.phase).toBe("draw");
  });

  test("illegal actions throw and never change the state", () => {
    const state = createBus(3, 1, seeded(5));
    expect(state.turn).toBe(1);
    expect(() => applyBusAction(state, { type: "draw", from: "deck" }, seeded(1))).toThrow();
    expect(() => applyBusAction(state, { type: "starter", card: state.hands[0][0] }, seeded(1))).toThrow();
    const started = applyBusAction(state, { type: "starter", card: state.hands[1][0] }, seeded(1));
    expect(started.turn).toBe(2);
    expect(state.hands[1]).toHaveLength(4);
    const empty = withDeck(started, [], ["9S"], started.hands);
    expect(() => applyBusAction(empty, { type: "draw", from: "deck" }, seeded(1))).toThrow();
  });
});
