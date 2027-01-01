"use client";
import { useId, useState, useTransition } from "react";
import { Fade } from "@/components/collapse";
import { Field } from "@/components/field";
import { Segmented } from "@/components/segmented";
import { SubmitButton } from "@/components/submit-button";
import { saveProfile } from "./actions";
import type { ProfileInput } from "./schema";

const units = [{ value: "METRIC", label: "kg, cm" }, { value: "IMPERIAL", label: "lb, ft" }] as const;

/** The browser holds the values, so anything typed while the page is still loading is kept. */
export function ProfileForm({ initial, timeZones }: { initial: ProfileInput; timeZones: string[] }) {
  const [result, setResult] = useState<{ ok: boolean; message: string }>();
  const [pending, start] = useTransition();
  const zoneId = useId();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as unknown as ProfileInput;
    start(async () => {
      try {
        const saved = await saveProfile(values);
        setResult(saved.ok ? { ok: true, message: "Saved" } : saved);
      } catch {
        setResult({ ok: false, message: "Not saved. Check your connection and try again." });
      }
    });
  }

  return (
    <form method="post" className="card grid gap-5 p-6" onChange={() => setResult(undefined)} onSubmit={submit}>
      <Field label="Name" name="name" defaultValue={initial.name} autoComplete="given-name" required maxLength={60} />
      <Segmented legend="Units" name="units" defaultValue={initial.units} options={units} />
      <div className="grid gap-2">
        <label htmlFor={zoneId} className="font-semibold">Time zone</label>
        <select id={zoneId} name="timeZone" className="field" defaultValue={initial.timeZone}>
          {timeZones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
        </select>
        <p className="text-note text-mute">Decides which day your logs count towards.</p>
      </div>
      <div className="flex items-center gap-4">
        <SubmitButton busy={pending} className="pill-quiet">{pending ? "Saving" : "Save changes"}</SubmitButton>
        <div role="status" className={result && !result.ok ? "text-danger" : "text-mute"}><Fade open={!!result}>{result?.message}</Fade></div>
      </div>
    </form>
  );
}
