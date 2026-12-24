"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { Field, Input } from "@/components/ui/field";
import { useStore } from "@/lib/store/store";
import { getBrowserClient } from "@/lib/supabase/browser";
import { cloudConfigured } from "@/lib/supabase/config";

export function LoginForm() {
  const router = useRouter();
  const linkFailed = useSearchParams().get("error") === "link";
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>(linkFailed ? { form: "That confirmation link has expired or was already used. Sign in, or create the account again." } : {});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (!cloudConfigured)
    return (
      <Card className="w-full max-w-md">
        <h1 className="text-xl font-semibold tracking-tight">Accounts are not set up here</h1>
        <p className="mt-2 text-sm leading-6 text-muted">This server has no Supabase project configured, so SpendSense runs in local mode. Every feature works, and your data stays in this browser.</p>
        <Button asChild className="mt-6"><Link href="/dashboard" onClick={() => useStore.getState().setActive("personal")}>Continue with my data</Link></Button>
      </Card>
    );

  if (sent)
    return (
      <Card className="w-full max-w-md" role="status">
        <h1 className="text-xl font-semibold tracking-tight">Check your email</h1>
        <p className="mt-2 text-sm leading-6 text-muted">If {email} can be registered, a confirmation link is on its way. Open it on this device to finish.</p>
      </Card>
    );

  const submit = async () => {
    const found = {
      ...(z.email().safeParse(email.trim()).success ? {} : { email: "Enter a valid email address." }),
      ...(password.length >= (mode === "up" ? 10 : 1) ? {} : { password: mode === "up" ? "Use at least 10 characters." : "Enter your password." }),
    };
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const auth = (await getBrowserClient()!).auth;
      const credentials = { email: email.trim(), password };
      const { data, error } =
        mode === "in"
          ? await auth.signInWithPassword(credentials)
          : await auth.signUp({ ...credentials, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
      if (error) return setErrors({ form: mode === "in" ? "The email or password is not right, or the account is not confirmed yet." : error.message });
      if (!data.session) return setSent(true);
      useStore.getState().setActive("personal");
      router.push("/dashboard");
    } catch {
      setErrors({ form: "The account service could not be reached. Try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="w-full max-w-md">
      <h1 className="text-xl font-semibold tracking-tight">{mode === "in" ? "Sign in" : "Create an account"}</h1>
      <p className="mt-1.5 text-sm leading-6 text-muted">Keeps My data in sync between devices. You never need an account to use SpendSense.</p>
      <Segmented label="Mode" className="mt-5 flex [&>button]:flex-1" value={mode} onChange={(m) => { setMode(m); setErrors({}); }} options={[{ value: "in", label: "Sign in" }, { value: "up", label: "Create account" }]} />
      <form noValidate className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Email" error={errors.email}>{(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password" error={errors.password} hint={mode === "up" ? "At least 10 characters. Do not reuse your bank password." : undefined}>
          {(p) => <Input {...p} type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {errors.form && <p role="alert" className="text-sm leading-5 text-negative">{errors.form}</p>}
        <Button type="submit" className="w-full" loading={busy}>{mode === "in" ? "Sign in" : "Create account"}</Button>
      </form>
    </Card>
  );
}
