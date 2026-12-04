import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import './career-panels.css';

const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'UTC' });

export function CareerDate({ date }: { date: string }) {
  return <time dateTime={date}>{fullDate.format(new Date(`${date}T00:00:00Z`))}</time>;
}

export function CareerPanelDialog({ children, name, onClose, busy }: {
  children: ReactNode; name: string; onClose: () => void; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const surface = dialog.current;
    surface?.showModal();
    return () => surface?.close();
  }, []);
  return <dialog ref={dialog} className="ore-panel-dialog" aria-label={name}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    {children}
  </dialog>;
}

export function CareerList<T>({ items, empty, label, pageSize = 6, render }: {
  items: readonly T[];
  empty: string;
  label: string;
  pageSize?: number;
  render: (item: T) => ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const id = useId();
  if (!items.length) return <p className="ore-empty">{empty}</p>;
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.min(index, pages - 1);
  return <>
    <div className="ore-list" id={id}>{items.slice(page * pageSize, (page + 1) * pageSize).map(render)}</div>
    {pages > 1 && <nav aria-label={label} className="ore-pager">
      <button type="button" aria-controls={id} disabled={page === 0} onClick={() => setIndex(page - 1)}>Anterior</button>
      <span aria-live="polite">{page + 1} de {pages}</span>
      <button type="button" aria-controls={id} disabled={page + 1 === pages} onClick={() => setIndex(page + 1)}>Próxima</button>
    </nav>}
  </>;
}
