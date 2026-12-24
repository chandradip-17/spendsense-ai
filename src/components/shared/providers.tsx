"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/controls";
import { useTheme } from "./theme";

export function Providers({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={250}>
        {children}
        <Toaster
          theme={theme}
          position="top-center"
          toastOptions={{
            style: {
              background: "var(--elevated)",
              border: "1px solid var(--line-strong)",
              color: "var(--foreground)",
              borderRadius: "0.9rem",
            },
          }}
        />
      </TooltipProvider>
    </MotionConfig>
  );
}
