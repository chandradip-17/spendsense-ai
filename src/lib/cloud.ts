"use client";

import { create } from "zustand";
import { z } from "zod";
import { createEmptyWorkspace } from "@/lib/demo/seed";
import { cloudConfigured } from "@/lib/neon/config";
import { shrinkReceipt } from "@/lib/receipts/image";
import { workspaceSchema } from "@/lib/schemas";
import { useStore } from "@/lib/store/store";
import { diffWorkspace, hasChanges, mergeIntoAccount, type Changes } from "@/lib/sync";
import type { Workspace } from "@/lib/types";

/**
 * Local-first sync. The browser copy is always what the app reads. `base` is
 * the last state the server confirmed; anything that differs from it is a local
 * change still to be sent, even after a reload or time offline.
 */
interface CloudState {
  status: "off" | "signed-out" | "syncing" | "synced" | "error" | "currency";
  email: string | null;
  /** The account's currency, when it differs from this device's data. */
  accountCurrency: string | null;
}
export const useCloud = create<CloudState>()(() => ({ status: cloudConfigured ? "signed-out" : "off", email: null, accountCurrency: null }));

const BASE_KEY = "spendsense-sync-base";
const baseSchema = z.object({ userId: z.string(), workspace: workspaceSchema });
const loadSchema = z.object({ userId: z.string(), isNew: z.boolean(), workspace: workspaceSchema });
const sessionSchema = z.object({ user: z.object({ id: z.string(), email: z.string() }).nullish() }).nullable();
const local = () => useStore.getState().workspaces.personal;

let base: { userId: string; workspace: Workspace } | null = null;
let running: Promise<void> | null = null;

function setBase(next: typeof base) {
  base = next;
  try {
    if (next) localStorage.setItem(BASE_KEY, JSON.stringify(next));
    else localStorage.removeItem(BASE_KEY);
  } catch {
    // Without a saved base the next load compares against the account instead.
  }
}

function readBase() {
  try {
    return baseSchema.parse(JSON.parse(localStorage.getItem(BASE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** Large imports are split so each request stays well under the size limit. */
export function batches(changes: Changes, size = 2500): Changes[] {
  const { transactions } = changes.upserts;
  if (transactions.length <= size) return [changes];
  const out: Changes[] = [{ ...changes, upserts: { ...changes.upserts, transactions: transactions.slice(0, size) } }];
  for (let i = size; i < transactions.length; i += size)
    out.push({
      settings: null,
      merchantRules: null,
      seenAlerts: null,
      upserts: { receipts: [], budgets: [], subscriptions: [], goals: [], scenarios: [], transactions: transactions.slice(i, i + size) },
      deletes: { receipts: [], transactions: [], budgets: [], subscriptions: [], goals: [], scenarios: [] },
    });
  return out;
}

/** The signed-in user, or null. Throws when the account service cannot be reached. */
async function session() {
  const res = await fetch("/api/auth/get-session", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Session check returned ${res.status}`);
  return sessionSchema.parse(await res.json())?.user ?? null;
}

/** Sends one sign-in request. `code` is null on success. */
export async function accountRequest(path: string, body: Record<string, string> = {}): Promise<{ code: string | null }> {
  const res = await fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (res.ok) return { code: null };
  const answer = (await res.json().catch(() => null)) as { code?: string } | null;
  return { code: res.status === 429 ? "TOO_MANY_REQUESTS" : (answer?.code ?? `HTTP_${res.status}`) };
}

async function request(init?: RequestInit): Promise<unknown> {
  const res = await fetch("/api/sync", { ...init, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Sync returned ${res.status}`);
  return res.json();
}

async function push() {
  while (base) {
    const next = local();
    const changes = diffWorkspace(base.workspace, next);
    if (!hasChanges(changes)) return;
    for (const batch of batches(changes))
      await request({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch) });
    setBase({ userId: base.userId, workspace: next });
  }
}

async function start(userId: string) {
  const store = useStore.getState();
  // Data left by a different account on this device is not this user's to upload.
  if (store.cloudUser && store.cloudUser !== userId) store.clearPersonal();
  base = readBase();
  if (base?.userId !== userId) setBase(null);
  if (base) await push();
  const loaded = loadSchema.parse(await request());
  if (base) {
    // Edits made while loading are newer than what was loaded, so send them first.
    if (hasChanges(diffWorkspace(base.workspace, local()))) return push();
  } else {
    const mine = local();
    const { baseCurrency } = loaded.workspace.settings;
    if (!loaded.isNew && mine.transactions.length && mine.settings.baseCurrency !== baseCurrency) {
      useCloud.setState({ status: "currency", accountCurrency: baseCurrency });
      return;
    }
    const merged = mergeIntoAccount(loaded.workspace, loaded.isNew, mine);
    setBase({ userId, workspace: loaded.workspace });
    useStore.getState().replacePersonal(merged, userId);
    return push();
  }
  setBase({ userId, workspace: loaded.workspace });
  useStore.getState().replacePersonal(loaded.workspace, userId);
}

/** Checks who is signed in and syncs, one run at a time. Resolves to false if that could not finish. */
async function run(): Promise<boolean> {
  while (running) await running.catch(() => {});
  running = (async () => {
    const user = await session();
    if (!user) return useCloud.setState({ status: "signed-out", email: null });
    useCloud.setState({ status: "syncing", email: user.email, accountCurrency: null });
    await (base?.userId === user.id ? push() : start(user.id));
    if (useCloud.getState().status === "syncing") useCloud.setState({ status: "synced" });
  })();
  try {
    await running;
    return true;
  } catch {
    // Someone who never signed in here does not need to hear about a failed check.
    if (useCloud.getState().status !== "signed-out" || useStore.getState().cloudUser) useCloud.setState({ status: "error" });
    return false;
  } finally {
    running = null;
  }
}

/** Sends local changes now. Does nothing when signed out. */
export async function syncNow(): Promise<boolean> {
  const { status } = useCloud.getState();
  if (status === "off" || status === "signed-out") return true;
  useCloud.setState({ status: "syncing" });
  return run();
}

/** Keeps the account up to date with local edits. Returns a cleanup function. */
export function startCloud(): () => void {
  if (!cloudConfigured) return () => {};
  void run();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useStore.subscribe((s, before) => {
    if (s.workspaces.personal === before.workspaces.personal || useCloud.getState().status === "signed-out") return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), 1200);
  });
  const retry = () => useCloud.getState().status === "error" && void run();
  window.addEventListener("online", retry);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("online", retry);
  };
}

/** Sends anything unsaved, signs out, then removes the account's data from this device. */
export async function signOut(): Promise<boolean> {
  const paused = useCloud.getState().status === "currency";
  if (!paused && !(await syncNow())) return false;
  const { code } = await accountRequest("sign-out").catch(() => ({ code: "OFFLINE" }));
  if (code) return false;
  setBase(null);
  useCloud.setState({ status: "signed-out", email: null });
  if (!paused) useStore.getState().clearPersonal();
  return true;
}

/** Deletes the account's rows and receipt images, then the copy on this device. */
export async function deleteCloudData() {
  while (running) await running.catch(() => {});
  const userId = useStore.getState().cloudUser;
  if (!userId) return;
  await request({ method: "DELETE" });
  const empty = createEmptyWorkspace(local().settings.baseCurrency);
  setBase({ userId, workspace: empty });
  useStore.getState().replacePersonal(empty, userId);
}

/** Stores a copy of the photo in the account. Resolves to null when signed out or offline. */
export async function uploadReceipt(receiptId: string, image: Blob): Promise<string | null> {
  const { active, cloudUser } = useStore.getState();
  if (active !== "personal" || !cloudUser) return null;
  try {
    const res = await fetch(`/api/receipts/${receiptId}`, { method: "PUT", body: await shrinkReceipt(image), signal: AbortSignal.timeout(30_000) });
    return res.ok ? receiptId : null;
  } catch {
    return null;
  }
}
