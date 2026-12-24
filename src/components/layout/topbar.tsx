"use client";

import { Menu, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import { AccountMenu } from "./account-menu";
import { Notifications } from "./notifications";

export function Topbar() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const openAdd = useUi((s) => s.openAdd);
  const active = useStore((s) => s.active);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.closest("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header data-print="hide" className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" aria-label="Open menu" className="-ml-2 lg:hidden" onClick={() => useUi.getState().setMobileNavOpen(true)}>
          <Menu />
        </Button>
        <Link href="/dashboard" aria-label="Overview" className="rounded-lg lg:hidden">
          <LogoMark />
        </Link>
        <form
          role="search"
          className="relative hidden w-full max-w-sm sm:block"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/transactions${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`);
          }}
        >
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search transactions"
            placeholder="Search transactions"
            className="h-10 w-full rounded-xl border bg-sunken pr-10 pl-9 text-sm placeholder:text-muted/80 hover:border-line-strong focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          />
          <kbd aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded border px-1.5 font-mono text-[11px] text-muted">/</kbd>
        </form>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {active === "demo" && (
            <Badge tone="primary" className="hidden md:inline-flex">
              Synthetic demo data
            </Badge>
          )}
          <ThemeToggle />
          <Notifications />
          <AccountMenu />
          <Button onClick={() => openAdd()} aria-label="Add expense">
            <Plus />
            <span className="hidden sm:inline">Add expense</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
