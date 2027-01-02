"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Fade, Message, Swap } from "@/components/collapse";
import { AnatomyCredit } from "@/components/credit";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { muscleList } from "@/features/exercises/catalog";
import { ExerciseThumb } from "@/features/exercises/exercise-thumb";
import { ExerciseVisual } from "@/features/exercises/exercise-visual";
import { DifficultyBadge } from "@/features/exercises/tier-badge";
import { swapPlanned } from "@/features/plan/actions";
import { loadLabel } from "@/features/exercises/load-label";
import { effortText } from "@/features/plan/format";
import { newRecords } from "@/features/progress/records";
import type { Numbers } from "@/features/progress/types";
import { checkSet, usualWith } from "@/features/progress/typos";
import { dayIn } from "@/lib/days";
import { toKg, toShown, unitName } from "@/lib/units";
import { DoubtQuestion, type Asked } from "./doubt-sheet";
import { Drum } from "./drum";
import { FinishView } from "./finish-view";
import { clockText, prepareSound, signal, timeNow, useAwake, useClock, useVisibleHeight } from "./hooks";
import { addSet, editSet, finishSession, isDone, nextOpen, removeSet, setsDone, stampAfter, startSession, stepValue, suggestionFor, suggestSet, swapExercise } from "./session";
import type { Result } from "./saved-view";
import { SetsEditor } from "./sets-editor";
import { all, get, newId, put, remove, type SessionRecord } from "./store";
import { loadBundle, MERGED, syncWorkouts, type Merged } from "./sync";
import type { Bundle, ExerciseCard, LoggedSet, Session, Swap as Other } from "./types";

type State = { phase: "loading" } | { phase: "missing"; signedOut: boolean } | { phase: "ready"; bundle: Bundle | null; record: SessionRecord };
const EFFORT = [{ name: "Easy", left: 4 }, { name: "Hard", left: 2 }, { name: "Max", left: 0 }] as const;

export const PlayerLoading = () => <main className="grid min-h-dvh place-items-center text-mute" aria-busy="true"><p role="status">Opening your workout</p></main>;

/** An unfinished workout on this phone comes first, then one from another device, then a new one. */
async function openSession(asked: string | null): Promise<State | { redirect: string }> {
  const active = (await all("sessions").catch(() => [])).filter(({ session }) => session.status === "active" && (!asked || session.plannedKey === asked)).sort((a, b) => b.session.editedAt.localeCompare(a.session.editedAt))[0];
  const key = asked ?? active?.session.plannedKey;
  const stored = key ? await get("bundles", key).catch(() => undefined) : undefined;
  if (active && stored?.owner === active.owner) return { phase: "ready", bundle: stored, record: active };
  if (!key) return active ? { phase: "ready", bundle: null, record: active } : { phase: "missing", signedOut: false };
  const { bundle, signedOut } = await loadBundle(key);
  if (active && (!bundle || bundle.owner === active.owner)) return { phase: "ready", bundle, record: active };
  if (!bundle) return { phase: "missing", signedOut };
  if (bundle.log && bundle.log.status !== "active") return { redirect: `/log/${bundle.log.id}` };
  const session = bundle.log ?? startSession(bundle, newId(), dayIn(bundle.timeZone), new Date().toISOString());
  const open = nextOpen(session, -1) ?? 0;
  return { phase: "ready", bundle, record: { id: session.id, owner: bundle.owner, session, dirty: false, at: open, rest: null } };
}

export function Player() {
  const asked = useSearchParams().get("key");
  const router = useRouter();
  const [state, setState] = useState<State>({ phase: "loading" });
  useEffect(() => {
    let live = true;
    openSession(asked).then(
      (result) => { if (live) { if ("redirect" in result) router.replace(result.redirect as "/today"); else setState(result); } },
      () => { if (live) setState({ phase: "missing", signedOut: false }); },
    );
    return () => { live = false; };
  }, [asked, router]);

  if (state.phase === "loading") return <PlayerLoading />;
  if (state.phase === "missing") {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md content-center px-6">
        <h1 className="text-heading">{state.signedOut ? "You're signed out" : "No workout to open"}</h1>
        <p className="mt-3 text-mute">{state.signedOut ? "Sign in to continue. Sets you already logged are safe on this phone." : "It isn't on this phone and couldn't be loaded. Check your connection, then try from Today."}</p>
        <Link href={state.signedOut ? "/sign-in" : "/today"} className="pill press mt-7">{state.signedOut ? "Sign in" : "Go to Today"}</Link>
      </main>
    );
  }
  return <Live key={state.record.id} bundle={state.bundle} start={state.record} />;
}

function Live({ bundle, start }: { bundle: Bundle | null; start: SessionRecord }) {
  const router = useRouter();
  const [record, setRecord] = useState(start);
  const [draft, setDraft] = useState<Pick<LoggedSet, "amount" | "loadKg"> | null>(null);
  const [sheet, setSheet] = useState<"list" | "how" | "swap" | "sets" | "rest" | "doubt">();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [swap, setSwap] = useState<Other>();
  const [note, setNote] = useState("");
  const [timing, setTiming] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const syncing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useAwake();
  useVisibleHeight();

  const { session, at, rest } = record;
  const units = bundle?.units ?? "METRIC";
  const exercise = session.exercises[at]!;
  const cards = new Map<string, ExerciseCard>((bundle?.exercises ?? []).flatMap((item) => [item, ...item.swaps]).map((card) => [card.exerciseId, card]));
  const card = cards.get(exercise.exerciseId);
  const swaps = bundle?.exercises.find((item) => item.exerciseId === exercise.exerciseId || item.swaps.some((other) => other.exerciseId === exercise.exerciseId))?.swaps.filter((item) => !session.exercises.some((other) => other.exerciseId === item.exerciseId)) ?? [];
  const now = useClock(rest !== null || timing !== null);
  const left = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const elapsed = timing === null ? 0 : Math.max(0, Math.round((now - timing) / 1000));
  const today = bundle ? dayIn(bundle.timeZone) : undefined;
  const suggested = suggestionFor(card, today);
  const label = loadLabel(exercise);
  const values = draft ?? suggestSet(exercise, card, today);
  const done = isDone(exercise);
  const open = nextOpen(session, at);
  const last = exercise.sets.at(-1);

  /** Every change is stored on the phone first, then sent. */
  const save = (next: Partial<SessionRecord>, changed?: Session) => {
    const updated: SessionRecord = { ...record, ...next, ...(changed && { session: { ...changed, editedAt: stampAfter(record.session.editedAt) }, dirty: true }) };
    setRecord(updated);
    const stored = updated.dirty || updated.session.exercises.some((item) => item.sets.length) ? put("sessions", updated).catch(() => setNote("This phone couldn't store the change. Stay online so it can sync.")) : Promise.resolve();
    clearTimeout(syncing.current);
    if (changed) syncing.current = setTimeout(() => void stored.then(syncWorkouts), 1200);
    return stored;
  };
  useEffect(() => {
    const send = () => void syncWorkouts();
    // The exercise on screen, the rest timer and what is on the drums stay as they are.
    const merge = (event: Event) => {
      const { from, session: both } = (event as CustomEvent<Merged>).detail;
      setRecord((old) => {
        if (old.id !== both.id || old.session.editedAt !== from) return old;
        const same = both.exercises.findIndex((item) => item.exerciseId === old.session.exercises[old.at]?.exerciseId);
        return { ...old, session: both, at: both.exercises[old.at]?.exerciseId === old.session.exercises[old.at]?.exerciseId ? old.at : Math.max(0, same) };
      });
    };
    window.addEventListener("online", send);
    window.addEventListener(MERGED, merge);
    return () => { window.removeEventListener("online", send); window.removeEventListener(MERGED, merge); };
  }, []);

  // Says when the rest is over. If the phone was locked past the end, the timer already shows it, so it stays quiet.
  const endsAt = rest?.endsAt;
  useEffect(() => {
    if (!endsAt || endsAt <= Date.now()) return;
    const timer = setTimeout(() => { if (Date.now() - endsAt < 1500) signal(); }, endsAt - Date.now());
    return () => clearTimeout(timer);
  }, [endsAt]);
  const target = values.amount;
  useEffect(() => {
    if (timing === null) return;
    const timer = setTimeout(signal, Math.max(0, timing + target * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [timing, target]);

  const leave = () => {
    router.push("/today");
    router.refresh();
  };
  const goTo = (index: number) => {
    setDraft(null);
    setTiming(null);
    setSheet(undefined);
    save({ at: index });
  };
  /** An unlikely number is asked about first. Nothing is logged until the person has answered. */
  const logSet = (amount: number) => {
    const numbers: Numbers = { amount, loadKg: exercise.loadType === "bodyweight" ? null : values.loadKg };
    const doubt = checkSet(numbers, { loadType: exercise.loadType, name: exercise.name, timed: exercise.timed, high: exercise.high, pattern: card?.pattern, usual: usualWith(card?.usual ?? null, exercise.sets), bodyKg: bundle?.bodyKg ?? null, unlogged: card?.unlogged });
    if (!doubt) return storeSet(numbers, false);
    setDraft(numbers);
    setTiming(null);
    setAsked({ numbers, doubt });
    setSheet("doubt");
  };
  const storeSet = ({ amount, loadKg }: Numbers, confirmed: boolean) => {
    const time = timeNow();
    prepareSound();
    navigator.vibrate?.(12);
    const next = addSet(session, at, { amount, loadKg, inReserve: null, doneAt: new Date(time).toISOString(), ...(confirmed && { confirmed }) });
    setDraft(null);
    setTiming(null);
    const over = nextOpen(next, at) === null;
    save({ rest: over || !exercise.restSec ? null : { endsAt: time + exercise.restSec * 1000, seconds: exercise.restSec } }, next);
  };
  const press = () => {
    if (timing !== null) return logSet(Math.max(1, Math.round((timeNow() - timing) / 1000)));
    if (done) return open === null ? setFinishing(true) : goTo(open);
    if (exercise.timed) {
      prepareSound();
      setTiming(timeNow());
      return save({ rest: null });
    }
    return logSet(Math.max(1, values.amount));
  };
  /** Saves, then says what came of it. Without anything to say it goes straight to Today. */
  const finish = async (notes: string): Promise<{ kept: boolean; result: Result } | null> => {
    clearTimeout(syncing.current);
    const time = new Date().toISOString();
    await save({ rest: null }, finishSession({ ...session, notes }, time));
    const { left: waiting } = await syncWorkouts();
    const records = newRecords(session.exercises, new Map([...cards].map(([id, { bests }]) => [id, bests ?? []])));
    if (waiting) return { kept: true, result: { records, checks: [], offers: [] } };
    // The server knows every other log. If it is slow, what this phone knows will do.
    const reply = await fetch(`/api/workouts/${record.id}/result`, { signal: AbortSignal.timeout(6000) }).then((response) => (response.ok ? (response.json() as Promise<Result>) : null)).catch(() => null);
    const result = reply ?? { records, checks: [], offers: [] };
    if (result.ranks?.length || result.records.length || result.checks.length || result.offers.length) return { kept: false, result };
    leave();
    return null;
  };
  const discard = async () => {
    clearTimeout(syncing.current);
    await remove("sessions", record.id);
    await fetch(`/api/workouts/${record.id}`, { method: "DELETE" }).catch(() => {});
    leave();
  };
  const applySwap = async (choice: Other, always: boolean) => {
    const from = exercise.exerciseId;
    const next = swapExercise(session, at, choice);
    setDraft(null);
    setSheet(undefined);
    setSwap(undefined);
    setNote("");
    await save({ at: exercise.sets.length ? at + 1 : at }, next);
    if (!always || !session.plannedKey) return;
    // Offline, the workout still changes; only the later weeks need a connection.
    const reply = await swapPlanned(session.plannedKey, from, choice.exerciseId, true).catch(() => null);
    setNote(reply?.ok ? "Your later workouts are updated too." : reply?.note ?? "Swapped for today. Your later workouts need a connection to change.");
  };

  if (finishing) return <FinishView session={session} units={units} onBack={() => setFinishing(false)} onSave={finish} onDiscard={discard} onDone={leave} />;

  const amountStep = exercise.timed ? 5 : 1;
  const heavy = values.loadKg !== null && toShown(values.loadKg, units) >= (units === "IMPERIAL" ? 40 : 20);
  const loadStep = units === "IMPERIAL" ? (heavy ? 5 : 2.5) : heavy ? 2.5 : 1;
  const lastSet = card?.last?.sets[exercise.sets.length] ?? card?.last?.sets.at(-1);
  const amountName = exercise.timed ? "seconds" : "reps";
  const setNumber = Math.min(exercise.sets.length + 1, exercise.targetSets);
  const describe = (set: Pick<LoggedSet, "amount" | "loadKg">) => `${set.loadKg !== null ? `${toShown(set.loadKg, units)} ${unitName(units)} × ` : ""}${set.amount}${exercise.timed ? " s" : set.loadKg !== null ? "" : set.amount === 1 ? " rep" : " reps"}`;
  const main = timing !== null ? `Stop at ${clockText(elapsed)}` : done ? (open === null ? "Finish workout" : `Next: ${session.exercises[open]!.name}`) : `${exercise.timed ? "Start" : "Finish"} set ${setNumber}`;
  const round = "press grid size-11 place-items-center rounded-full bg-card shadow-float";

  return (
    <main className="fixed inset-x-0 top-[var(--view-top,0px)] flex h-[var(--view-height,100dvh)] flex-col overflow-hidden pt-[env(safe-area-inset-top)] sideways:flex-row">
      <div className="relative flex min-h-0 grow flex-col sideways:basis-1/2">
        <div className="relative z-10 flex items-center justify-between gap-3 px-3.5 pt-3">
          <button type="button" onClick={() => setSheet("list")} className="press flex min-h-11 items-center gap-2.5 rounded-full px-2 text-note font-medium text-mute"><Icon name="list" className="size-5" />Exercise {at + 1} of {session.exercises.length}</button>
          <Link href="/today" aria-label="Leave workout, your sets are kept" className={round}><Icon name="close" className="size-5" /></Link>
        </div>
        <ExerciseVisual key={exercise.exerciseId} id={exercise.exerciseId} name={exercise.name} media={card?.media ?? []} primary={card?.primary ?? []} secondary={card?.secondary ?? []} className="mx-auto aspect-square min-h-0 w-auto max-w-full grow basis-0 touch-none" />
        <div className="absolute bottom-3 right-3.5 z-10 grid gap-2">
          {swaps.length > 0 && timing === null && <button type="button" onClick={() => setSheet("swap")} aria-label="Swap this exercise" className={round}><Icon name="swap" className="size-5" /></button>}
          {card && <button type="button" onClick={() => setSheet("how")} aria-label="How to do it" className={round}><Icon name="info" className="size-5" /></button>}
        </div>
      </div>

      <section className="player-panel mx-auto w-full max-w-lg shrink-0 rounded-t-[2.25rem] bg-card px-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-5 sm:rounded-[2.25rem] sideways:basis-1/2 sideways:overflow-y-auto sideways:rounded-none">
        <div className="flex items-start justify-between gap-3 px-2">
          <div>
            <h1 className="text-[1.625rem] leading-[1.04] tracking-[-0.045em]"><Swap id={exercise.exerciseId}>{exercise.name}</Swap></h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-note text-mute">{card && <DifficultyBadge tier={card.tier} />}{card && <span aria-hidden="true">·</span>}<span>{done ? `${exercise.sets.length} sets done` : `Set ${setNumber} of ${exercise.targetSets}`}</span></p>
          </div>
          <Fade open={!!rest} className="shrink-0">{rest && (
            <button type="button" onClick={() => setSheet("rest")} aria-label={left ? `Rest, ${left} seconds left. Change` : "Rest is over"} style={{ "--left": left / Math.max(rest.seconds, 1) } as React.CSSProperties}
              className="timer press flex h-11 shrink-0 items-center rounded-[1.375rem] px-4 text-lg font-semibold tabular-nums tracking-[-0.03em]">{left ? clockText(left) : "Ready"}</button>
          )}</Fade>
        </div>
        <p role="status" className="sr-only">{rest && !left ? "Rest is over" : ""}</p>

        <div className={`mt-3.5 grid gap-2.5 ${exercise.loadType === "bodyweight" ? "" : "grid-cols-2"}`}>
          {exercise.loadType !== "bodyweight" && (
            <Drum key={`load-${at}-${exercise.sets.length}`} label={exercise.loadType === "assist" ? "help" : "weight"} decimal most={units === "IMPERIAL" ? 2200 : 1000}
              value={values.loadKg === null ? null : toShown(values.loadKg, units)}
              onChange={(value) => setDraft({ ...values, loadKg: value === null ? null : toKg(value, units) })}
              step={(value, direction) => stepValue(value, direction, loadStep, card?.owned.map((kg) => toShown(kg, units)))}
              note={`${unitName(units)}${label ? `, ${label.short}` : exercise.loadType === "assist" ? " of help" : ""}${lastSet?.loadKg != null ? `, last\u00a0time\u00a0${toShown(lastSet.loadKg, units)}` : ""}`} />
          )}
          <Drum key={`amount-${at}-${exercise.sets.length}`} label={amountName} most={exercise.timed ? 7200 : 999} value={values.amount} onChange={(value) => setDraft({ ...values, amount: Math.max(0, value ?? 0) })}
            step={(value, direction) => stepValue(value, direction, amountStep)} note={`${amountName}${exercise.perSide ? " each side" : ""}${lastSet ? `, last\u00a0time\u00a0${lastSet.amount}` : ""}`} />
        </div>

        <Swap as="div" id={`${at}-${exercise.sets.length}`} className="my-2.5 flex min-h-11 items-center justify-between gap-2 px-2 text-note">
          {last ? (
            <>
              <button type="button" onClick={() => setSheet("sets")} className="press min-h-11 min-w-11 shrink-0 whitespace-nowrap text-left font-semibold tabular-nums underline decoration-hair underline-offset-4"><span className="sr-only">Change logged sets. Last: </span>{describe(last)}</button>
              <div role="group" aria-label="How did that set feel?" className="flex gap-1.5">
                {EFFORT.map(({ name, left: spare }) => (
                  <button key={name} type="button" aria-pressed={last.inReserve === spare} onClick={() => save({}, editSet(session, at, exercise.sets.length - 1, { inReserve: last.inReserve === spare ? null : spare }))}
                    className="press min-h-11 rounded-full bg-well px-2.5 font-medium min-[380px]:px-3.5 aria-pressed:bg-action aria-pressed:text-on-action">{name}</button>
                ))}
              </div>
            </>
          ) : <p className="w-full text-balance text-center text-mute">{suggested?.sets.length === 0 ? suggested.reason : <>{suggested && <>{suggested.reason} </>}{suggested ? "Range" : "Goal"} {exercise.low === exercise.high ? exercise.low : `${exercise.low} to ${exercise.high}`} {amountName}.{!suggested && <> {exercise.timed ? "Stop before your form slips." : `${effortText(exercise.inReserve)}.`}</>}</>}</p>}
        </Swap>
        <button type="button" onClick={press} className="pill press"><Swap id={timing !== null ? "timing" : main} className="truncate tabular-nums">{main}</Swap></button>
        <Message className="px-2 pt-2.5 text-center text-note text-mute">{note}</Message>
      </section>

      <Sheet open={sheet === "list"} onClose={() => setSheet(undefined)} title={session.title}>
        <ol>
          {session.exercises.map((item, index) => (
            <li key={index} className="border-b border-hair last:border-0">
              <button type="button" onClick={() => goTo(index)} aria-current={index === at ? "step" : undefined} className="press flex min-h-14 w-full items-center gap-3 py-2 text-left">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full text-note font-semibold tabular-nums ${isDone(item) ? "bg-action text-on-action" : "bg-well"}`}>{isDone(item) ? <Icon name="check" className="size-4" /> : index + 1}</span>
                <span className={`grow leading-snug ${index === at ? "font-semibold" : ""}`}>{item.name}</span>
                <span className="shrink-0 text-note tabular-nums text-mute">{item.sets.length} of {item.targetSets}<span className="sr-only"> sets</span></span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => { setSheet(undefined); setTiming(null); setFinishing(true); }} className="pill press mt-5">{open === null ? "Finish workout" : setsDone(session) ? "Finish early" : "Stop here"}</button>
      </Sheet>

      <Sheet open={sheet === "how"} onClose={() => setSheet(undefined)} title={exercise.name}>
        {card && (
          <div className="grid gap-4">
            <p>{card.instructions}</p>
            {label && <p className="font-semibold">{label.long}</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-note">
              <dt className="text-mute">Works</dt><dd>{muscleList(card.primary)}</dd>
              {card.secondary.length > 0 && <><dt className="text-mute">Helps</dt><dd>{muscleList(card.secondary)}</dd></>}
              <dt className="text-mute">Avoid</dt><dd>{card.mistakes.join(". ")}</dd>
            </dl>
            <p className="border-l-2 border-ink pl-4 text-note">Stop if you feel sharp pain. For chest pain or fainting, stop training and get medical help.</p>
            {(!card.media[0] || card.media[0].kind === "strip") && <AnatomyCredit />}
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === "swap"} onClose={() => { setSheet(undefined); setSwap(undefined); }} title={swap ? swap.name : `Instead of ${exercise.name.toLowerCase()}`}>
        <Swap as="div" id={swap?.exerciseId ?? ""}>{swap ? (
          <div className="grid gap-3">
            <div className="flex items-center gap-4"><ExerciseThumb media={swap.media[0]} primary={swap.primary} /><div><DifficultyBadge tier={swap.tier} /><p className="mt-1.5 text-note text-mute">{swap.reason}.</p></div></div>
            <p>{swap.instructions}</p>
            <button type="button" className="pill press mt-2" onClick={() => applySwap(swap, false)}>Use it today</button>
            {session.plannedKey && <button type="button" className="pill-quiet press" onClick={() => applySwap(swap, true)}>Use it from now on</button>}
            <button type="button" className="press min-h-11 font-semibold" onClick={() => setSwap(undefined)}>See other options</button>
          </div>
        ) : (
          <ul>
            {swaps.map((item) => (
              <li key={item.exerciseId} className="border-b border-hair last:border-0">
                <button type="button" onClick={() => setSwap(item)} className="press flex w-full items-center gap-4 py-3 text-left">
                  <ExerciseThumb media={item.media[0]} primary={item.primary} />
                  <span><span className="block font-semibold leading-snug">{item.name}</span><DifficultyBadge tier={item.tier} /><span className="mt-1 block text-note text-mute">{item.reason}</span></span>
                </button>
              </li>
            ))}
            <li className="pt-4"><Link href="/exercises/new" className="pill-quiet press w-full">Can&apos;t find it? Add it</Link></li>
          </ul>
        )}</Swap>
      </Sheet>

      <Sheet open={sheet === "sets"} onClose={() => setSheet(undefined)} title="Logged sets">
        <SetsEditor exercise={exercise} units={units} onEdit={(index, change) => save({}, editSet(session, at, index, change))} onRemove={(index) => { if (exercise.sets.length === 1) setSheet(undefined); void save({}, removeSet(session, at, index)); }} />
        {done && <button type="button" className="pill-quiet press mt-5 w-full" onClick={() => { setSheet(undefined); void save({}, { ...session, exercises: session.exercises.map((item, index) => (index === at ? { ...item, targetSets: Math.min(20, item.sets.length + 1) } : item)) }); }}>Do one more set</button>}
      </Sheet>

      <Sheet open={sheet === "doubt"} onClose={() => setSheet(undefined)} title="Check this set">
        {asked && <DoubtQuestion asked={asked} timed={exercise.timed} units={units} onAnswer={(numbers, confirmed) => { setSheet(undefined); storeSet(numbers, confirmed); }} />}
      </Sheet>

      <Sheet open={sheet === "rest"} onClose={() => setSheet(undefined)} title="Rest">
        {rest && (
          <>
            <p className="text-center text-display font-semibold tabular-nums tracking-[-0.05em]">{clockText(left)}</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {[-15, 30].map((seconds) => <button key={seconds} type="button" className="pill-quiet press" onClick={() => { const end = Math.max(timeNow(), rest.endsAt) + seconds * 1000; void save({ rest: { endsAt: end, seconds: Math.max(1, Math.round((end - timeNow()) / 1000), rest.seconds) } }); }}>{seconds > 0 ? `Add ${seconds} s` : `Take off ${-seconds} s`}</button>)}
            </div>
            <button type="button" className="pill press mt-2.5" onClick={() => { setSheet(undefined); void save({ rest: null }); }}>Skip rest</button>
          </>
        )}
      </Sheet>
    </main>
  );
}
