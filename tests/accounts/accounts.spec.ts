import { expect, test, type Browser, type Page } from "@playwright/test";

/** Accounts and syncing, against the stand-in in tests/neon/server.mjs. */
const PASSWORD = "a long test phrase";
const main = (page: Page) => page.getByRole("main");
const problems = new WeakMap<Page, string[]>();

/** A separate device: its own storage and cookies, and its own address for the rate limits. */
async function device(browser: Browser): Promise<Page> {
  const n = () => Math.floor(Math.random() * 250) + 1;
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.${n()}.${n()}.${n()}` } });
  const page = await context.newPage();
  const list: string[] = [];
  problems.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
  // The browser logs every 4xx answer. The tests check those by what the page shows.
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && list.push(m.text()));
  return page;
}

const newEmail = () => `user-${crypto.randomUUID().slice(0, 8)}@example.test`;
const code = async (page: Page, email: string) => (await (await page.request.get(`http://localhost:3311/codes?email=${email}`)).json()) as string;

async function signUp(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill(await code(page, email));
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await main(page).locator("button[type=submit]").click();
}

async function synced(page: Page) {
  await page.goto("/settings");
  await expect(page.getByText("Up to date")).toBeVisible();
}

async function addExpense(page: Page, amount: string, merchant: string) {
  await page.goto("/transactions");
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount", { exact: true }).fill(amount);
  await dialog.getByLabel("Merchant").fill(merchant);
  await dialog.locator("button[type=submit]").last().click();
  await expect(dialog).toBeHidden();
}

const remove = (page: Page, merchant: string) => main(page).getByRole("button", { name: new RegExp(`Delete ${merchant}`) });

test.describe.configure({ mode: "parallel" });

test("keeps two devices in step, starting with what was entered before signing up", async ({ browser }) => {
  const [phone, laptop] = [await device(browser), await device(browser)];
  const email = newEmail();
  await phone.goto("/dashboard");
  await phone.getByRole("button", { name: "My data" }).click();
  await addExpense(phone, "12.50", "Before Bakery");
  await signUp(phone, email);
  await synced(phone);

  await signIn(laptop, email);
  await expect(laptop).toHaveURL(/dashboard/);
  await synced(laptop);
  await laptop.goto("/transactions");
  await expect(remove(laptop, "Before Bakery")).toBeVisible();
  await addExpense(laptop, "7", "Laptop Lunch");
  await remove(laptop, "Before Bakery").click();
  await laptop.getByRole("dialog").or(laptop.getByRole("alertdialog")).getByRole("button", { name: "Delete" }).click();
  await synced(laptop);

  await synced(phone);
  await phone.goto("/transactions");
  await expect(remove(phone, "Laptop Lunch")).toBeVisible();
  await expect(remove(phone, "Before Bakery")).toHaveCount(0);
  for (const page of [phone, laptop]) expect(problems.get(page)).toEqual([]);
});

test("signs in and out from the top bar, on a phone too", async ({ browser }) => {
  const page = await device(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  const bar = page.getByRole("banner");
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.goto("/dashboard");
  await expect(bar.getByRole("button", { name: "Add expense" })).toBeVisible();
  expect(await fits()).toBe(true);
  await bar.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  const email = newEmail();
  await signUp(page, email);
  await bar.getByRole("button", { name: "Account" }).click();
  await expect(page.getByText(email)).toBeVisible();
  expect(await fits()).toBe(true);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Signed out", { exact: true })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeVisible();
  expect((await page.request.get("/api/sync")).status()).toBe(401);
  expect(problems.get(page)).toEqual([]);
});

test("asks for the emailed code until the address is confirmed", async ({ browser }) => {
  const page = await device(browser);
  const email = newEmail();
  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Email").fill("not an address");
  await page.getByLabel("Password").fill("short");
  await main(page).locator("button[type=submit]").click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  await page.getByRole("button", { name: "Back to sign in" }).click();
  await main(page).locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const right = await code(page, email);
  await page.getByLabel("Code").fill(right === "123456" ? "654321" : "123456");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("That code is not right.")).toBeVisible();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("A new code is on its way.")).toBeVisible();
  await page.getByLabel("Code").fill(await code(page, email));
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/dashboard/);
  expect(problems.get(page)).toEqual([]);
});

test("replaces a forgotten password and signs out other devices", async ({ browser }) => {
  const [page, other] = [await device(browser), await device(browser)];
  const email = newEmail();
  await signUp(other, email);
  await synced(other);

  await signIn(page, email, "the wrong password");
  await expect(page.getByText("The email or password is not right.")).toBeVisible();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel("Code").fill(await code(page, email));
  await page.getByLabel("New password").fill("another long phrase");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Your password was changed.")).toBeVisible();

  await signIn(page, email);
  await expect(page.getByText("The email or password is not right.")).toBeVisible();
  await signIn(page, email, "another long phrase");
  await expect(page).toHaveURL(/dashboard/);
  expect((await other.request.get("/api/sync")).status()).toBe(401);
});

test("stores a scanned receipt for its owner only, and removes it with the purchase", async ({ browser }) => {
  test.slow();
  const [alice, bob] = [await device(browser), await device(browser)];
  await Promise.all([signUp(alice, newEmail()), signUp(bob, newEmail())]);
  await Promise.all([synced(alice), synced(bob)]);
  await alice.goto("/scanner");
  await alice.getByRole("button", { name: "Try sample receipt" }).click();
  await expect(alice.getByRole("heading", { name: "Check before saving" })).toBeVisible({ timeout: 60_000 });
  await alice.getByRole("button", { name: "Confirm and save" }).click();
  await expect(alice.getByRole("heading", { name: /is in your records/ })).toBeVisible();
  await synced(alice);

  await alice.goto("/scanner");
  const link = alice.getByRole("link", { name: "Open full image" });
  const path = (await link.getAttribute("href"))!;
  const [image] = await Promise.all([alice.context().waitForEvent("page"), link.click()]);
  await expect.poll(() => image.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300);
  const mine = await alice.request.get(path);
  expect(mine.headers()["content-type"]).toBe("image/jpeg");
  expect(mine.headers()["cache-control"]).toContain("no-store");

  // Another account and a visitor get nothing, whichever way they ask.
  expect((await bob.request.get(path)).status()).toBe(404);
  const visitor = await device(browser);
  expect((await visitor.request.get(path)).status()).toBe(401);
  expect((await visitor.request.get("/api/sync")).status()).toBe(401);
  const theirs = await (await bob.request.get("/api/sync")).json();
  expect(theirs.workspace.transactions).toEqual([]);
  expect(theirs.workspace.receipts).toEqual([]);

  const saved = (await (await alice.request.get("/api/sync")).json()).workspace;
  expect(saved.receipts).toHaveLength(1);
  // Bob names Alice's rows in his own request. Hers must not change.
  const steal = {
    settings: null, merchantRules: null, seenAlerts: null,
    upserts: { transactions: [], budgets: [], subscriptions: [], goals: [], scenarios: [], receipts: [] },
    deletes: { transactions: [saved.transactions[0].id], budgets: [], subscriptions: [], goals: [], scenarios: [], receipts: [saved.receipts[0].id] },
  };
  expect((await bob.request.post("/api/sync", { data: steal })).status()).toBe(200);
  expect((await (await alice.request.get("/api/sync")).json()).workspace).toEqual(saved);

  await alice.goto("/transactions");
  await main(alice).getByRole("button", { name: /^Delete / }).first().click();
  await alice.getByRole("dialog").or(alice.getByRole("alertdialog")).getByRole("button", { name: "Delete" }).click();
  await expect(alice.getByRole("button", { name: "Undo" })).toBeVisible();
  // The receipt goes the next time the app opens, once Undo is no longer offered.
  await alice.goto("/settings");
  await expect.poll(async () => (await alice.request.get(path)).status()).toBe(404);
});

test("deletes everything from the device and the account", async ({ browser }) => {
  const page = await device(browser);
  await signUp(page, newEmail());
  await addExpense(page, "20", "Gone Grocer");
  await synced(page);
  const id = crypto.randomUUID();
  expect((await page.request.put(`/api/receipts/${id}`, { data: Buffer.from([0xff, 0xd8, 0xff, 1]) })).status()).toBe(200);
  const stored = async () => (await (await page.request.get("/api/sync")).json()).workspace.transactions.length;
  expect(await stored()).toBe(1);
  await page.getByRole("button", { name: "Delete all my data" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Delete everything" }).click();
  await expect.poll(stored).toBe(0);
  expect((await page.request.get(`/api/receipts/${id}`)).status()).toBe(404);
  await page.goto("/transactions");
  await expect(remove(page, "Gone Grocer")).toHaveCount(0);
  expect(problems.get(page)).toEqual([]);
});

test("refuses unsafe requests", async ({ browser }) => {
  const page = await device(browser);
  await signUp(page, newEmail());
  const id = crypto.randomUUID();
  const put = (data: Buffer, headers = {}) => page.request.put(`/api/receipts/${id}`, { data, headers });
  const jpeg = (size: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(size)]);
  expect((await put(Buffer.from("<svg onload='alert(1)'/>"))).status()).toBe(415);
  expect((await put(jpeg(1_000_000))).status()).toBe(413);
  expect((await put(jpeg(10), { "sec-fetch-site": "cross-site", origin: "https://evil.example" })).status()).toBe(403);
  expect((await page.request.put("/api/receipts/not-an-id", { data: jpeg(10) })).status()).toBe(404);
  expect((await put(jpeg(10))).status()).toBe(200);
  expect((await put(jpeg(10))).status()).toBe(502);

  expect((await page.request.post("/api/sync", { data: { nonsense: true } })).status()).toBe(400);
  expect((await page.request.delete("/api/sync", { headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" } })).status()).toBe(403);
  // Better Auth offers more than this app uses. The rest stays closed.
  for (const path of ["delete-user", "update-user", "change-email", "sign-in/social", "admin/list-users", "sign-up/email/../../token"])
    expect((await page.request.post(`/api/auth/${path}`, { data: {} })).status(), path).toBe(404);
  expect((await page.request.get("/api/auth/token")).status()).toBe(404);

  const attempts = [];
  for (let i = 0; i < 12; i++) attempts.push((await page.request.post("/api/auth/sign-in/email", { data: { email: "x@example.test", password: "guess" } })).status());
  expect(attempts.at(0)).toBe(401);
  expect(attempts.at(-1)).toBe(429);
});

test("signing out sends what is unsaved, then clears this device", async ({ browser }) => {
  const page = await device(browser);
  const email = newEmail();
  await signUp(page, email);
  await synced(page);
  const cookies = await page.context().cookies();
  await addExpense(page, "9.99", "Last Minute");
  await page.goto("/settings");

  // Without a connection nothing may be lost, so signing out waits.
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You are still signed in.")).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText("Up to date")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Signed out", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Last Minute");
  // The old cookies are worthless too, not just gone from this browser.
  await page.context().addCookies(cookies);
  expect((await page.request.get("/api/sync")).status()).toBe(401);
  await page.context().clearCookies();

  await signIn(page, email);
  await expect(page).toHaveURL(/dashboard/);
  await synced(page);
  await page.goto("/transactions");
  await expect(remove(page, "Last Minute")).toBeVisible();
});
