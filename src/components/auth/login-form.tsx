"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { Field, Input } from "@/components/ui/field";
import { accountRequest } from "@/lib/cloud";
import { cloudConfigured } from "@/lib/neon/config";
import { useStore } from "@/lib/store/store";

/** in and up ask for a password. verify confirms a new address. forgot and reset replace a lost password. */
type Step = "in" | "up" | "verify" | "forgot" | "reset";

const TEXT: Record<Step, { title: string; action: string }> = {
  in: { title: "Sign in", action: "Sign in" },
  up: { title: "Create an account", action: "Create account" },
  verify: { title: "Check your email", action: "Confirm" },
  forgot: { title: "Reset your password", action: "Send code" },
  reset: { title: "Choose a new password", action: "Save password" },
};

const PROBLEM: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "The email or password is not right.",
  INVALID_OTP: "That code is not right. Check it, or send a new one.",
  OTP_EXPIRED: "That code has expired. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many wrong codes. Send a new one.",
  TOO_MANY_REQUESTS: "Too many attempts. Wait a minute and try again.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "This address cannot be registered. Try signing in instead.",
};

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; otp?: string; form?: string }>({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  if (!cloudConfigured)
    return (
      <Card className="w-full max-w-md">
        <h1 className="text-xl font-semibold tracking-tight">Accounts are not set up here</h1>
        <p className="mt-2 text-sm leading-6 text-muted">This server has no account service configured, so SpendSense runs in local mode. Every feature works, and your data stays in this browser.</p>
        <Button asChild className="mt-6"><Link href="/dashboard" onClick={() => useStore.getState().setActive("personal")}>Continue with my data</Link></Button>
      </Card>
    );

  const asksEmail = step === "in" || step === "up" || step === "forgot";
  const asksPassword = step === "in" || step === "up" || step === "reset";
  const asksCode = step === "verify" || step === "reset";
  const newPassword = step === "up" || step === "reset";

  const go = (next: Step, message = "") => {
    setStep(next);
    setErrors({});
    setNotice(message);
    setOtp("");
    if (next === "reset") setPassword("");
  };

  /** Runs one request, showing what went wrong. Resolves to true on success. */
  const send = async (path: string, body: Record<string, string>) => {
    setBusy(true);
    setErrors({});
    setNotice("");
    try {
      const { code } = await accountRequest(path, body);
      if (!code) return true;
      // The account exists but its address was never confirmed. A new code has just been sent.
      if (code === "EMAIL_NOT_VERIFIED") go("verify");
      else setErrors({ form: PROBLEM[code] ?? "The account service could not complete this. Try again." });
    } catch {
      setErrors({ form: "The account service could not be reached. Try again." });
    } finally {
      setBusy(false);
    }
    return false;
  };

  const address = email.trim().toLowerCase();
  const submit = async () => {
    const found = {
      ...(!asksEmail || z.email().safeParse(address).success ? {} : { email: "Enter a valid email address." }),
      ...(!asksPassword || password.length >= (newPassword ? 10 : 1) ? {} : { password: newPassword ? "Use at least 10 characters." : "Enter your password." }),
      ...(!asksCode || /^\d{6}$/.test(otp.trim()) ? {} : { otp: "Enter the 6 digits from the email." }),
    };
    setErrors(found);
    if (Object.keys(found).length) return;
    const enter = () => {
      useStore.getState().setActive("personal");
      router.push("/dashboard");
    };
    if (step === "in" && (await send("sign-in/email", { email: address, password }))) enter();
    // Neon Auth requires a name. The part before the @ is enough, and the app never shows it.
    if (step === "up" && (await send("sign-up/email", { email: address, password, name: address.split("@")[0] }))) go("verify");
    if (step === "verify" && (await send("email-otp/verify-email", { email: address, otp: otp.trim() }))) enter();
    if (step === "forgot" && (await send("email-otp/request-password-reset", { email: address }))) go("reset");
    if (step === "reset" && (await send("email-otp/reset-password", { email: address, otp: otp.trim(), password }))) go("in", "Your password was changed. Sign in with the new one.");
  };

  const resend = async () => {
    const sent = step === "verify" ? await send("email-otp/send-verification-otp", { email: address, type: "email-verification" }) : await send("email-otp/request-password-reset", { email: address });
    if (sent) setNotice("A new code is on its way. Only the latest one works.");
  };

  return (
    <Card className="w-full max-w-md">
      <h1 className="text-xl font-semibold tracking-tight">{TEXT[step].title}</h1>
      <p className="mt-1.5 text-sm leading-6 text-muted">
        {step === "verify" && <>If {address} can be registered, a 6-digit code is on its way. It works for 5 minutes. Look in spam too.</>}
        {step === "reset" && <>If {address} has an account, a 6-digit code is on its way. It works for 5 minutes. Look in spam too.</>}
        {step === "forgot" && "Enter your email and we will send you a code."}
        {(step === "in" || step === "up") && "Keeps My data in sync between devices. You never need an account to use SpendSense."}
      </p>
      {(step === "in" || step === "up") && (
        <Segmented label="Mode" className="mt-5 flex [&>button]:flex-1" value={step} onChange={(s) => go(s)} options={[{ value: "in", label: "Sign in" }, { value: "up", label: "Create account" }]} />
      )}
      <form noValidate className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {asksEmail && <Field label="Email" error={errors.email}>{(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>}
        {asksCode && <Field label="Code" error={errors.otp}>{(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={(e) => setOtp(e.target.value)} />}</Field>}
        {asksPassword && (
          <Field label={step === "reset" ? "New password" : "Password"} error={errors.password} hint={newPassword ? "At least 10 characters. Do not reuse your bank password." : undefined}>
            {(p) => <Input {...p} type="password" autoComplete={newPassword ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
        )}
        {errors.form && <p role="alert" className="text-sm leading-5 text-negative">{errors.form}</p>}
        <p role="status" className="text-sm leading-5 text-muted empty:hidden">{notice}</p>
        <Button type="submit" className="w-full" loading={busy}>{TEXT[step].action}</Button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        {step === "in" && <Button variant="ghost" size="sm" onClick={() => go("forgot")}>Forgot password?</Button>}
        {asksCode && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void resend()}>Send a new code</Button>}
        {step !== "in" && step !== "up" && <Button variant="ghost" size="sm" onClick={() => go("in")}>Back to sign in</Button>}
      </div>
    </Card>
  );
}
