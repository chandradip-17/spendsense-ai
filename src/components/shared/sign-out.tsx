"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/cloud";

export function SignOutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      className={className}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const done = await signOut();
        setBusy(false);
        if (done) toast.success("Signed out", { description: "Your account data was removed from this device." });
        else toast.error("You are still signed in.", { description: "Your account could not be reached. Reconnect and try again, so nothing is lost." });
      }}
    >
      <LogOut /> Sign out
    </Button>
  );
}
