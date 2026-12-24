import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/skeletons";
import { BudgetsView } from "@/components/budgets/budgets-view";

export const metadata: Metadata = { title: "Budgets" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BudgetsView />
    </Suspense>
  );
}
