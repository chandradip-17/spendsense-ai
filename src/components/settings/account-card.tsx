"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/feedback";
import { signOut, syncNow, useCloud } from "@/lib/cloud";

const STATE: Record<string, { label: string; tone: Tone }> = {
  syncing: { label: "Syncing", tone: "neutral" },
  synced: { label: "Up to date", tone: "positive" },
  error: { label: "Not synced", tone: "warning" },
  currency: { label: "Paused", tone: "warning" },
};

export function AccountCard() {
  const { status, email, accountCurrency } = useCloud();
  const [busy, setBusy] = useState(false);
  if (status === "off")
    return (
      <Card>
        <CardHeader title="Account" action={<Badge>Local mode</Badge>} className="mb-2" />
        <p className="text-sm leading-6 text-muted">Accounts are not set up on this server, so data stays in this browser. Use a full backup to move it to another device.</p>
      </Card>
    );
  if (status === "signed-out")
    return (
      <Card>
        <CardHeader title="Account" description="Optional. Sign in to keep My data in sync between devices. Demo data is never uploaded." className="mb-4" />
        <Button asChild><Link href="/login">Sign in or create an account</Link></Button>
      </Card>
    );
  const s = STATE[status];
  return (
    <Card>
      <CardHeader title="Account" description={email} action={<Badge tone={s.tone}>{s.label}</Badge>} className="mb-4" />
      {status === "currency" && (
        <p className="mb-4 text-sm leading-6">
          Your account uses {accountCurrency}, but the data on this device uses another currency. Switch to My data, convert it to {accountCurrency} under Currency, then choose Sync now.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={status === "syncing"} onClick={() => void syncNow()}>Sync now</Button>
        <Button
          variant="ghost"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            const done = await signOut();
            setBusy(false);
            if (done) toast.success("Signed out", { description: "Your account data was removed from this device." });
            else toast.error("You are still signed in.", { description: "Your account could not be reached. Reconnect and try again, so nothing is lost." });
          }}
        >
          Sign out
        </Button>
      </div>
    </Card>
  );
}
