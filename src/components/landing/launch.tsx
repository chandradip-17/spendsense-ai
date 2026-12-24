"use client";

import { ArrowRight, Presentation } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { startJudgeDemo } from "@/components/judge/steps";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store/store";

export function LaunchDemo({ size = "lg", children = "Launch Interactive Demo" }: { size?: "md" | "lg"; children?: string }) {
  return (
    <Button asChild size={size}>
      <Link href="/dashboard" onClick={() => useStore.getState().setActive("demo")}>
        {children} {size === "lg" && <ArrowRight />}
      </Link>
    </Button>
  );
}

export function LaunchJudge() {
  const router = useRouter();
  return (
    <Button variant="secondary" size="lg" onClick={() => startJudgeDemo(router)}>
      <Presentation /> Start Judge Demo
    </Button>
  );
}
