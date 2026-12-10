"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./decision-confirmation.css";

export function DecisionConfirmation({ title, children, disabledReason, confirmLabel, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  disabledReason?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected && !previous.matches(":disabled")) previous.focus();
      else document.getElementById("career-content")?.focus({ preventScroll: true });
    };
  }, []);

  async function submit() {
    if (lock.current || disabledReason) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível confirmar.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="ore-confirmation" aria-labelledby={id} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!lock.current) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); void submit(); }}>
      <h2 id={id}>{title}</h2>
      {children}
      {disabledReason && <p role="status" className="ore-confirmation__reason">{disabledReason}</p>}
      {error && <p role="alert" className="ore-confirmation__reason">{error}</p>}
      <footer>
        <button type="button" autoFocus disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="ore-confirmation__submit" disabled={busy || Boolean(disabledReason)}>
          {busy ? "Salvando…" : confirmLabel}
        </button>
      </footer>
    </form>
  </dialog>;
}
