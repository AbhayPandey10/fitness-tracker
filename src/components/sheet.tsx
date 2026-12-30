"use client";
import { useEffect, useId, useRef } from "react";
import { Icon } from "./icons";

/** Bottom sheet on phones, centred panel on wide screens. Native dialog, so focus and Escape are handled by the browser. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="sheet m-0 mx-auto mt-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[2.25rem] bg-card text-ink shadow-card backdrop:bg-black/45 sm:my-auto sm:rounded-card"
    >
      <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={id} className="pt-1.5 text-[1.625rem] leading-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="press grid size-11 shrink-0 place-items-center rounded-full bg-well"><Icon name="close" className="size-5" /></button>
        </div>
        {open && children}
      </div>
    </dialog>
  );
}
