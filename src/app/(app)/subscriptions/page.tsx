import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/skeletons";
import { SubscriptionsView } from "@/components/subscriptions/subscriptions-view";

export const metadata: Metadata = { title: "Subscriptions" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubscriptionsView />
    </Suspense>
  );
}
