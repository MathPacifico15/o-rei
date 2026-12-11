import { useId, useRef, useState } from 'react';
import type { FamilyPlan } from '@/game/family-life';
import { CareerDate } from './career-panel-parts';
import './narrative-ui.css';

export function FamilyArrival({ plan, onArrive, busy }: { plan: FamilyPlan; onArrive: (name: string) => Promise<void>; busy: boolean }) {
  const id = useId();
  const lock = useRef(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const adoption = plan.kind === 'adoption';

  async function submit() {
    if (busy || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setError('');
    try { await onArrive(name); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a chegada.'); }
    finally { lock.current = false; setSubmitting(false); }
  }

  return <section className="inline-event ore-family-arrival" aria-label="Chegada à família" data-plan-id={plan.id} aria-busy={submitting}>
    <small>Vida · Família · <CareerDate date={plan.dueAt}/></small>
    <h3>{adoption ? 'Chegada por adoção' : 'Chegada à família'}</h3>
    <p>Planejamento registrado em <CareerDate date={plan.startedAt}/>. Escolha o nome da criança para registrar a chegada.</p>
    <form noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label htmlFor={id}>Nome, de 1 a 24 caracteres</label>
      <input id={id} value={name} maxLength={24} disabled={submitting}
        aria-invalid={Boolean(error)} aria-describedby={error ? id + '-error' : undefined}
        onChange={event => { setName(event.target.value); setError(''); }} />
      {error && <p id={id + '-error'} className="narrative-request-error" role="alert">{error}</p>}
      <button type="submit" className="narrative-submit" disabled={busy || submitting || !name.trim()}>
        {submitting ? 'Salvando chegada…' : 'Registrar chegada'}
      </button>
    </form>
  </section>;
}
