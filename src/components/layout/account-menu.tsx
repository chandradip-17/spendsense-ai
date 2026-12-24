"use client";

import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SignOutButton } from "@/components/shared/sign-out";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/controls";
import { useCloud } from "@/lib/cloud";

/** Sign in, or see who is signed in and sign out. Hidden when the server has no accounts. */
export function AccountMenu() {
  const { status, email } = useCloud();
  const [open, setOpen] = useState(false);
  if (status === "off") return null;
  if (status === "signed-out")
    return (
      <Button asChild variant="ghost" size="icon">
        <Link href="/login" aria-label="Sign in" title="Sign in"><CircleUserRound /></Link>
      </Button>
    );
  return (
    <Popover
      label="Account"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="ghost" size="icon" aria-label="Account" title="Account">
          <CircleUserRound className="text-primary-text" />
        </Button>
      }
    >
      <div className="p-4">
        <h2 className="text-sm font-semibold">Account</h2>
        <p className="mt-1 text-[13px] leading-5 break-all text-muted">{email ?? "Your account cannot be reached right now."}</p>
        <SignOutButton className="mt-4 w-full" />
        <Button asChild variant="ghost" className="mt-1 w-full">
          <Link href="/settings" onClick={() => setOpen(false)}>Account settings</Link>
        </Button>
      </div>
    </Popover>
  );
}
