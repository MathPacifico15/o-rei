import { useMemo, useState, type ReactNode } from 'react';
import type { CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, type SocialLife } from '@/game/social-life';
import {
  ageOnDate, applySocialRelationshipAction, createRelationshipState, relationshipActionBlock,
  relationshipActionLabels, relationshipActions, relationshipProgressHint, wouldBreakAgreement, type RelationshipAction,
} from '@/game/relationships';
import { emptyFamilyLife, planChild, recordChildMemory, childAge, familyRecurringCosts } from '@/game/family-life';
import { OutingPanel, type WalletAction } from './career-leisure';
import { CareerDate, CareerList } from './career-panel-parts';
import { DecisionConfirmation } from './decision-confirmation';
import { NarrativeHistoryEntry, NarrativePerson, narrativeDateOrder } from './narrative-person';
import { walletMoney } from '@/game/wallet';

const birthdays = [
  ['Fazer uma chamada de vídeo', 2], ['Comemorar depois do jogo', 4],
  ['Visitar pessoalmente', 6], ['Avisar que não poderá comparecer', -4],
] as const;

const residences = {
  shared: 'Residência compartilhada',
  withPlayer: 'Mora com o atleta',
  withOther: 'Mora com outro responsável',
};

export function LifePanel({ career, busy, walletBusy, onWalletAction, onChange, wellbeing, media }: {
  career: CareerState;
  busy: boolean;
  walletBusy: boolean;
  onWalletAction: WalletAction;
  onChange: (life: SocialLife, expense?: number) => Promise<void>;
  wellbeing?: ReactNode;
  media?: ReactNode;
}) {
  const [message, setMessage] = useState('');
  const [ending, setEnding] = useState<string>();
  const report = (error: unknown) => setMessage(error instanceof Error ? error.message : 'Ação indisponível.');
  const date = career.datedSeason?.calendar.currentDate ?? career.lastCalendarDate ?? `${career.season}-01-01`;
  const seasonId = career.datedSeason?.calendar.season.id ?? `season:${career.season}`;
  const life = useMemo(() => ensureSocialLife(career.socialLife, career.seed, seasonId, date), [career.socialLife, career.seed, seasonId, date]);
  const playerBorn = `${Number(date.slice(0, 4)) - career.player.age}-01-01`;
  const relationships = life.relationships ?? createRelationshipState();
  const family = life.family ?? emptyFamilyLife();
  const familyPlans = family.plans.filter((item) => item.status === 'pending');
  const familyCosts = familyRecurringCosts(family, career.contract.monthlySalary, date);
  const responsible = (id: string) => {
    const person = life.people.find(item => item.id === id);
    return id === career.player.id ? 'Você' : person ? person.givenName + ' ' + person.surname : 'Responsável sem registro de contato';
  };
  const endingPerson = life.people.find(item => item.id === ending);
  const fixedMatchOnBirthday = (born: string) => career.datedSeason?.calendar.editions.some((edition) =>
    edition.fixtures.some((fixture) => fixture.date === `${date.slice(0, 4)}-${born.slice(5)}`
      && (fixture.homeId === career.player.clubId || fixture.awayId === career.player.clubId))) ?? false;

  const act = async (personId: string, action: RelationshipAction) => {
    const person = life.people.find(entry => entry.id === personId);
    if (!person) throw Error('Contato indisponível.');
    const id = `life:${date}:${personId}:${relationships.processedActionIds.length}`;
    const result = applySocialRelationshipAction(relationships, action, { date, playerBorn, person, actionId: id, seed: career.seed, seasonId,
      ceremonyCost: action === 'casar' ? 5_000 : 0, wallet: career.balance, gentle: career.contentIntensity === 'gentle' });
    await onChange({ ...life, relationships: result.state }, result.cost);
    setMessage(action === 'terminar' ? 'Vínculo encerrado com ' + person.givenName + '.' : person.givenName + ' · Vínculo atualizado.');
  };
  const plan = async (kind: 'adoption' | 'gestation', partnerId?: string) => {
    const partner = life.people.find(person => person.id === partnerId);
    const next = planChild(family, { actionId: `family:${date}:${family.plans.length}`, careerSeed: career.seed,
      seasonId, date, kind, playerId: career.player.id, playerAge: career.player.age,
      partnerId, partnerAge: partner ? ageOnDate(partner.born, date) : undefined });
    await onChange({ ...life, family: next });
    setMessage('Planejamento registrado.');
  };
  const saveMemory = async (childId: string, label: string, presenceDelta: number, birthday: boolean) => {
    const actionId = birthday ? `birthday:${date.slice(0, 4)}:${childId}` : `family-memory:${date}:${childId}`;
    const next = recordChildMemory(family, { actionId, childId, date, label, presenceDelta });
    await onChange({ ...life, family: next });
    setMessage('Memória registrada.');
  };

  return <section className="ore-panel ore-life" aria-label="Vida">
    <header className="ore-panel-header">
      <div><h1>Vida</h1><p>Pessoas e lembranças fora de campo.</p></div>
      <CareerDate date={date} />
    </header>
    {busy && <p className="narrative-status" role="status">Pause o calendário ou conclua a cena atual para alterar vínculos e planos familiares.</p>}
    {message && <p className="narrative-status" role="status">{message}</p>}
    <nav className="narrative-person-nav" aria-label="Áreas da vida">
      <a href="#vida-pessoas">Pessoas</a><a href="#vida-familia">Família</a>
      {wellbeing && <a href="#vida-bem-estar">Bem-estar</a>}{media && <a href="#vida-imprensa">Imprensa</a>}
    </nav>
    <section className="ore-section narrative-section" id="vida-pessoas" aria-label="Pessoas e vínculos">
      <h2>Pessoas</h2>
      <CareerList items={life.people} label="Páginas de contatos" empty="Ainda não há contatos registrados." pageSize={4}
        render={(person) => {
          const relation = relationships.items.find((item) => item.npcId === person.id && item.stage !== 'ex');
          const hint = relationshipProgressHint(relationships, person, date, playerBorn);
          const actions = relationshipActions(relationships, person, date, playerBorn)
            .filter((action) => career.contentIntensity !== 'gentle' || !wouldBreakAgreement(relationships, action, person.id));
          const selectedActions = [
            { name: 'Amizade', items: actions.filter(action => action === 'encontro') },
            { name: 'Romance', items: actions.filter(action => ['ficar', 'namorar', 'noivar', 'casar'].includes(action)) },
            { name: 'Acordos e vínculo', items: actions.filter(action => ['acordo-exclusivo', 'acordo-aberto', 'pausar', 'retomar', 'terminar'].includes(action)) },
          ];
          return <article className="ore-record narrative-record" key={person.id} data-person-id={person.id}>
            <NarrativePerson person={person} relationship={relation} />
            <dl className="ore-metrics ore-metrics-compact">
              <div><dt>Afinidade</dt><dd>{relation?.affinity ?? person.affinity}/100</dd></div>
              <div><dt>Confiança</dt><dd>{relation?.trust ?? person.trust}/100</dd></div>
              <div><dt>Cenas</dt><dd>{person.history.length}</dd></div>
            </dl>
            {relation && <p>Vínculo desde <CareerDate date={relation.since} />. {relation.exclusive ? 'Acordo exclusivo.' : 'Sem acordo de exclusividade.'}</p>}
            <details>
              <summary>Memórias e ações</summary>
              <CareerList label={`Memórias de ${person.givenName}`} items={narrativeDateOrder(person.history)} pageSize={4}
                empty="As cenas que vocês compartilharem aparecem aqui."
                render={(entry) => <NarrativeHistoryEntry key={entry.eventId} id={entry.eventId} date={entry.date}>
                  {entry.choice}<small>{entry.success ? 'Interação bem recebida' : 'Preferência não correspondida'}</small>
                </NarrativeHistoryEntry>} />
              {hint && <p>{hint}</p>}
              {selectedActions.filter(group => group.items.length).map(group => (
                <fieldset key={group.name} className="narrative-action-group" disabled={busy} aria-label={group.name + ' com ' + person.givenName}>
                  <legend>{group.name}</legend>
                  {group.items.map(action => {
                    const blocked = relationshipActionBlock(relationships, action, person.id, career.balance, 5_000);
                    const breaksAgreement = wouldBreakAgreement(relationships, action, person.id);
                    return <button type="button" key={action} disabled={Boolean(blocked)}
                      onClick={() => action === 'terminar' ? setEnding(person.id) : void act(person.id, action).catch(report)}>
                      {relationshipActionLabels[action]}
                      {(blocked || breaksAgreement) && <small>{blocked ?? 'Quebra um acordo exclusivo vigente.'}</small>}
                    </button>;
                  })}
                </fieldset>
              ))}
              {career.player.age >= 18 && ageOnDate(person.born, date) >= 18 && relation
                && ['namoro', 'noivado', 'casamento'].includes(relation.stage) && (
                <fieldset className="narrative-action-group" disabled={busy}>
                  <legend>Família</legend>
                  <button type="button" onClick={() => void plan('gestation', person.id).catch(report)}>Planejar família · nove meses</button>
                </fieldset>
              )}
            </details>
          </article>;
        }} />
      <details>
        <summary>Histórico dos vínculos <span>{relationships.items.length}</span></summary>
        <CareerList label="Páginas de vínculos" items={[...relationships.items].reverse().sort((a, b) => b.stageSince.localeCompare(a.stageSince))} empty="Ainda não há vínculos registrados."
          render={(relation) => {
            const person = life.people.find((item) => item.id === relation.npcId);
            return <article className="ore-record narrative-record" key={relation.id} data-relationship-id={relation.id} data-person-id={relation.npcId}>
              <NarrativePerson person={person} relationship={relation} />
              <p>{relation.stage === 'ex' ? 'Encerrado em' : 'Estado atual desde'} <CareerDate date={relation.stageSince}/>
                {relation.stage !== 'ex' && (relation.exclusive ? ' · Acordo exclusivo' : ' · Sem acordo de exclusividade')}</p>
              <details><summary>Marcos <span>{relation.history.length}</span></summary>
                <CareerList label="Páginas de marcos" empty="Nenhum marco registrado." pageSize={4} items={narrativeDateOrder(relation.history)}
                  render={(entry) => <NarrativeHistoryEntry key={entry.id} id={entry.id} date={entry.date}>
                    {entry.note === entry.action && entry.action in relationshipActionLabels ? relationshipActionLabels[entry.action as RelationshipAction] : entry.note}
                  </NarrativeHistoryEntry>} />
              </details>
            </article>;
          }} />
      </details>
    </section>
    <section className="ore-section narrative-section" id="vida-familia" aria-label="Família">
      <h2>Família</h2>
      <CareerList label="Páginas da família" items={family.children} pageSize={4}
        empty={familyPlans.length ? 'As memórias da família aparecerão após a chegada.' : 'Nenhum filho ou planejamento registrado.'}
        render={(child) => {
          const birthday = date.slice(5, 7) === child.born.slice(5, 7) && !family.processedActionIds.includes(`birthday:${date.slice(0, 4)}:${child.id}`);
          const hasMatch = birthday && fixedMatchOnBirthday(child.born);
          const cost = familyCosts.find(item => item.id === `family:child:${child.id}:${child.residence}`);
          return <article className="ore-record narrative-record" key={child.id} data-child-id={child.id}>
            <h3>{child.name}</h3><p>{childAge(child.born, date)} anos · {residences[child.residence]} · Presença {child.presence}/100</p>
            <p>Responsáveis · {child.responsibleIds.length ? child.responsibleIds.map(responsible).join(' · ') : 'Registro indisponível'}</p>
            {cost && <p>Custo mensal estimado · <strong>{walletMoney(cost.amount)}</strong></p>}
            <details>
              <summary>Memórias <span>{child.memories.length}</span></summary>
              <CareerList label={`Memórias de ${child.name}`} items={narrativeDateOrder(child.memories)} empty="Nenhuma memória registrada."
                render={(entry) => <NarrativeHistoryEntry key={entry.id} date={entry.date} id={entry.id}>{entry.label}</NarrativeHistoryEntry>} />
            </details>
            {birthday && <fieldset className="ore-actions" disabled={busy}>
              <legend>Aniversário neste mês</legend>
              {hasMatch && <p>Há uma partida no aniversário. Você pode ligar ou comemorar depois do jogo.</p>}
              {birthdays.map(([label, delta]) => <button key={label} type="button" disabled={label === 'Visitar pessoalmente' && hasMatch}
                onClick={() => void saveMemory(child.id, label, delta, true).catch(report)}>{label}</button>)}
            </fieldset>}
            <button type="button" disabled={busy || family.processedActionIds.includes(`family-memory:${date}:${child.id}`)}
              onClick={() => void saveMemory(child.id, 'Tempo juntos', 5, false).catch(report)}>Registrar tempo juntos</button>
          </article>;
        }} />
      {familyPlans.length > 0 && <CareerList label="Páginas dos planos familiares" items={familyPlans} empty=""
        render={(item) => <p key={item.id} data-plan-id={item.id}>Chegada prevista em <CareerDate date={item.dueAt} /> · {item.kind === 'adoption' ? 'Adoção' : 'Família em construção'}</p>} />}
      {career.player.age >= 18 && <button type="button" disabled={busy} onClick={() => void plan('adoption').catch(report)}>Planejar adoção</button>}
    </section>
    <OutingPanel career={career} busy={busy} walletBusy={walletBusy} onAction={onWalletAction} />
    {wellbeing && <div className="narrative-section" id="vida-bem-estar">{wellbeing}</div>}
    {media && <div className="narrative-section" id="vida-imprensa">{media}</div>}
    {endingPerson && <DecisionConfirmation title={'Encerrar vínculo com ' + endingPerson.givenName}
      confirmLabel="Confirmar encerramento" onClose={() => setEnding(undefined)}
      disabledReason={busy && !walletBusy ? 'Pause o calendário ou conclua a cena atual.' : undefined}
      onConfirm={() => act(endingPerson.id, 'terminar')}>
      <p>O término fica no histórico. Os registros de filhos e responsáveis continuam na área Família.</p>
    </DecisionConfirmation>}
  </section>;
}
