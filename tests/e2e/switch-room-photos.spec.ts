import { expect, test } from "@playwright/test";

test("room photos load without changing the guided hand, and the choice survives reload", async ({ page }) => {
  await page.goto("/?testDeck=1");
  await page.getByRole("button", { name: "Learn the rules", exact: true }).click();
  await page.getByRole("button", { name: /Guided practice game/ }).click();
  const hand = page.locator(".player-hand img");
  await expect(hand).toHaveCount(7);
  const faces = () => hand.evaluateAll(cards => cards.map(card => card.getAttribute("src")));
  const before = await faces();
  await page.getByTestId("toggle-style").click();
  const picker = page.getByRole("group", { name: "Choose room vibe" });
  const photo = page.locator(".room-photo img");
  for (const name of ["Boxing Day", "Last Bus Home", "The Shortcut", "Check-in at Sunset",
    "Ten Pence", "Saturday Skate", "Last Orders", "Drive-In", "Summer Holiday", "Side B"]) {
    const option = picker.getByRole("button", { name, exact: true });
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await expect(photo).toHaveAttribute("src", new RegExp(name.toLowerCase().replaceAll(" ", "-") + "\\.webp$"));
    await photo.evaluate((image: HTMLImageElement) => image.decode());
    expect(await faces()).toEqual(before);
  }
  await page.reload();
  await expect(page.getByRole("button", { name: "Side B", exact: true })).toHaveAttribute("aria-pressed", "true");
});
