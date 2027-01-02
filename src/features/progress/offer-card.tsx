"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Message, Swap } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { DifficultyBadge } from "@/features/exercises/tier-badge";
import { undoPlanChange } from "@/features/plan/actions";
import { acceptOffer, declineOffer } from "./actions";
import type { Offer } from "./types";

const LOST = "That didn't work. Check your connection, then try again.";

/** Keeps the cards it started with. Accepting one changes the plan, and its card with Undo must not vanish with the old exercise. */
export function Offers({ offers }: { offers: Offer[] }) {
  const [kept] = useState(offers);
  return <div className="mt-4 grid gap-4 empty:hidden">{kept.map((offer) => <OfferCard key={`${offer.from}-${offer.to}`} offer={offer} />)}</div>;
}

/** A next step in the plan. It shows what goes and what comes, and nothing changes before the person says so. */
export function OfferCard({ offer }: { offer: Offer }) {
  const router = useRouter();
  const [state, setState] = useState<"open" | "applied" | "declined" | "undone">("open");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (work: () => Promise<{ ok: boolean; note: string }>, next: typeof state) => start(async () => {
    setError(null);
    const reply = await work().catch(() => null);
    if (!reply?.ok) return setError(reply?.note ?? LOST);
    setState(next);
    router.refresh();
  });
  const said = { applied: `From now on your plan has ${offer.toName.toLowerCase()}.`, declined: `Your plan stays as it is.`, undone: "Your plan is back to how it was." };
  return (
    <section aria-label={`${offer.direction === "harder" ? "A harder" : "An easier"} exercise`} className="card p-6">
      <h2 className="text-title">{offer.direction === "harder" ? "Ready for a harder one" : "An easier one may suit you"}</h2>
      <p className="mt-2 text-mute">{offer.reason}</p>
      <ol className="mt-5 grid grid-cols-[1.5rem_1fr] gap-x-3">
        <li className="contents"><span aria-hidden="true" className="mt-1.5 size-2.5 justify-self-center rounded-full shadow-[inset_0_0_0_2px_var(--bar-rest)]" /><span className="text-mute"><span className="block text-note">Now</span><span className="block font-semibold leading-snug">{offer.fromName}</span></span></li>
        <li aria-hidden="true" className="contents"><span className="my-1 h-5 w-0.5 justify-self-center rounded bg-(--bar-rest)" /><span /></li>
        <li className="contents"><span aria-hidden="true" className="mt-1.5 size-2.5 justify-self-center rounded-full bg-action" /><span><span className="block text-note text-mute">After</span><span className="block font-semibold leading-snug">{offer.toName}</span><span className="mt-0.5 block"><DifficultyBadge tier={offer.tier} /></span></span></li>
      </ol>
      <div role="status" className="mt-5">
        <Swap as="div" id={state}>
          {state === "open" ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-2.5">
              <button type="button" disabled={busy} aria-busy={busy} className="pill-quiet press aria-busy:opacity-60" onClick={() => run(() => acceptOffer(offer.from, offer.to), "applied")}>Apply</button>
              <button type="button" disabled={busy} className="pill-quiet press" onClick={() => run(() => declineOffer(offer.from, offer.to), "declined")}>Not now</button>
            </div>
          ) : (
            <p className="flex min-h-12 items-center justify-between gap-3"><span className="inline-flex items-center gap-2"><Icon name="check" className="size-5 shrink-0" />{said[state]}</span>
              {state === "applied" && <button type="button" disabled={busy} className="press min-h-11 min-w-11 shrink-0 font-semibold" onClick={() => run(undoPlanChange, "undone")}>Undo</button>}</p>
          )}
        </Swap>
      </div>
      <Message role="alert" className="pt-3 text-note text-danger">{error}</Message>
    </section>
  );
}
