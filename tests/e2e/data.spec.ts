import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

/** Moving data in and out, and the settings that outlive a visit. */
const main = (page: Page) => page.getByRole("main");
const problems = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  problems.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => m.type() === "error" && list.push(m.text()));
});
test.afterEach(({ page }) => expect(problems.get(page)).toEqual([]));

const today = () => new Date().toLocaleDateString("en-CA");
const csv = (text: string) => ({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(text) });

async function personal(page: Page, path: string) {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "My data" }).click();
  await page.goto(path);
}

test("imports a CSV, reports bad rows and spots duplicates", async ({ page }) => {
  await personal(page, "/transactions");
  const rows = `date,merchant,amount\r\n${today()},Corner Bakery,12.50\r\n${today()},"=HYPERLINK(""x"")",3\r\nnot-a-date,Broken,5\r\n`;
  const load = async () => {
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    await page.getByLabel("CSV file").setInputFiles(csv(rows));
  };
  await load();
  await expect(page.getByRole("dialog")).toContainText("2 ready");
  await expect(page.getByRole("dialog")).toContainText("1 row with problems");
  await page.getByRole("button", { name: "Import 2 transactions" }).click();
  await expect(main(page).getByRole("button", { name: /Delete Corner Bakery/ })).toBeVisible();
  await load();
  await expect(page.getByRole("dialog")).toContainText("2 already recorded");
  await page.getByLabel("CSV file").setInputFiles(csv("hello"));
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
});

test("backs up, deletes and restores personal data", async ({ page }) => {
  await personal(page, "/transactions");
  await page.getByRole("button", { name: "Import CSV" }).first().click();
  await page.getByLabel("CSV file").setInputFiles(csv(`date,merchant,amount\r\n${today()},Corner Bakery,12.50\r\n`));
  await page.getByRole("button", { name: "Import 1 transaction" }).click();
  await page.goto("/settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Full backup/ }).click()]);
  const backup = await readFile(await download.path());

  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByText("Your data has been deleted")).toBeVisible();
  await page.goto("/transactions");
  await expect(main(page).getByRole("button", { name: /Delete Corner Bakery/ })).toHaveCount(0);

  await page.goto("/settings");
  await page.getByLabel("Backup file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
  await expect(page.getByText("That file is not a SpendSense backup.")).toBeVisible();
  await page.getByLabel("Backup file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: backup });
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await page.goto("/transactions");
  await expect(main(page).getByRole("button", { name: /Delete Corner Bakery/ })).toBeVisible();
});

test("adds a recurring payment by hand and marks one as canceled", async ({ page }) => {
  await page.goto("/subscriptions");
  await page.getByRole("button", { name: "Add payment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog).toContainText("Enter a name.");
  await dialog.getByLabel("Name").fill("Pottery Club");
  await dialog.getByLabel(/^Amount/).fill("30");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(main(page).getByRole("heading", { name: "Pottery Club" })).toBeVisible();
  await page.getByRole("button", { name: "Options for Hulu" }).click();
  await page.getByRole("button", { name: "Mark as canceled" }).click();
  await expect(main(page).getByRole("heading", { name: "Hulu" })).toHaveCount(0);
  await main(page).getByText("Inactive", { exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Hulu" })).toBeVisible();
});

test("refuses a file that only pretends to be an image", async ({ page }) => {
  await page.goto("/scanner");
  await page.getByLabel("Receipt image").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(page.getByText("Only JPG, PNG and WebP images can be scanned.")).toBeVisible();
});

test("remembers the theme, and opens a warning from its link", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await main(page).locator('a[href^="/insights#"]').first().click();
  const toggle = main(page).locator("button[aria-expanded=true]").first();
  await expect(toggle).toBeVisible();
  const id = await toggle.getAttribute("aria-controls");
  await expect(page.locator(`[id="${id}"]`)).toContainText("How this was calculated");
});

test("searches from the top bar", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("searchbox").or(page.getByLabel("Search transactions")).first().fill("Starbucks");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/transactions/);
  await expect(main(page).getByRole("button", { name: /Delete Starbucks/ }).first()).toBeVisible();
  await expect(main(page).getByRole("button", { name: /Delete Whole Foods/ })).toHaveCount(0);
});
