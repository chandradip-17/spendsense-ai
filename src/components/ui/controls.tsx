"use client";

import { Popover as PopoverPrimitive, Slider as SliderPrimitive, Switch as SwitchPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line-strong bg-sunken transition-colors data-[state=checked]:border-transparent data-[state=checked]:bg-primary-solid",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-4.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-5.5 light:bg-muted light:data-[state=checked]:bg-white" />
    </SwitchPrimitive.Root>
  );
}

export function Slider({
  marker,
  thumbLabel,
  valueText,
  className,
  ...props
}: ComponentProps<typeof SliderPrimitive.Root> & {
  /** 0–1 position of a reference tick, such as the baseline value. */
  marker?: number;
  thumbLabel: string;
  valueText?: string;
}) {
  return (
    <SliderPrimitive.Root className={cn("relative flex h-6 w-full touch-none items-center select-none", className)} {...props}>
      <SliderPrimitive.Track className="relative h-1.5 w-full grow rounded-full bg-foreground/12">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary" />
        {marker !== undefined && (
          <span
            aria-hidden
            className="absolute top-1/2 h-3.5 w-0.5 -translate-1/2 rounded-full bg-foreground/60"
            style={{ left: `${Math.min(1, Math.max(0, marker)) * 100}%` }}
          />
        )}
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={thumbLabel}
        aria-valuetext={valueText}
        className="block size-5 rounded-full border-[3px] border-primary bg-white shadow-md transition-transform hover:scale-110 focus-visible:scale-110"
      />
    </SliderPrimitive.Root>
  );
}

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          className="z-[70] max-w-64 rounded-lg border border-line-strong bg-elevated px-2.5 py-1.5 text-xs leading-4 text-foreground shadow-lg data-[state=delayed-open]:animate-fade-in"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
export const TooltipProvider = TooltipPrimitive.Provider;

export function Popover({ label, trigger, children, align = "end", className, open, onOpenChange }: { label: string; trigger: ReactNode; children: ReactNode; align?: "start" | "center" | "end"; className?: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          aria-label={label}
          align={align}
          sideOffset={10}
          collisionPadding={12}
          className={cn("z-50 w-[min(92vw,23rem)] rounded-2xl border border-line-strong bg-elevated shadow-2xl outline-none data-[state=open]:animate-pop-in", className)}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Radio-style segmented control. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex rounded-xl border bg-sunken p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-7 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
            o.value === value ? "bg-elevated text-foreground shadow-sm ring-1 ring-line-strong" : "text-muted hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
