"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { Collapse } from "@/components/collapse";
import { SubmitButton } from "@/components/submit-button";
import { saveStep } from "./actions";
import type { Errors } from "./steps";

export const ErrorContext = createContext<Errors>({});

export function StepForm({ step, last, editing, children }: { step: string; last: boolean; editing: boolean; children: React.ReactNode }) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // Take the person to the first thing that needs fixing.
    const first = ref.current?.querySelector<HTMLElement>("[data-open] [data-error]");
    first?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    first?.closest("fieldset, [data-question]")?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
  }, [errors]);

  return (
    <form
      ref={ref}
      method="post"
      noValidate
      className="grid gap-7"
      onSubmit={(event) => {
        event.preventDefault();
        const entries: Record<string, string[]> = {};
        for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === "string") (entries[name] ??= []).push(value);
        start(async () => {
          try {
            const result = await saveStep(step, entries);
            // Moving on replaces this page, so there is only a result when something needs fixing.
            if (result) setErrors(result.errors);
          } catch {
            setErrors({ form: "Not saved. Check your connection and try again." });
          }
        });
      }}
    >
      <ErrorContext value={errors}>
        {children}
        <div data-floating className="sticky bottom-0 z-10 -mx-5 bg-linear-to-t from-page from-60% to-transparent px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
          <FieldError name="form" />
          <SubmitButton busy={pending}>{editing ? (pending ? "Saving" : "Save") : pending ? (last ? "Building your plan" : "Saving") : last ? "Build my plan" : "Continue"}</SubmitButton>
        </div>
      </ErrorContext>
    </form>
  );
}

export function FieldError({ name }: { name: string }) {
  const message = useContext(ErrorContext)[name];
  return <Collapse open={!!message}>{message && <p role="alert" data-error className="pt-2 text-note font-medium text-danger">{message}</p>}</Collapse>;
}
