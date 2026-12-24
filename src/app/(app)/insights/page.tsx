import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/skeletons";
import { InsightsView } from "@/components/insights/insights-view";

export const metadata: Metadata = { title: "AI Insights" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InsightsView />
    </Suspense>
  );
}
