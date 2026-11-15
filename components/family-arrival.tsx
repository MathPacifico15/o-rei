import { useState } from 'react';
import type { FamilyPlan } from '@/game/family-life';

export function FamilyArrival({ plan, onArrive }: { plan: FamilyPlan; onArrive: (name: string) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  return <section className="inline-event" aria-label="Chegada à família">
    <small>VIDA · FAMÍLIA · {plan.dueAt}</small><h3>Um novo capítulo chegou</h3>
    <p>{plan.kind === 'adoption' ? 'O período de adoção anunciado terminou.' : 'Os nove meses de planejamento chegaram ao fim.'} Escolha o nome da criança.</p>
    <label htmlFor={`child-name-${plan.id}`}>Nome, de 1 a 24 caracteres</label>
    <input id={`child-name-${plan.id}`} value={name} maxLength={24} onChange={(event) => setName(event.target.value)} />
    <button type="button" onClick={() => { try { onArrive(name); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Nome inválido'); } }}>Registrar chegada</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
