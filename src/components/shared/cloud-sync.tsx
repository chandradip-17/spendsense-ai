"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { startCloud, useCloud } from "@/lib/cloud";
import { useStore } from "@/lib/store/store";

/** Keeps the personal workspace in step with the account while the app is open. */
export function CloudSync() {
  const status = useCloud((s) => s.status);
  useEffect(() => {
    useStore.getState().dropUnusedReceipts();
    return startCloud();
  }, []);
  useEffect(() => {
    if (status === "error")
      toast.error("Your latest changes are not in your account yet.", { id: "sync", description: "They are safe on this device and will be sent when the connection returns." });
  }, [status]);
  return null;
}
