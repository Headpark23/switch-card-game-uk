import { expect, test } from "@playwright/test";
import { busCardValue, handScore } from "../../src/stopbus/score";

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
