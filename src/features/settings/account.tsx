"use client";
import { useState } from "react";
import { Message } from "@/components/collapse";
import { Field } from "@/components/field";
import { Sheet } from "@/components/sheet";
import { SubmitButton } from "@/components/submit-button";
import { authClient } from "@/lib/auth-client";
import { clearPhone } from "@/features/workout/store";
import { syncWorkouts } from "@/features/workout/sync";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password";

type Failure = { status: number; code?: string } | null;
const row = "press flex min-h-14 w-full items-center text-left font-semibold";

function explain(error: NonNullable<Failure>) {
  if (error.code === "INVALID_PASSWORD") return "That password isn't right.";
  if (error.status === 429) return "Too many tries. Wait a few seconds, then try again.";
  return "That didn't work. Check your connection and try again.";
}

export function Account({ email }: { email: string }) {
  const [open, setOpen] = useState<"password" | "delete" | "unsaved">();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const show = (sheet: "password" | "delete") => {
    setError("");
    setNote("");
    setOpen(sheet);
  };
  const close = () => {
    setError("");
    setOpen(undefined);
  };
  async function run(task: () => Promise<{ error: Failure }>, done: () => void) {
    setBusy(true);
    setError("");
    try {
      const { error: failed } = await task();
      if (failed) setError(explain(failed));
      else done();
    } catch {
      setError(explain({ status: 0 }));
    }
    setBusy(false);
  }
  const submit = (action: (form: FormData) => void) => (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    action(new FormData(event.currentTarget));
  };
  // A full page load clears everything the browser was holding for this account.
  const leave = () => void clearPhone().finally(() => window.location.replace("/"));
  async function signOut() {
    setBusy(true);
    const { left } = await syncWorkouts().catch(() => ({ left: 0 }));
    setBusy(false);
    if (left) setOpen("unsaved");
    else await run(() => authClient.signOut(), leave);
  }

  return (
    <section className="card px-6 py-3">
      <h2 className="sr-only">Account</h2>
      <p className="truncate border-b border-hair py-3.5 text-mute">{email}</p>
      <button type="button" className={`${row} border-b border-hair`} onClick={() => show("password")}>Change password</button>
      <a href="/api/export" download className={`${row} border-b border-hair`}>Download my data</a>
      <button type="button" className={`${row} border-b border-hair`} disabled={busy} onClick={signOut}>Sign out</button>
      <button type="button" className={`${row} text-danger`} onClick={() => show("delete")}>Delete account</button>
      <Message className="pb-3 text-mute">{note}</Message>
      {!open && <Message role="alert" className="pb-3 text-danger">{error}</Message>}

      <Sheet open={open === "password"} onClose={close} title="Change password">
        <form
          method="post"
          className="grid gap-5"
          onSubmit={submit((form) =>
            run(
              () => authClient.changePassword({ currentPassword: String(form.get("current")), newPassword: String(form.get("next")), revokeOtherSessions: true }),
              () => {
                setOpen(undefined);
                setNote("Password changed. Other devices are signed out.");
              },
            ),
          )}
        >
          <Field label="Current password" name="current" type="password" autoComplete="current-password" required maxLength={MAX_PASSWORD} />
          <Field label="New password" name="next" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={MAX_PASSWORD} hint={`At least ${MIN_PASSWORD} characters`} />
          <Message role="alert" className="text-danger">{error}</Message>
          <SubmitButton busy={busy}>Change password</SubmitButton>
        </form>
      </Sheet>

      <Sheet open={open === "unsaved"} onClose={close} title="A workout isn't saved yet">
        <p className="text-mute">It is only on this phone. Connect to the internet and try again to keep it.</p>
        <button type="button" className="pill press mt-5" onClick={() => { close(); void signOut(); }}>Try again</button>
        <button type="button" disabled={busy} className="press mt-2 min-h-12 w-full font-semibold text-danger" onClick={() => run(() => authClient.signOut(), leave)}>Sign out and lose it</button>
        <Message role="alert" className="text-danger">{error}</Message>
      </Sheet>

      <Sheet open={open === "delete"} onClose={close} title="Delete your account?">
        <form method="post" className="grid gap-5" onSubmit={submit((form) => run(() => authClient.deleteUser({ password: String(form.get("password")) }), leave))}>
          <p className="text-mute">This permanently removes your account and everything you have logged. Download your data first if you want a copy.</p>
          <Field label="Your password" name="password" type="password" autoComplete="current-password" required maxLength={MAX_PASSWORD} />
          <Message role="alert" className="text-danger">{error}</Message>
          <SubmitButton busy={busy}>Delete account and data</SubmitButton>
        </form>
      </Sheet>
    </section>
  );
}
