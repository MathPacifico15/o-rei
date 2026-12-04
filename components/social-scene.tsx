import { useState } from 'react';
import type { CareerEvent, CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, socialScenePlan, type SocialPerson } from '@/game/social-life';
import { ageOnDate, applyRelationshipAction, createRelationshipState, recordSocialExchange, relationshipActionBlock,
  relationshipActionLabels, relationshipActions, relationshipProgressHint, wouldBreakAgreement, type RelationshipAction } from '@/game/relationships';
import type { FamilyPlan } from '@/game/family-life';

export function SocialScene({ career, event, onChoose }: { career: CareerState; event: CareerEvent;
  onChoose: (index: number, answer: SocialPerson['preference'] | 'solo', relationshipAction?: RelationshipAction,
    familyKind?: FamilyPlan['kind'], personId?: string) => void }) {
  const dated = career.datedSeason;
  const planned = dated?.eventPlan.find((item) => item.id === event.id);
  const life = ensureSocialLife(career.socialLife, career.seed, dated?.calendar.season.id ?? `season:${career.season}`, planned?.date ?? `${career.season}-04-30`);
  const [personId, setPersonId] = useState(event.npcId ?? life.people[0]?.id ?? '');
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
  const adult = career.player.age >= 18 && ageOnDate(person.born, date) >= 18;
  const current = life.relationships ?? createRelationshipState();
  const relationships = answer ? recordSocialExchange(current, person.id, answer === person.preference) : current;
  const friendshipOnly = event.contentFlags?.includes('friendship-only');
  const relationshipOptions = relationshipActions(relationships, person, date, playerBorn).filter((action) =>
    career.contentIntensity !== 'gentle' || !wouldBreakAgreement(relationships, action, person.id));
  const hint = relationshipProgressHint(relationships, person, date, playerBorn);
  const blocked = (action: RelationshipAction) => relationshipActionBlock(relationships, action, person.id, career.balance, 5_000);
  const selected = relationshipAction && relationshipOptions.includes(relationshipAction) && !blocked(relationshipAction)
    ? relationshipAction : undefined;
  const afterChoice = selected ? applyRelationshipAction(relationships, selected, {
    date, playerBorn, person, actionId: `relationship:${event.id}`, wallet: career.balance, ceremonyCost: 5_000,
  }).state : relationships;
  const canPlanTogether = adult && afterChoice.items.some((item) => item.npcId === person.id
    && ['namoro', 'noivado', 'casamento'].includes(item.stage));
  const resetPlans = () => { setRelationshipAction(''); setFamilyKind(''); };
  return <section className="inline-event social-controls" aria-label="Cena social jogável">
    <small>VIDA · {friendshipOnly ? 'AMIZADE' : plan.kind.toUpperCase()}</small><h3>{event.templateId ? event.title : plan.title}</h3>
    {!event.templateId && <p>{plan.setup}</p>}
    {!event.npcId && <><label htmlFor={`social-person-${event.id}`}>Com quem passar a folga?</label>
    <select id={`social-person-${event.id}`} value={person.id} onChange={(e) => { setPersonId(e.target.value); setAnswer(null); setRelationshipAction(''); setFamilyKind(''); }}>
      {life.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.givenName} {entry.surname}</option>)}
    </select></>}
    <h4>{person.givenName} {person.surname}</h4>
    <p>{person.occupation} · {socialClue(person.preference)}</p>
    <p>{event.copy}</p>
    {choice !== 2 && <fieldset><legend>{plan.prompt}</legend>
      {options.map((option) => <button type="button" key={option.id} aria-pressed={answer === option.id}
        onClick={() => { setAnswer(option.id); resetPlans(); }}>{option.text}</button>)}
    </fieldset>}
    {choice !== 2 && answer && <p role="status">{answer === person.preference ? 'Você encontrou um assunto em comum.' : 'O assunto não encaixou; a conversa pode continuar.'}</p>}
    <label htmlFor={`social-choice-${event.id}`}>Como passar o restante da folga?</label>
    <select id={`social-choice-${event.id}`} value={choice} onChange={(e) => { setChoice(Number(e.target.value)); resetPlans(); }}>
      {event.choices.map((item, index) => <option key={index} value={index}>{item.label}</option>)}
    </select>
    {choice !== 2 && !answer && <p>Escolha um assunto para continuar a conversa ou opte por descansar.</p>}
    {choice !== 2 && answer && !friendshipOnly && <><label htmlFor={`social-relationship-${event.id}`}>Vínculo com {person.givenName} (opcional)</label>
    {hint && <p>{hint}</p>}
    <select id={`social-relationship-${event.id}`} value={selected ?? ''} onChange={(e) => {
      setRelationshipAction(e.target.value as RelationshipAction | ''); setFamilyKind('');
    }}>
      <option value="">Manter o vínculo atual</option>
      {relationshipOptions.map((action) => {
        const reason = blocked(action);
        const breaksAgreement = wouldBreakAgreement(relationships, action, person.id);
        return <option value={action} key={action} disabled={Boolean(reason)}>
          {relationshipActionLabels[action]}{reason ? ` · ${reason}` : breaksAgreement ? ' · quebra acordo exclusivo vigente' : ''}
        </option>;
      })}
    </select>
    {career.player.age >= 18 && <><label htmlFor={`social-family-${event.id}`}>Projeto familiar (opcional)</label>
      <select id={`social-family-${event.id}`} value={familyKind} onChange={(e) => setFamilyKind(e.target.value as FamilyPlan['kind'] | '')}>
        <option value="">Sem planejamento agora</option><option value="adoption">Planejar adoção, prazo de 6 a 12 meses</option>
        {canPlanTogether
          && <option value="gestation">Planejar gestação narrativa, nove meses</option>}
      </select></>}</>}
    <button type="button" disabled={choice !== 2 && !answer} onClick={() =>
      onChoose(choice, choice === 2 ? 'solo' : answer!, choice === 2 ? undefined : selected,
        choice === 2 || (familyKind === 'gestation' && !canPlanTogether) ? undefined : familyKind || undefined, person.id)}>Concluir cena</button>
  </section>;
}
