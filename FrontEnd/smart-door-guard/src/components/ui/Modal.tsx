"use client";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/** Accessible dialog on the native <dialog> element: focus trap, Esc to close, bottom sheet on mobile. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto w-full max-w-none rounded-t-3xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-bg/70 backdrop:backdrop-blur-sm open:animate-rise md:m-auto md:max-w-md md:rounded-3xl"
    >
      <div className="flex items-center justify-between px-6 pt-6">
        <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
        <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg">
          <X className="size-5" />
        </button>
      </div>
      <div className="px-6 pb-6 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{open && children}</div>
    </dialog>
  );
}
