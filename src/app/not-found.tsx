import Link from "next/link";
import { LogoMark } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="app-backdrop grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <LogoMark className="mx-auto size-12" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">There is nothing at this address</h1>
        <p className="mt-2 text-muted">The page may have moved, or the link may be mistyped.</p>
        <Button asChild className="mt-6">
          <Link href="/dashboard">Go to the overview</Link>
        </Button>
      </div>
    </main>
  );
}
