"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState icon={TriangleAlert} title="This page could not be shown" action={<Button onClick={reset}>Try again</Button>}>
      Your data is safe in this browser. If it keeps happening, export your data from Settings and reset the demo.
    </EmptyState>
  );
}
