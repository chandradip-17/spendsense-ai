"use client";

import { create } from "zustand";
import { z } from "zod";
import { createEmptyWorkspace } from "@/lib/demo/seed";
import { workspaceSchema } from "@/lib/schemas";
import { useStore } from "@/lib/store/store";
import { getBrowserClient } from "@/lib/supabase/browser";
import { cloudConfigured, RECEIPT_BUCKET } from "@/lib/supabase/config";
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
    const files = base.workspace.receipts.filter((r) => r.storagePath && changes.deletes.receipts.includes(r.id)).map((r) => r.storagePath!);
    if (files.length) await (await getBrowserClient())?.storage.from(RECEIPT_BUCKET).remove(files);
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

/** Runs one sync at a time. Resolves to false if the server could not be reached. */
export async function syncNow(): Promise<boolean> {
  while (running) await running.catch(() => {});
  const { status } = useCloud.getState();
  if (status === "off" || status === "signed-out") return true;
  useCloud.setState({ status: "syncing", accountCurrency: null });
  running = (async () => {
    const user = (await (await getBrowserClient())!.auth.getSession()).data.session?.user;
    if (!user) return useCloud.setState({ status: "signed-out", email: null });
    await (base?.userId === user.id ? push() : start(user.id));
    if (useCloud.getState().status === "syncing") useCloud.setState({ status: "synced" });
  })();
  try {
    await running;
    return true;
  } catch {
    useCloud.setState({ status: "error" });
    return false;
  } finally {
    running = null;
  }
}

/** Watches the session and local edits. Returns a cleanup function. */
export function startCloud(): () => void {
  const pending = getBrowserClient();
  if (!pending) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stops: (() => void)[] = [() => clearTimeout(timer)];
  let stopped = false;
  void pending.then((client) => {
    if (stopped) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const email = session?.user.email ?? null;
      if (!session) return useCloud.setState({ status: "signed-out", email: null });
      if (useCloud.getState().email === email) return;
      useCloud.setState({ status: "syncing", email });
      // Supabase holds a lock during this callback, so sync after it returns.
      setTimeout(() => void syncNow(), 0);
    });
    stops.push(() => data.subscription.unsubscribe());
  });
  stops.push(
    useStore.subscribe((s, before) => {
      if (s.workspaces.personal === before.workspaces.personal || !useCloud.getState().email) return;
      clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), 1200);
    }),
  );
  const retry = () => useCloud.getState().status === "error" && void syncNow();
  window.addEventListener("online", retry);
  stops.push(() => window.removeEventListener("online", retry));
  return () => {
    stopped = true;
    stops.forEach((s) => s());
  };
}

/** Sends anything unsaved, then removes the account's data from this device. */
export async function signOut(): Promise<boolean> {
  if (useCloud.getState().status !== "currency") {
    if (!(await syncNow())) return false;
    useStore.getState().clearPersonal();
  }
  setBase(null);
  useCloud.setState({ status: "signed-out", email: null });
  await (await getBrowserClient())?.auth.signOut();
  return true;
}

/** Deletes the account's rows and receipt images, then the copy on this device. */
export async function deleteCloudData() {
  while (running) await running.catch(() => {});
  const client = await getBrowserClient();
  const userId = useStore.getState().cloudUser;
  if (!client || !userId) return;
  const bucket = client.storage.from(RECEIPT_BUCKET);
  for (;;) {
    const { data, error } = await bucket.list(userId, { limit: 100 });
    if (error) throw error;
    if (!data.length) break;
    const removed = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
    if (removed.error) throw removed.error;
  }
  await request({ method: "DELETE" });
  const empty = createEmptyWorkspace(local().settings.baseCurrency);
  setBase({ userId, workspace: empty });
  useStore.getState().replacePersonal(empty, userId);
}

/** Stores the original image privately. Resolves to null when signed out or offline. */
export async function uploadReceipt(receiptId: string, image: Blob): Promise<string | null> {
  const { active, cloudUser } = useStore.getState();
  if (active !== "personal" || !cloudUser) return null;
  try {
    const client = await getBrowserClient();
    const path = `${cloudUser}/${receiptId}`;
    const result = await client?.storage.from(RECEIPT_BUCKET).upload(path, image, { contentType: image.type || "image/jpeg" });
    return result && !result.error ? path : null;
  } catch {
    return null;
  }
}

/** A link to a private image that stops working after a minute. */
export async function receiptUrl(path: string): Promise<string | null> {
  const client = await getBrowserClient();
  return (await client?.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 60))?.data?.signedUrl ?? null;
}

