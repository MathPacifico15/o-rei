import { useRef, useState } from 'react';
import type { CareerEvent, CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, socialScenePlan, type SocialPerson } from '@/game/social-life';
import { ageOnDate, applyRelationshipAction, createRelationshipState, recordSocialExchange, relationshipActionBlock,
  relationshipActionLabels, relationshipActions, relationshipProgressHint, wouldBreakAgreement, type RelationshipAction } from '@/game/relationships';
import type { FamilyPlan } from '@/game/family-life';
import { CareerDate } from './career-panel-parts';
import { NarrativePerson } from './narrative-person';

export function SocialScene({ career, event, onChoose }: { career: CareerState; event: CareerEvent;
  onChoose: (index: number, answer: SocialPerson['preference'] | 'solo', relationshipAction?: RelationshipAction,
    familyKind?: FamilyPlan['kind'], personId?: string) => Promise<void> }) {
  const dated = career.datedSeason;
  const planned = dated?.eventPlan.find((item) => item.id === event.id);
  const life = ensureSocialLife(career.socialLife, career.seed, dated?.calendar.season.id ?? `season:${career.season}`, planned?.date ?? `${career.season}-04-30`);
  const contactKey = 'o-rei-social-contact:' + career.player.id + ':' + career.season + ':' + event.id;
  const [personId, setPersonId] = useState(() => {
    if (event.npcId) return event.npcId;
    try { return sessionStorage.getItem(contactKey) ?? life.people[0]?.id ?? ''; }
    catch { return life.people[0]?.id ?? ''; }
  });
  const person = life.people.find(item => item.id === personId) ?? (event.npcId ? undefined : life.people[0]);
  const submitLock = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [answer, setAnswer] = useState<SocialPerson['preference'] | null>(null);
  const [choice, setChoice] = useState(0);
  const [relationshipAction, setRelationshipAction] = useState<RelationshipAction | ''>('');
  const [familyKind, setFamilyKind] = useState<FamilyPlan['kind'] | ''>('');
  if (!person) return <section className="inline-event narrative-scene" aria-label="Cena social jogável" data-event-id={event.id}>
    <h3>{event.title}</h3><p role="status">O contato desta cena está indisponível neste save.</p>
  </section>;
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
  const currentRelationship = current.items.find(item => item.npcId === person.id && item.stage !== 'ex');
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
  async function submit() {
    if (!person || submitLock.current || (choice !== 2 && !answer)) return;
    submitLock.current = true;
    setSubmitting(true);
    setError(undefined);
    try {
      await onChoose(choice, choice === 2 ? 'solo' : answer!, choice === 2 ? undefined : selected,
        choice === 2 || (familyKind === 'gestation' && !canPlanTogether) ? undefined : familyKind || undefined, person.id);
      try { sessionStorage.removeItem(contactKey); } catch { /* The decision was already saved. */ }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a cena.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return <section className="inline-event social-controls narrative-scene" aria-label="Cena social jogável"
    data-event-id={event.id} data-person-id={person.id} aria-busy={submitting}>
    <small>Vida · {friendshipOnly ? 'Amizade' : plan.kind} · <CareerDate date={date}/></small>
    <h3>{event.templateId ? event.title : plan.title}</h3>
    <div className="narrative-scene__card">
      <NarrativePerson person={person} relationship={currentRelationship}/>
      {!event.templateId && <p>{plan.setup}</p>}
      <p>{event.copy}</p>
      {choice !== 2 && <p>{socialClue(person.preference)}</p>}
    </div>
    {!event.npcId && <>
      <label htmlFor={'social-person-' + event.id}>Com quem passar a folga?</label>
      <select id={'social-person-' + event.id} value={person.id} disabled={submitting} onChange={e => {
        const next = e.target.value;
        setPersonId(next); setAnswer(null); resetPlans(); setError(undefined);
        try { sessionStorage.setItem(contactKey, next); } catch { /* No local UI state is required to play. */ }
      }}>
        {life.people.map(entry => <option key={entry.id} value={entry.id}>{entry.givenName} {entry.surname}</option>)}
      </select>
    </>}
    {choice !== 2 && <fieldset disabled={submitting}><legend>{plan.prompt}</legend>
      {options.map((option) => <button type="button" key={option.id} aria-pressed={answer === option.id}
        onClick={() => { setAnswer(option.id); resetPlans(); }}>{option.text}</button>)}
    </fieldset>}
    {choice !== 2 && answer && <p role="status">{answer === person.preference ? 'Você encontrou um assunto em comum.' : 'O assunto não encaixou; a conversa pode continuar.'}</p>}
    <label htmlFor={`social-choice-${event.id}`}>Como passar o restante da folga?</label>
    <select id={`social-choice-${event.id}`} value={choice} disabled={submitting} onChange={(e) => { setChoice(Number(e.target.value)); resetPlans(); }}>
      {event.choices.map((item, index) => <option key={index} value={index}>{item.label}</option>)}
    </select>
    {event.choices[choice] && <p className="narrative-scene__chosen">Selecionado: {event.choices[choice].label}</p>}
    {choice !== 2 && !answer && <p>Escolha um assunto para continuar a conversa ou opte por descansar.</p>}
    {choice !== 2 && answer && !friendshipOnly && <><label htmlFor={`social-relationship-${event.id}`}>Vínculo com {person.givenName} (opcional)</label>
    {hint && <p>{hint}</p>}
    <select id={`social-relationship-${event.id}`} value={selected ?? ''} disabled={submitting} onChange={(e) => {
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
      <select id={`social-family-${event.id}`} value={familyKind} disabled={submitting} onChange={(e) => setFamilyKind(e.target.value as FamilyPlan['kind'] | '')}>
        <option value="">Sem planejamento agora</option><option value="adoption">Planejar adoção, prazo de 6 a 12 meses</option>
        {canPlanTogether
          && <option value="gestation">Planejar gestação narrativa, nove meses</option>}
      </select></>}</>}
    {error && <p className="narrative-request-error" role="alert">{error}</p>}
    <button type="button" className="narrative-submit" disabled={submitting || (choice !== 2 && !answer)} onClick={() => void submit()}>
      {submitting ? 'Salvando cena…' : 'Concluir cena'}
    </button>
  </section>;
}
