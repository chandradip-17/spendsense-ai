import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProvider } from "@/lib/ai/server/provider";
import { createDemoWorkspace } from "@/lib/demo/seed";

/** Route handlers with a stand-in model. No request leaves this machine. */
const provider = vi.hoisted(() => ({ current: null as AiProvider | null }));
vi.mock("@/lib/ai/server/provider", async (original) => ({ ...(await original<object>()), getProvider: () => provider.current }));

const { POST: chat } = await import("@/app/api/ai/chat/route");
const { POST: categorize } = await import("@/app/api/ai/categorize/route");
const { POST: receipt } = await import("@/app/api/ai/receipt/route");
const { GET: status } = await import("@/app/api/ai/status/route");
const { GET: load, POST: save } = await import("@/app/api/sync/route");
const { allow } = await import("@/lib/server/guard");

const fake: AiProvider = {
  name: "Fake",
  answer: vi.fn(async () => "You are on track."),
  categorize: vi.fn(async () => "Shopping" as const),
  readReceipt: vi.fn(async () => ({ merchant: "Shop", date: null, total: 100, tax: null, category: "Shopping" as const, currency: null })),
};
let ip = 0;
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api", { method: "POST", body, headers: { host: "localhost", "x-forwarded-for": `10.0.0.${ip}`, ...headers } });
const today = "2026-06-18";
const question = { question: "How am I doing this month?", history: [], today, workspace: createDemoWorkspace(today) };

beforeEach(() => {
  ip++;
  provider.current = fake;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.clearAllMocks());

describe("without a model", () => {
  it("says so instead of pretending", async () => {
    provider.current = null;
    expect(await status().json()).toEqual({ llm: false, provider: null });
    expect((await chat(post(JSON.stringify(question)))).status).toBe(503);
  });
});

describe("chat", () => {
  it("returns a reply that uses no unknown figures", async () => {
    const res = await chat(post(JSON.stringify(question)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "You are on track." });
  });

  it("discards a reply with an invented amount", async () => {
    vi.mocked(fake.answer).mockResolvedValueOnce("You will save $987,654.32 this month.");
    expect((await chat(post(JSON.stringify(question)))).status).toBe(422);
  });

  it("rejects malformed workspaces before calling the model", async () => {
    const res = await chat(post(JSON.stringify({ ...question, workspace: { ...question.workspace, transactions: [{ amount: -1 }] } })));
    expect(res.status).toBe(400);
    expect(fake.answer).not.toHaveBeenCalled();
  });

  it("does not send notes to the model", async () => {
    const workspace = structuredClone(question.workspace);
    workspace.transactions.forEach((t) => (t.description = "PRIVATE-NOTE"));
    await chat(post(JSON.stringify({ ...question, workspace })));
    expect(JSON.stringify(vi.mocked(fake.answer).mock.calls[0][0])).not.toContain("PRIVATE-NOTE");
  });

  it("hides provider errors and keeps user data out of the log", async () => {
    vi.mocked(fake.answer).mockRejectedValueOnce(new Error("secret detail"));
    const res = await chat(post(JSON.stringify(question)));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret detail");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/secret detail|How am I doing/);
  });
});

describe("categorize", () => {
  it("refuses anything beyond the merchant name", async () => {
    expect((await categorize(post(JSON.stringify({ merchant: "Shop", description: "PRIVATE-NOTE" })))).status).toBe(400);
    expect(fake.categorize).not.toHaveBeenCalled();
  });
});

describe("limits", () => {
  it("blocks requests from other sites", async () => {
    expect((await categorize(post("{}", { origin: "https://evil.example" }))).status).toBe(403);
  });

  it("blocks oversized bodies", async () => {
    expect((await categorize(post(JSON.stringify({ merchant: "y".repeat(5000) })))).status).toBe(413);
  });

  it("limits requests from one address", async () => {
    const send = () => categorize(post(JSON.stringify({ merchant: "Shop" })));
    for (let i = 0; i < 30; i++) expect((await send()).status).toBe(200);
    const res = await send();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
  });

  it("frees the limit once the window has passed", () => {
    expect([allow("k", 1, 1000, 0), allow("k", 1, 1000, 500), allow("k", 1, 1000, 1001)]).toEqual([true, false, true]);
  });
});

describe("receipt upload", () => {
  const form = (bytes: number[], type = "image/png") => {
    const data = new FormData();
    data.set("image", new File([new Uint8Array(bytes)], "r.png", { type }));
    data.set("currency", "USD");
    return data;
  };

  it("accepts a real image signature", async () => {
    expect((await receipt(post(form([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])))).status).toBe(200);
  });

  it("rejects a file that only claims to be an image", async () => {
    const res = await receipt(post(form([0x3c, 0x73, 0x76, 0x67])));
    expect(res.status).toBe(415);
    expect(fake.readReceipt).not.toHaveBeenCalled();
  });
});

describe("sync without an account service", () => {
  it("is unavailable", async () => {
    expect((await load()).status).toBe(503);
    expect((await save(post("{}"))).status).toBe(503);
  });
});
