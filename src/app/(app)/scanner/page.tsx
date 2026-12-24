import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/skeletons";
import { ScannerView } from "@/components/scanner/scanner-view";

export const metadata: Metadata = { title: "Receipt Scanner" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ScannerView />
    </Suspense>
  );
}
