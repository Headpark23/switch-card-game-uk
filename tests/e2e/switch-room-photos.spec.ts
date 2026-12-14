import { expect, test } from "@playwright/test";

test("new and returning players see ten photos with their selection on Home", async ({ page }) => {
  await page.goto("/");
  const choices = page.getByRole("group", { name: "Tonight's room vibe" });
  await expect(choices.getByRole("button")).toHaveCount(10);
  await expect(choices.getByRole("button", { name: "Boxing Day" })).toHaveAttribute("aria-pressed", "true");
  for (const [old, photo] of Object.entries({
    classic: "07-last-orders", family: "09-summer-holiday", vice: "04-check-in-at-sunset",
    festive: "01-boxing-day", party: "06-saturday-skate", "10-side-b": "10-side-b",
  })) {
    await page.evaluate(value => localStorage.setItem("switchRoomVibe", value), old);
    await page.reload();
    await expect(page.locator(".home-hub")).toHaveCSS("background-image", new RegExp(photo));
  }
});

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
  await expect(picker.getByRole("button")).toHaveCount(10);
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
