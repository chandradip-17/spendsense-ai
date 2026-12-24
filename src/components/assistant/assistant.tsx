"use client";

import { ArrowUp, MessageCircle, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { EvidenceList } from "@/components/shared/bits";
import { LogoMark } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { answerQuestion, SUGGESTED_QUESTIONS, type Answer } from "@/lib/ai/assistant";
import { askServer, useAiStatus } from "@/lib/ai/client";
import { todayISO } from "@/lib/finance/dates";
import { CURRENCY_SYMBOLS } from "@/lib/finance/money";
import { getAnalysis, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import { cn, newId } from "@/lib/utils";

type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; answer: Answer; source: "built-in" | "model" };

interface Chat {
  /** The workspace this conversation is about. Switching data starts a new one. */
  kind: string;
  messages: Message[];
  busy: boolean;
}
const EMPTY: Chat = { kind: "", messages: [], busy: false };
const useChat = create<Chat>()(() => EMPTY);

const textOf = (m: Message) => (m.role === "user" ? m.text : m.answer.text);

async function send(text: string, useModel: boolean) {
  const question = text.trim().slice(0, 500);
  if (!question || useChat.getState().busy) return;
  const { workspaces, active } = useStore.getState();
  const ws = workspaces[active];
  const history = useChat.getState().messages.map((m) => ({ role: m.role, text: textOf(m) }));
  useChat.setState((s) => ({ kind: active, busy: true, messages: [...s.messages, { id: newId(), role: "user", text: question }] }));
  const today = todayISO();
  const answer = answerQuestion(question, ws, getAnalysis(ws, today));
  const [written] = await Promise.all([
    useModel && ws.transactions.length > 0 ? askServer(question, history, ws, today) : null,
    new Promise((r) => setTimeout(r, 350)),
  ]);
  // Cleared, or switched to other data, while waiting.
  if (!useChat.getState().busy || useStore.getState().active !== active) return useChat.setState({ busy: false });
  useChat.setState((s) => ({
    busy: false,
    messages: [...s.messages, { id: newId(), role: "assistant", answer: written ? { ...answer, text: written } : answer, source: written ? "model" : "built-in" }],
  }));
}

function Reply({ message, provider }: { message: Extract<Message, { role: "assistant" }>; provider: string | null }) {
  const { answer, source } = message;
  return (
    <div className="max-w-[92%] space-y-3">
      <p className="text-sm leading-6 whitespace-pre-line">{answer.text}</p>
      {answer.facts.length > 0 && <EvidenceList items={answer.facts} />}
      {answer.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {answer.links.map((l) => (
            <Button key={l.href} asChild size="sm" variant="secondary">
              <Link href={l.href} onClick={() => window.innerWidth < 640 && useUi.getState().setAssistantOpen(false)}>
                {l.label}
              </Link>
            </Button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted">
        {source === "model" ? `Written by ${provider ?? "an AI model"} from figures calculated by SpendSense` : "Built-in answer engine, no AI model used"}
      </p>
    </div>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const ws = useWorkspace();
  const { messages: all, busy, kind } = useChat();
  const status = useAiStatus();
  const judging = useUi((s) => s.judgeStep !== null);
  const [text, setText] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const messages = kind === "" || kind === ws.kind ? all : [];
  const suggestions = SUGGESTED_QUESTIONS.map((q) => q.replace("$", CURRENCY_SYMBOLS[ws.settings.baseCurrency]));
  const asked = new Set(messages.map(textOf));
  const last = messages[messages.length - 1];

  useEffect(() => {
    if (kind && kind !== ws.kind) useChat.setState(EMPTY);
  }, [kind, ws.kind]);
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);
  useEffect(() => {
    // Keep the latest question at the top, so its answer is read from the first line.
    const box = scroller.current;
    const questions = box?.querySelectorAll<HTMLElement>("[data-question]");
    const latest = questions?.[questions.length - 1];
    if (box && latest) box.scrollTo({ top: latest.offsetTop - box.offsetTop - 16 });
  }, [messages.length, busy]);

  const submit = (q: string) => {
    setText("");
    void send(q, status.llm);
  };

  return (
    <section
      role="dialog"
      aria-label="Sense AI assistant"
      data-print="hide"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className={cn(
        "fixed inset-x-0 z-40 flex animate-pop-in flex-col overflow-hidden border border-line-strong bg-surface shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[25rem] sm:rounded-2xl",
        judging ? "bottom-52 h-[min(56dvh,34rem)] rounded-t-2xl sm:bottom-44" : "top-0 bottom-0 sm:top-auto sm:bottom-6 sm:h-[min(80dvh,40rem)]",
      )}
      data-demo="assistant"
    >
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <LogoMark />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Sense AI</h2>
          <p className="truncate text-xs text-muted">{status.llm ? `Using ${status.provider}` : "Built-in engine, works offline"}</p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Clear chat" disabled={!messages.length} onClick={() => useChat.setState(EMPTY)}>
          <Trash2 />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close assistant" onClick={onClose}>
          <X />
        </Button>
      </header>

      <div ref={scroller} className="scrollbar-slim flex-1 space-y-5 overflow-y-auto px-4 py-5" aria-live="polite" aria-busy={busy}>
        {messages.length === 0 && (
          <div>
            <p className="text-lg font-semibold tracking-tight">What would you like to know?</p>
            <p className="mt-1.5 text-[13px] leading-5 text-muted">Answers use only your recorded transactions. This is not regulated financial advice.</p>
          </div>
        )}
        {messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} data-question className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary-solid px-3.5 py-2 text-sm leading-6 text-white">
              {m.text}
            </p>
          ) : (
            <Reply key={m.id} message={m} provider={status.provider} />
          ),
        )}
        {busy && (
          <p role="status" className="flex items-center gap-1.5 text-muted">
            <span className="sr-only">Working out an answer</span>
            {[0, 1, 2].map((i) => (
              <span key={i} aria-hidden className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 0.12}s` }} />
            ))}
          </p>
        )}
        {!busy && (last === undefined || last.role === "assistant") && (
          <div className="flex flex-col items-start gap-2 pt-1">
            {suggestions
              .filter((q) => !asked.has(q))
              .slice(0, messages.length ? 3 : 7)
              .map((q) => (
                <button key={q} type="button" onClick={() => submit(q)} className="rounded-xl border bg-sunken px-3 py-2 text-left text-[13px] leading-5 transition-colors hover:border-primary/60">
                  {q}
                </button>
              ))}
          </div>
        )}
      </div>

      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={500}
          aria-label="Ask a question"
          placeholder="Ask about your money"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit(text);
            }
          }}
          className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-line-strong bg-sunken px-3 py-2 text-sm leading-6 placeholder:text-muted/80 focus:border-primary focus:outline-none"
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={!text.trim() || busy}>
          <ArrowUp />
        </Button>
      </form>
    </section>
  );
}

export function Assistant() {
  const open = useUi((s) => s.assistantOpen);
  const setOpen = useUi((s) => s.setAssistantOpen);
  const judging = useUi((s) => s.judgeStep !== null);
  const pending = useUi((s) => s.pendingQuestion);
  const { llm } = useAiStatus();

  useEffect(() => {
    if (!pending) return;
    useUi.getState().clearPending();
    void send(pending.text, llm);
  }, [pending, llm]);

  if (open) return <Panel onClose={() => setOpen(false)} />;
  return (
    <button
      type="button"
      data-print="hide"
      onClick={() => setOpen(true)}
      className={cn(
        "fixed right-4 z-40 flex h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-primary-solid text-sm sm:px-5 font-medium text-white shadow-xl transition-[background-color,transform] hover:bg-primary-solid-hover active:scale-[0.98] sm:right-6",
        judging ? "bottom-56 sm:bottom-44" : "bottom-5 sm:bottom-6",
      )}
    >
      <MessageCircle className="size-5 sm:size-4.5" aria-hidden /> <span className="sr-only sm:not-sr-only">Ask Sense AI</span>
    </button>
  );
}
