import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/skeletons";
import { SimulatorView } from "@/components/simulator/simulator-view";

export const metadata: Metadata = { title: "Financial Simulator" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SimulatorView />
    </Suspense>
  );
}
