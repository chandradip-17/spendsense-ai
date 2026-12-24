import { cn } from "@/lib/utils";

/** Two paths from one point: where you are heading, and where you could be. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#7644e6" />
      <path d="M7 20.5c5 0 6.5-1 9.5-4.5S22 9 25 9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M7 20.5c5 0 7 .3 10 1.6s5 1.9 8 1.9" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.6" strokeLinecap="round" strokeDasharray=".1 4.6" />
      <circle cx="7" cy="20.5" r="2.4" fill="#2dd4bf" />
    </svg>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span className="text-[17px] font-semibold tracking-tight whitespace-nowrap">
          SpendSense <span className="text-primary-text">AI</span>
        </span>
      )}
    </span>
  );
}
