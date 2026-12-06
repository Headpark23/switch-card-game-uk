import { createShoe } from "../switch/engine/cards";
import { shuffled } from "../switch/engine/draw";
import type { RandomSource } from "../switch/engine/types";
import { handScore } from "./score";
import { MIN_CALL, STARTER_IS_A_TURN } from "./types";
import type { BusAction, BusShowdown, BusState, CardId } from "./types";

export { STARTER_IS_A_TURN };

/** The next seat to the left (seat + 1) that is still in this hand. */
function nextInHand(inHand: readonly number[], seats: number, seat: number): number {
  for (let step = 1; step <= seats; step += 1) {
    const candidate = (seat + step) % seats;
    if (inHand.includes(candidate)) return candidate;
  }
  return seat;
}

/** Shuffle one deck and deal 3 to each seat in the hand, 4 to the dealer (rulings 39, 40). */
function deal(
  seats: number,
  dealer: number,
  inHand: readonly number[],
  random: RandomSource,
): Pick<BusState, "hands" | "deck" | "faceUp" | "hadTurn" | "turn" | "phase" | "caller" | "finalTurns"> {
  const deck = shuffled(createShoe(1), random);
  const hands: CardId[][] = Array.from({ length: seats }, () => []);
  for (const seat of inHand) {
    const count = seat === dealer ? 4 : 3;
    for (let index = 0; index < count; index += 1) hands[seat].push(deck.pop() as CardId);
  }
  return {
    hands,
    deck,
    faceUp: [],
    hadTurn: Array.from({ length: seats }, () => false),
    turn: dealer,
    phase: "starter",
    caller: null,
    finalTurns: [],
  };
}

export function createBus(seats: number, dealer: number, random: RandomSource): BusState {
  if (!Number.isInteger(seats) || seats < 2 || seats > 8) throw new Error(`Stop the Bus needs 2 to 8 players, not ${seats}`);
  if (!Number.isInteger(dealer) || dealer < 0 || dealer >= seats) throw new Error(`No seat ${dealer} to deal from`);
  const inHand = Array.from({ length: seats }, (_, seat) => seat);
  return { seats, dealer, inHand, playoff: 0, showdowns: [], winner: null, ...deal(seats, dealer, inHand, random) };
}

/** Ruling 45: no call yet, not in the last turns, and every seat in the hand has had a turn (this one included). */
function callOpen(state: BusState): boolean {
  if (state.phase !== "throw" || state.caller !== null) return false;
  return state.inHand.every((seat) => seat === state.turn || state.hadTurn[seat]);
}

/** True when the player to move may call on some throw this turn: open to calls and a throw leaves 21 or more. */
export function canCall(state: BusState): boolean {
  if (!callOpen(state)) return false;
  const hand = state.hands[state.turn];
  return hand.some((card) => handScore(without(hand, card)) >= MIN_CALL);
}

function without(hand: readonly CardId[], card: CardId): CardId[] {
  const index = hand.indexOf(card);
  return index < 0 ? [...hand] : [...hand.slice(0, index), ...hand.slice(index + 1)];
}

function canDrawFromDeck(state: BusState): boolean {
  return state.deck.length > 0 || state.faceUp.length > 1;
}

export function busLegalMoves(state: BusState): BusAction[] {
  const hand = state.hands[state.turn];
  switch (state.phase) {
    case "starter":
      return hand.map((card) => ({ type: "starter", card }));
    case "draw": {
      const moves: BusAction[] = [];
      if (canDrawFromDeck(state)) moves.push({ type: "draw", from: "deck" });
      if (state.faceUp.length > 0) moves.push({ type: "draw", from: "faceUp" });
      return moves;
    }
    case "throw": {
      const moves: BusAction[] = hand.map((card) => ({ type: "throw", card }));
      if (callOpen(state)) {
        for (const card of hand) {
          if (handScore(without(hand, card)) >= MIN_CALL) moves.push({ type: "throw", card, call: true });
        }
      }
      return moves;
    }
    default:
      return [];
  }
}

function setSeat<T>(list: readonly T[], seat: number, value: T): T[] {
  return list.map((item, index) => (index === seat ? value : item));
}

/** Ruling 48: a single top score wins; a tie sends only the tied seats into a play-off, the deal moving left. */
function showdown(state: BusState, random: RandomSource): BusState {
  const scores = state.inHand.map((seat) => handScore(state.hands[seat]));
  const best = Math.max(...scores);
  const top = state.inHand.filter((_, index) => scores[index] === best);
  const hands = state.inHand.map((seat) => [...state.hands[seat]]);
  const record: BusShowdown = { scores, hands, top, caller: state.caller };
  const showdowns = [...state.showdowns, record];
  if (top.length === 1) {
    return { ...state, phase: "over", finalTurns: [], showdowns, winner: top[0] };
  }
  const dealer = nextInHand(top, state.seats, state.dealer);
  return {
    ...state,
    ...deal(state.seats, dealer, top, random),
    dealer,
    inHand: top,
    playoff: state.playoff + 1,
    showdowns,
    winner: null,
  };
}

export function applyBusAction(state: BusState, action: BusAction, random: RandomSource): BusState {
  const seat = state.turn;
  const hand = state.hands[seat];

  if (action.type === "starter") {
    if (state.phase !== "starter") throw new Error("The starter has already been put down");
    if (!hand.includes(action.card)) throw new Error(`The dealer does not hold ${action.card}`);
    return {
      ...state,
      hands: setSeat(state.hands, seat, without(hand, action.card)),
      faceUp: [...state.faceUp, action.card],
      hadTurn: STARTER_IS_A_TURN ? setSeat(state.hadTurn, seat, true) : state.hadTurn,
      turn: nextInHand(state.inHand, state.seats, seat),
      phase: "draw",
    };
  }

  if (action.type === "draw") {
    if (state.phase !== "draw") throw new Error("It is not time to draw");
    let deck = state.deck;
    let faceUp = state.faceUp;
    let card: CardId;
    if (action.from === "faceUp") {
      if (faceUp.length === 0) throw new Error("There is no face-up card to take");
      card = faceUp[faceUp.length - 1];
      faceUp = faceUp.slice(0, -1);
    } else {
      if (deck.length === 0) {
        // Ruling 49: turn the face-up pile over, leaving the last card thrown face up.
        if (faceUp.length < 2) throw new Error("There are no cards left to draw");
        deck = faceUp.slice(0, -1).reverse();
        faceUp = faceUp.slice(-1);
      }
      card = deck[deck.length - 1];
      deck = deck.slice(0, -1);
    }
    return {
      ...state,
      deck,
      faceUp,
      hands: setSeat(state.hands, seat, [...hand, card]),
      hadTurn: setSeat(state.hadTurn, seat, true),
      phase: "throw",
    };
  }

  if (state.phase !== "throw") throw new Error("It is not time to throw");
  if (!hand.includes(action.card)) throw new Error(`Seat ${seat} does not hold ${action.card}`);
  const kept = without(hand, action.card);
  if (action.call) {
    if (!callOpen(state)) throw new Error("Nobody may call yet");
    if (handScore(kept) < MIN_CALL) throw new Error(`A call needs ${MIN_CALL} or more`);
  }
  const thrown: BusState = {
    ...state,
    hands: setSeat(state.hands, seat, kept),
    faceUp: [...state.faceUp, action.card],
  };

  if (action.call) {
    // Ruling 46: every other player gets exactly one more turn, from the caller's left.
    const finalTurns: number[] = [];
    for (let next = nextInHand(state.inHand, state.seats, seat); next !== seat; next = nextInHand(state.inHand, state.seats, next)) {
      finalTurns.push(next);
    }
    return { ...thrown, caller: seat, finalTurns, turn: finalTurns[0], phase: "draw" };
  }

  if (state.caller !== null) {
    const finalTurns = state.finalTurns.filter((owed) => owed !== seat);
    if (finalTurns.length === 0) return showdown({ ...thrown, finalTurns, phase: "showdown" }, random);
    return { ...thrown, finalTurns, turn: finalTurns[0], phase: "draw" };
  }

  return { ...thrown, turn: nextInHand(state.inHand, state.seats, seat), phase: "draw" };
}
