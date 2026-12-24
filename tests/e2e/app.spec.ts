import { expect, test, type Page } from "@playwright/test";

/** Any uncaught error or console error fails the test it happened in. */
test.beforeEach(({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  (page as Page & { problems?: string[] }).problems = problems;
});
test.afterEach(({ page }) => {
  expect((page as Page & { problems?: string[] }).problems).toEqual([]);
});

const main = (page: Page) => page.getByRole("main");
const kpi = async (page: Page, label: string) => {
  const heading = main(page).getByRole("heading", { name: label, exact: true });
  await expect(heading).toBeVisible();
  const text = await heading.locator("xpath=ancestor::*[contains(., '$')][1]").innerText();
  return Number(text.match(/\$([\d,]+(?:\.\d+)?)/)![1].replace(/,/g, ""));
};

async function addExpense(page: Page, amount: string, merchant: string) {
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount", { exact: true }).fill(amount);
  await dialog.getByLabel("Merchant").fill(merchant);
  await dialog.locator("button[type=submit]").last().click();
  await expect(dialog).toBeHidden();
}

test("opens the demo from the landing page without signing up", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your money has patterns. Discover them.");
  await page.getByRole("link", { name: "Launch Interactive Demo" }).first().click();
  await expect(page).toHaveURL(/dashboard/);
  await expect(main(page).getByText("Early warnings")).toBeVisible();
  await expect(page.getByText("Synthetic data for exploring.")).toBeVisible();
});

test("adds, edits, deletes and restores an expense, and the totals follow", async ({ page }) => {
  await page.goto("/dashboard");
  const before = await kpi(page, "Expenses");
  await addExpense(page, "43.21", "Zebra Test Cafe");
  await expect.poll(() => kpi(page, "Expenses")).toBeGreaterThan(before + 42);

  await page.goto("/transactions?search=Zebra");
  await page.getByRole("button", { name: "Edit Zebra Test Cafe", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount", { exact: true }).fill("50");
  await dialog.locator("button[type=submit]").last().click();
  await expect(main(page).getByRole("button", { name: /Delete Zebra Test Cafe, \$50\.00/ })).toBeVisible();

  await main(page).getByRole("button", { name: /Delete Zebra Test Cafe/ }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Delete" }).click();
  await expect(main(page).getByRole("button", { name: /Delete Zebra/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(main(page).getByRole("button", { name: /Delete Zebra/ })).toBeVisible();

  await page.reload();
  await expect(main(page).getByRole("button", { name: /Delete Zebra/ })).toBeVisible();
});

test("explains invalid input instead of saving it", async ({ page }) => {
  await page.goto("/transactions");
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("button[type=submit]").last().click();
  await expect(dialog.getByText("Enter an amount greater than zero.")).toBeVisible();
  await expect(dialog.getByText("Enter a merchant.")).toBeVisible();
});

test("creates a budget", async ({ page }) => {
  await page.goto("/budgets");
  await main(page).getByRole("button", { name: "Create budget" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Applies to").selectOption({ label: "Shopping" });
  await dialog.getByLabel(/Monthly limit/).fill("300");
  await dialog.locator("button[type=submit]").click();
  await expect(main(page).getByRole("button", { name: "Edit Shopping budget" })).toBeVisible();
});

test("scans the sample receipt with on-device text recognition", async ({ page, baseURL }) => {
  test.slow();
  const outside: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(baseURL!)) outside.push(r.url());
  });
  await page.goto("/scanner");
  await page.getByRole("button", { name: "Try sample receipt" }).click();
  await expect(page.getByRole("heading", { name: "Check before saving" })).toBeVisible({ timeout: 60_000 });
  await expect(main(page).getByLabel("Amount", { exact: true })).not.toHaveValue("");
  await expect(main(page).getByLabel("Merchant")).not.toHaveValue("");
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("heading", { name: /is in your records/ })).toBeVisible();
  expect(outside).toEqual([]);
});

test("runs a simulation, saves it and turns it into budgets", async ({ page }) => {
  await page.goto("/simulator");
  const presets = page.getByRole("group", { name: "Presets" }).getByRole("button");
  await presets.nth(1).click();
  await expect(presets.nth(1)).toHaveAttribute("aria-pressed", "true");
  await main(page).getByRole("button", { name: "Save scenario" }).first().click();
  await page.getByRole("dialog").getByLabel("Name").fill("Test plan");
  await page.getByRole("dialog").getByRole("button", { name: "Save scenario" }).click();
  await expect(main(page).getByText("Test plan", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create budget from scenario" }).click();
  await expect(page.getByRole("dialog").getByRole("switch").first()).toBeVisible();
});

test("answers a question from calculated facts and labels the source", async ({ page }) => {
  await page.goto("/insights");
  if (!(await page.getByRole("complementary", { name: "Sense AI assistant" }).or(page.getByRole("dialog", { name: "Sense AI assistant" })).isVisible()))
    await page.getByRole("button", { name: /Sense AI/ }).first().click();
  await page.getByLabel("Ask a question").fill("Which category is most likely to exceed its budget?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator('[data-demo="assistant"]')).toContainText("Food and Dining");
  await expect(page.locator('[data-demo="assistant"]')).toContainText(/built-in/i);
});

test("resets the demo and leaves personal data alone", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "My data" }).click();
  await addExpense(page, "12", "Private Shop");
  await page.getByRole("button", { name: "Demo data" }).click();
  await addExpense(page, "9999", "Zebra Yacht");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset demo data" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Reset demo data" }).click();
  await page.goto("/transactions?search=Zebra");
  await expect(main(page).getByRole("button", { name: /Delete Zebra/ })).toHaveCount(0);
  await page.getByRole("button", { name: "My data" }).click();
  await page.goto("/transactions");
  await expect(main(page).getByRole("button", { name: /Delete Private Shop/ })).toBeVisible();
});

test("walks through the whole judge demo", async ({ page }) => {
  test.slow();
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Start Judge Demo" }).first().click();
  const bar = page.getByRole("region", { name: "Judge demo" });
  for (let step = 1; step <= 6; step++) {
    await expect(bar).toContainText(`Step ${step} of 6`);
    await expect(page.locator("[data-demo-active]")).toBeVisible();
    if (step === 3) {
      await bar.getByRole("button", { name: "Scan sample receipt" }).click();
      await page.getByRole("button", { name: "Confirm and save" }).click({ timeout: 60_000 });
      await expect(page.getByRole("heading", { name: /is in your records/ })).toBeVisible();
    }
    if (step === 5) {
      await bar.getByRole("button", { name: "Cut dining by 25%" }).click();
      await bar.getByRole("button", { name: "Save this scenario" }).click();
      await expect(page.getByRole("status").or(page.locator("[data-sonner-toast]")).first()).toBeVisible();
    }
    if (step === 6) {
      await bar.getByRole("button", { name: "Ask about the riskiest budget" }).click();
      await expect(page.locator('[data-demo="assistant"]')).toContainText("Food and Dining");
      await bar.getByRole("button", { name: "Finish" }).click();
    } else await bar.getByRole("button", { name: "Next" }).click();
  }
  await expect(bar).toHaveCount(0);
});

test("reports, currency conversion and exports work", async ({ page }) => {
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();
  await page.getByRole("button", { name: "Last month" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^spendsense-report-.*\.csv$/);

  await page.goto("/settings");
  await page.getByLabel("Change to").selectOption("INR");
  await page.getByLabel("Rate (1 USD in INR)").fill("84");
  await page.getByRole("button", { name: "Convert everything" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Convert" }).click();
  await page.goto("/dashboard");
  await expect(main(page)).toContainText("₹");
  // Totals are in rupees only. Each purchase still shows the dollars it was paid in.
  await expect(main(page).locator("section, div").filter({ has: page.getByRole("heading", { name: "Expenses", exact: true }) }).last()).not.toContainText("$");
  await page.goto("/budgets");
  await expect(main(page)).toContainText("₹");
  await expect(main(page)).not.toContainText("$");
});

test("keeps working offline once loaded, even after a reload", async ({ page, context }) => {
  await page.goto("/transactions");
  await expect(page.locator("html[data-offline=ready]")).toBeAttached({ timeout: 25_000 });
  await context.setOffline(true);
  await addExpense(page, "7.77", "Offline Kiosk");
  await expect(main(page).getByRole("button", { name: /Delete Offline Kiosk/ })).toBeVisible();
  await page.reload();
  await expect(main(page).getByRole("button", { name: /Delete Offline Kiosk/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Financial Simulator" }).click();
  await expect(page.getByRole("heading", { name: "A typical month" })).toBeVisible();
  await context.setOffline(false);
  // Failed background requests are expected here. Script errors are not.
  const list = (page as Page & { problems?: string[] }).problems!;
  list.splice(0, list.length, ...list.filter((p) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(p)));
});

test("sends security headers and rejects unknown pages", async ({ request, page }) => {
  const res = await request.get("/dashboard");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(await (await request.get("/api/ai/status")).json()).toEqual({ llm: false, provider: null });
  expect((await request.get("/no-such-page")).status()).toBe(404);
  await page.goto("/login");
  // E2E_ACCOUNTS=1 is for a site that has accounts, such as the deployed one.
  await expect(page.getByRole("heading", { name: process.env.E2E_ACCOUNTS ? "Sign in" : "Accounts are not set up here" })).toBeVisible();
});
