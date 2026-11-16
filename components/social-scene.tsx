import { useState } from 'react';
import type { CareerEvent, CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, socialScenePlan, type SocialPerson } from '@/game/social-life';
import { ageOnDate, createRelationshipState, relationshipActions, type RelationshipAction } from '@/game/relationships';
import type { FamilyPlan } from '@/game/family-life';

export function SocialScene({ career, event, onChoose }: { career: CareerState; event: CareerEvent;
  onChoose: (index: number, answer: SocialPerson['preference'] | 'solo', relationshipAction?: RelationshipAction,
    familyKind?: FamilyPlan['kind'], personId?: string) => void }) {
  const dated = career.datedSeason;
  const planned = dated?.eventPlan.find((item) => item.id === event.id);
  const life = ensureSocialLife(career.socialLife, career.seed, dated?.calendar.season.id ?? `season:${career.season}`, planned?.date ?? `${career.season}-04-30`);
  const [personId, setPersonId] = useState(life.people[0]?.id ?? '');
  const person = life.people.find((item) => item.id === personId) ?? life.people[0];
  const [answer, setAnswer] = useState<SocialPerson['preference'] | null>(null);
  const [choice, setChoice] = useState(0);
  const [relationshipAction, setRelationshipAction] = useState<RelationshipAction | ''>('');
  const [familyKind, setFamilyKind] = useState<FamilyPlan['kind'] | ''>('');
  if (!person) return null;
  const plan = socialScenePlan(career.seed, dated?.calendar.season.id ?? `season:${career.season}`, event.id);
  const options: Array<{ id: SocialPerson['preference']; text: string }> = [
    { id: 'conversa', text: 'Puxar uma conversa tranquila' },
    { id: 'futebol', text: 'Falar da partida de bairro' },
    { id: 'musica', text: 'Ouvir música juntos' },
  ];
  const date = planned?.date ?? `${career.season}-04-30`;
  const playerBorn = `${Number(date.slice(0, 4))-career.player.age}-01-01`;
  const relationshipOptions = relationshipActions(life.relationships ?? createRelationshipState(), person, date, playerBorn);
  const adult = career.player.age >= 18 && ageOnDate(person.born, date) >= 18;
  return <section className="inline-event" aria-label="Cena social jogável">
    <small>VIDA · {plan.kind.toUpperCase()}</small><h3>{plan.title}</h3>
    <p>{plan.setup}</p>
    <label htmlFor={`social-person-${event.id}`}>Com quem passar a folga?</label>
    <select id={`social-person-${event.id}`} value={person.id} onChange={(e) => { setPersonId(e.target.value); setAnswer(null); setRelationshipAction(''); setFamilyKind(''); }}>
      {life.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.givenName} {entry.surname}</option>)}
    </select>
    <h4>{person.givenName} {person.surname}</h4>
    <p>{person.occupation} · {socialClue(person.preference)}</p>
    <p>{event.copy}</p>
    {choice !== 2 && <fieldset><legend>{plan.prompt}</legend>
      {options.map((option) => <button type="button" key={option.id} aria-pressed={answer === option.id}
        onClick={() => setAnswer(option.id)}>{option.text}</button>)}
    </fieldset>}
    {choice !== 2 && answer && <p role="status">{answer === person.preference ? 'Você encontrou um assunto em comum.' : 'O assunto não encaixou; a conversa pode continuar.'}</p>}
    <label htmlFor={`social-choice-${event.id}`}>Como passar o restante da folga?</label>
    <select id={`social-choice-${event.id}`} value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
      {event.choices.map((item, index) => <option key={index} value={index}>{item.label}</option>)}
    </select>
    {choice !== 2 && <><label htmlFor={`social-relationship-${event.id}`}>Vínculo com {person.givenName} (opcional)</label>
    <select id={`social-relationship-${event.id}`} value={relationshipAction} onChange={(e) => setRelationshipAction(e.target.value as RelationshipAction | '')}>
      <option value="">Manter o vínculo atual</option>
      {relationshipOptions.map((action) => <option value={action} key={action}>{action === 'casar' ? 'Casar · cerimônia simples US$ 5.000' : action}</option>)}
    </select>
    {adult && <><label htmlFor={`social-family-${event.id}`}>Projeto familiar (opcional)</label>
      <select id={`social-family-${event.id}`} value={familyKind} onChange={(e) => setFamilyKind(e.target.value as FamilyPlan['kind'] | '')}>
        <option value="">Sem planejamento agora</option><option value="adoption">Planejar adoção, prazo de 6 a 12 meses</option>
        {life.relationships?.items.some((item) => item.npcId === person.id && ['namoro','noivado','casamento'].includes(item.stage))
          && <option value="gestation">Planejar gestação narrativa, nove meses</option>}
      </select></>}</>}
    <button type="button" disabled={choice !== 2 && !answer} onClick={() =>
      onChoose(choice, choice === 2 ? 'solo' : answer!, choice === 2 ? undefined : relationshipAction || undefined,
        choice === 2 ? undefined : familyKind || undefined, person.id)}>Concluir cena</button>
  </section>;
}
