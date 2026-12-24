import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Logo } from "@/components/shared/logo";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <main className="app-backdrop flex min-h-dvh flex-col items-center gap-8 px-4 py-16">
      <Link href="/" aria-label="SpendSense AI home" className="rounded-lg"><Logo /></Link>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
