import type { ReactNode } from "react";

/** Re-mounts on navigation, which replays the entrance transition. */
export default function AppTemplate({ children }: { children: ReactNode }) {
  return <div className="animate-fade-in">{children}</div>;
}
