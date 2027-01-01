"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Message } from "./collapse";
import { saveTimeZone } from "@/features/settings/actions";
import { authClient } from "@/lib/auth-client";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password";
import { Field } from "./field";
import { Icon } from "./icons";
import { SubmitButton } from "./submit-button";

function explain(error: { status: number; code?: string; message?: string }) {
  if (error.status === 429) return "Too many tries. Wait a few seconds, then try again.";
  if (error.status === 401) return "That email and password don't match.";
  if (error.code?.startsWith("USER_ALREADY_EXISTS")) return "There is already an account with this email. Sign in instead.";
  if (error.code === "INVALID_EMAIL") return "Check the email address.";
  if (!error.status) return "Can't reach the server. Check your connection and try again.";
  return "Something went wrong. Try again.";
}

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const creating = mode === "sign-up";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setError("");
    setBusy(true);
    try {
      const credentials = { email: text("email").trim(), password: text("password") };
      const { error: failed } = creating ? await authClient.signUp.email({ ...credentials, name: text("name").trim() }) : await authClient.signIn.email(credentials);
      if (failed) {
        setError(explain(failed));
        setBusy(false);
        return;
      }
      // The default time zone stays if this fails, and can be changed in settings.
      if (creating) await saveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => {});
      router.replace(creating ? "/onboarding" : "/today");
      router.refresh();
    } catch {
      setError(explain({ status: 0 }));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-8 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Link href="/" aria-label="Back" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
      <h1 className="mt-6 text-heading">{creating ? "Create your account" : "Welcome back"}</h1>
      <form method="post" onSubmit={submit} className="mt-8 grid gap-5">
        {creating && <Field label="Name" name="name" autoComplete="given-name" required maxLength={60} />}
        <Field label="Email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={254} />
        <Field label="Password" name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} required minLength={creating ? MIN_PASSWORD : undefined} maxLength={MAX_PASSWORD} hint={creating ? `At least ${MIN_PASSWORD} characters` : undefined} />
        <Message role="alert" className="text-danger">{error}</Message>
        <SubmitButton busy={busy}>{busy ? "One moment" : creating ? "Create account" : "Sign in"}</SubmitButton>
      </form>
      <p className="mt-5 text-center text-mute">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <Link href={creating ? "/sign-in" : "/sign-up"} className="inline-flex min-h-11 items-center px-1 font-semibold text-ink underline underline-offset-4">{creating ? "Sign in" : "Create account"}</Link>
      </p>
    </main>
  );
}
