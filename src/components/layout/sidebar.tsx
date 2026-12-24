"use client";

import { PanelLeftClose, PanelLeftOpen, Presentation, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Segmented, Tooltip } from "@/components/ui/controls";
import { Logo } from "@/components/shared/logo";
import { startJudgeDemo } from "@/components/judge/steps";
import { useAnalysis } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";
import { useRouter } from "next/navigation";

function NavLinks({ compact, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const atRisk = useAnalysis().warnings.filter((w) => w.severity === "critical" || w.severity === "high").length;
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        const link = (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
              compact && "justify-center px-0",
              active ? "bg-primary/14 text-foreground" : "text-muted hover:bg-foreground/5 hover:text-foreground",
            )}
          >
            <Icon className={cn("size-[18px] shrink-0", active && "text-primary-text")} aria-hidden />
            {compact ? <span className="sr-only">{label}</span> : label}
            {href === "/insights" && atRisk > 0 && (
              <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-negative/18 px-1.5 text-[11px] font-semibold text-negative", compact ? "absolute top-0 right-1" : "ml-auto")}>
                {atRisk}
                <span className="sr-only"> urgent warnings</span>
              </span>
            )}
          </Link>
        );
        return compact ? (
          <Tooltip key={href} content={label} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

function WorkspaceSwitch() {
  const active = useStore((s) => s.active);
  const setActive = useStore((s) => s.setActive);
  const cloudUser = useStore((s) => s.cloudUser);
  return (
    <div>
      <Segmented
        label="Workspace"
        className="flex w-full [&>button]:flex-1"
        value={active}
        onChange={setActive}
        options={[
          { value: "demo", label: "Demo data" },
          { value: "personal", label: "My data" },
        ]}
      />
      <p className="mt-2 px-1 text-xs leading-4 text-muted">
        {active === "demo" ? "Synthetic data for exploring. Nothing here is real." : cloudUser ? "Your own entries, saved in your account." : "Your own entries, stored on this device."}
      </p>
    </div>
  );
}

function JudgeButton({ compact, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const start = () => {
    onNavigate?.();
    startJudgeDemo(router);
  };
  return compact ? (
    <Tooltip content="Start Judge Demo" side="right">
      <Button variant="secondary" size="icon" aria-label="Start Judge Demo" onClick={start} className="mx-auto">
        <Presentation />
      </Button>
    </Tooltip>
  ) : (
    <Button variant="secondary" className="w-full" onClick={start}>
      <Presentation /> Start Judge Demo
    </Button>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      data-print="hide"
      className={cn(
        "scrollbar-slim sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto border-r bg-sunken/60 p-4 transition-[width] duration-200 lg:flex",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <div className={cn("mb-7 flex h-10 items-center", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/" aria-label="SpendSense AI home" className="rounded-lg">
          <Logo compact={collapsed} />
        </Link>
        {!collapsed && (
          <Button variant="ghost" size="icon-sm" aria-label="Collapse sidebar" onClick={onToggle}>
            <PanelLeftClose />
          </Button>
        )}
      </div>
      <NavLinks compact={collapsed} />
      <div className="mt-auto space-y-4 pt-6">
        {collapsed ? (
          <Button variant="ghost" size="icon" aria-label="Expand sidebar" onClick={onToggle}>
            <PanelLeftOpen />
          </Button>
        ) : (
          <WorkspaceSwitch />
        )}
        <JudgeButton compact={collapsed} />
      </div>
    </aside>
  );
}

export function MobileNav() {
  const open = useUi((s) => s.mobileNavOpen);
  const setOpen = useUi((s) => s.setMobileNavOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-fade-in lg:hidden" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r bg-surface p-4 outline-none data-[state=open]:animate-fade-in lg:hidden">
          <div className="mb-6 flex items-center justify-between">
            <Dialog.Title>
              <Logo />
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close menu">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <NavLinks onNavigate={() => setOpen(false)} />
          <div className="mt-auto space-y-4 pt-8">
            <WorkspaceSwitch />
            <JudgeButton onNavigate={() => setOpen(false)} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
