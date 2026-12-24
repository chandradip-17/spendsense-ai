"use client";

import { create } from "zustand";
import type { Transaction, TransactionType } from "@/lib/types";

export type DemoCommand = "scan-sample" | "simulate-dining" | "save-scenario" | "ask-assistant";

interface UiState {
  /** Transaction editor: closed, adding, or editing. */
  editor: { mode: "add"; type: TransactionType } | { mode: "edit"; tx: Transaction } | null;
  openAdd: (type?: TransactionType) => void;
  openEdit: (tx: Transaction) => void;
  closeEditor: () => void;

  assistantOpen: boolean;
  /** Question to send as soon as the assistant is open. */
  pendingQuestion: { text: string; nonce: number } | null;
  setAssistantOpen: (open: boolean) => void;
  ask: (text: string) => void;
  clearPending: () => void;

  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  judgeStep: number | null;
  setJudgeStep: (step: number | null) => void;
  /** Presentation-mode instruction for the current page to carry out. */
  command: { id: DemoCommand; nonce: number } | null;
  run: (id: DemoCommand) => void;
  clearCommand: () => void;
}

export const useUi = create<UiState>()((set) => ({
  editor: null,
  openAdd: (type = "expense") => set({ editor: { mode: "add", type } }),
  openEdit: (tx) => set({ editor: { mode: "edit", tx } }),
  closeEditor: () => set({ editor: null }),

  assistantOpen: false,
  pendingQuestion: null,
  setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
  ask: (text) => set({ assistantOpen: true, pendingQuestion: { text, nonce: Date.now() } }),
  clearPending: () => set({ pendingQuestion: null }),

  mobileNavOpen: false,
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),

  judgeStep: null,
  setJudgeStep: (judgeStep) => set({ judgeStep }),
  command: null,
  run: (id) => set({ command: { id, nonce: Date.now() } }),
  clearCommand: () => set({ command: null }),
}));
