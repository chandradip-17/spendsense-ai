import { expect, test } from "@playwright/test";

const PAGES = ["/", "/dashboard", "/transactions", "/insights", "/scanner", "/budgets", "/subscriptions", "/simulator", "/reports", "/settings", "/login"];

for (const path of PAGES)
  test(`${path} fits a phone screen`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

test("navigates with the mobile menu", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Budgets" }).click();
  await expect(page).toHaveURL(/budgets/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
