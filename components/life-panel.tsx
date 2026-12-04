import { useMemo, useState, type ReactNode } from 'react';
import type { CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, type SocialLife } from '@/game/social-life';
import {
  ageOnDate, applySocialRelationshipAction, createRelationshipState, relationshipActionBlock,
  relationshipActionLabels, relationshipActions, relationshipProgressHint, wouldBreakAgreement, type RelationshipAction,
} from '@/game/relationships';
import { emptyFamilyLife, planChild, recordChildMemory, childAge } from '@/game/family-life';
import { OutingPanel, type WalletAction } from './career-leisure';
import { CareerDate, CareerList } from './career-panel-parts';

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
  onChange: (life: SocialLife, expense?: number) => void;
  wellbeing?: ReactNode;
  media?: ReactNode;
}) {
  const [message, setMessage] = useState('');
  const date = career.datedSeason?.calendar.currentDate ?? career.lastCalendarDate ?? `${career.season}-01-01`;
  const seasonId = career.datedSeason?.calendar.season.id ?? `season:${career.season}`;
  const life = useMemo(() => ensureSocialLife(career.socialLife, career.seed, seasonId, date), [career.socialLife, career.seed, seasonId, date]);
  const playerBorn = `${Number(date.slice(0, 4)) - career.player.age}-01-01`;
  const relationships = life.relationships ?? createRelationshipState();
  const family = life.family ?? emptyFamilyLife();
  const familyPlans = family.plans.filter((item) => item.status === 'pending');
  const fixedMatchOnBirthday = (born: string) => career.datedSeason?.calendar.editions.some((edition) =>
    edition.fixtures.some((fixture) => fixture.date === `${date.slice(0, 4)}-${born.slice(5)}`
      && (fixture.homeId === career.player.clubId || fixture.awayId === career.player.clubId))) ?? false;

  const act = (personId: string, action: RelationshipAction) => {
    try {
      const person = life.people.find((entry) => entry.id === personId)!;
      const id = `life:${date}:${personId}:${relationships.processedActionIds.length}`;
      const result = applySocialRelationshipAction(relationships, action, { date, playerBorn, person, actionId: id, seed: career.seed, seasonId,
        ceremonyCost: action === 'casar' ? 5_000 : 0, wallet: career.balance, gentle: career.contentIntensity === 'gentle' });
      onChange({ ...life, relationships: result.state }, result.cost);
      setMessage(`${person.givenName} · Vínculo atualizado.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ação indisponível.'); }
  };
  const plan = (kind: 'adoption' | 'gestation', partnerId?: string) => {
    try {
      const partner = life.people.find((person) => person.id === partnerId);
      const next = planChild(family, { actionId: `family:${date}:${family.plans.length}`, careerSeed: career.seed,
        seasonId, date, kind, playerId: career.player.id, playerAge: career.player.age,
        partnerId, partnerAge: partner ? ageOnDate(partner.born, date) : undefined });
      onChange({ ...life, family: next });
      setMessage(`Planejamento registrado. Data prevista: ${next.plans.at(-1)!.dueAt}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Planejamento indisponível.'); }
  };
  const saveMemory = (childId: string, label: string, presenceDelta: number, birthday: boolean) => {
    try {
      const actionId = birthday ? `birthday:${date.slice(0, 4)}:${childId}` : `family-memory:${date}:${childId}`;
      const next = recordChildMemory(family, { actionId, childId, date, label, presenceDelta });
      onChange({ ...life, family: next });
      setMessage('Memória registrada.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Memória indisponível.'); }
  };

  return <section className="ore-panel ore-life" aria-label="Vida">
    <header className="ore-panel-header">
      <div><h1>Vida</h1><p>Pessoas e lembranças fora de campo.</p></div>
      <CareerDate date={date} />
    </header>
    {busy && <p className="ore-notice" role="status">Pause o calendário ou conclua a cena atual para alterar vínculos e planos familiares.</p>}
    {message && <p className="ore-notice" role="status">{message}</p>}
    {wellbeing}
    <section className="ore-section" aria-label="Pessoas e vínculos">
      <h2>Pessoas</h2>
      <CareerList items={life.people} label="Páginas de contatos" empty="Ainda não há contatos registrados." pageSize={4}
        render={(person) => {
          const relation = relationships.items.find((item) => item.npcId === person.id && item.stage !== 'ex');
          const hint = relationshipProgressHint(relationships, person, date, playerBorn);
          const actions = relationshipActions(relationships, person, date, playerBorn)
            .filter((action) => career.contentIntensity !== 'gentle' || !wouldBreakAgreement(relationships, action, person.id));
          return <article className="ore-record" key={person.id}>
            <div className="ore-record-heading">
              <div><h3>{person.givenName} {person.surname}</h3><p>{person.occupation} · {socialClue(person.preference)}</p></div>
              <span className="ore-tag">{relation?.stage ?? 'Amizade'}</span>
            </div>
            <dl className="ore-metrics ore-metrics-compact">
              <div><dt>Afinidade</dt><dd>{relation?.affinity ?? person.affinity}/100</dd></div>
              <div><dt>Confiança</dt><dd>{relation?.trust ?? person.trust}/100</dd></div>
              <div><dt>Cenas</dt><dd>{person.history.length}</dd></div>
            </dl>
            {relation && <p>Desde <CareerDate date={relation.since} /> · {relation.exclusive ? 'Acordo exclusivo' : 'Sem exclusividade'}</p>}
            <details>
              <summary>Memórias e ações</summary>
              <CareerList label={`Memórias de ${person.givenName}`} items={person.history.slice().reverse()} pageSize={4}
                empty="As cenas que vocês compartilharem aparecem aqui."
                render={(entry) => <p key={entry.eventId}><CareerDate date={entry.date} /> · {entry.choice}</p>} />
              {hint && <p>{hint}</p>}
              {!!actions.length && <fieldset className="ore-actions" disabled={busy} aria-label={`Ações com ${person.givenName}`}>
                {actions.map((action) => {
                  const blocked = relationshipActionBlock(relationships, action, person.id, career.balance, 5_000);
                  const breaksAgreement = wouldBreakAgreement(relationships, action, person.id);
                  return <button type="button" key={action} disabled={Boolean(blocked)} onClick={() => act(person.id, action)}>
                    {relationshipActionLabels[action]}{blocked ? ` · ${blocked}` : breaksAgreement ? ' · quebra acordo exclusivo vigente' : ''}
                  </button>;
                })}
                {career.player.age >= 18 && ageOnDate(person.born, date) >= 18 && relation
                  && ['namoro', 'noivado', 'casamento'].includes(relation.stage)
                  && <button type="button" onClick={() => plan('gestation', person.id)}>Planejar família · nove meses</button>}
              </fieldset>}
            </details>
          </article>;
        }} />
      <details>
        <summary>Histórico dos vínculos <span>{relationships.items.length}</span></summary>
        <CareerList label="Páginas de vínculos" items={relationships.items} empty="Ainda não há vínculos registrados."
          render={(relation) => {
            const person = life.people.find((item) => item.id === relation.npcId);
            return <article className="ore-record" key={relation.id}>
              <h3>{person ? `${person.givenName} ${person.surname}` : 'Pessoa sem registro de contato'}</h3>
              <p>{relation.stage === 'ex' ? 'Vínculo encerrado' : relation.stage} · desde <CareerDate date={relation.stageSince} /> · {relation.exclusive ? 'Acordo exclusivo' : 'Sem exclusividade'}</p>
              <details><summary>Marcos <span>{relation.history.length}</span></summary>
                <CareerList label="Páginas de marcos" empty="Nenhum marco registrado." pageSize={4} items={relation.history.slice().reverse()}
                  render={(entry) => <p key={entry.id}><CareerDate date={entry.date} /> · {entry.note}</p>} />
              </details>
            </article>;
          }} />
      </details>
    </section>
    <section className="ore-section" aria-label="Família">
      <h2>Família</h2>
      <CareerList label="Páginas da família" items={family.children} pageSize={4}
        empty={familyPlans.length ? 'As memórias da família aparecerão após a chegada.' : 'Nenhum filho ou planejamento registrado.'}
        render={(child) => {
          const birthday = date.slice(5, 7) === child.born.slice(5, 7) && !family.processedActionIds.includes(`birthday:${date.slice(0, 4)}:${child.id}`);
          const hasMatch = birthday && fixedMatchOnBirthday(child.born);
          return <article className="ore-record" key={child.id}>
            <h3>{child.name}</h3><p>{childAge(child.born, date)} anos · {residences[child.residence]} · Presença {child.presence}/100</p>
            <details>
              <summary>Memórias <span>{child.memories.length}</span></summary>
              <CareerList label={`Memórias de ${child.name}`} items={child.memories.slice().reverse()} empty="Nenhuma memória registrada."
                render={(entry) => <p key={entry.id}><CareerDate date={entry.date} /> · {entry.label}</p>} />
            </details>
            {birthday && <fieldset className="ore-actions" disabled={busy}>
              <legend>Aniversário neste mês</legend>
              {hasMatch && <p>Há uma partida no aniversário. Você pode ligar ou comemorar depois do jogo.</p>}
              {birthdays.map(([label, delta]) => <button key={label} type="button" disabled={label === 'Visitar pessoalmente' && hasMatch}
                onClick={() => saveMemory(child.id, label, delta, true)}>{label}</button>)}
            </fieldset>}
            <button type="button" disabled={busy || family.processedActionIds.includes(`family-memory:${date}:${child.id}`)}
              onClick={() => saveMemory(child.id, 'Tempo juntos', 5, false)}>Registrar tempo juntos</button>
          </article>;
        }} />
      {familyPlans.length > 0 && <CareerList label="Páginas dos planos familiares" items={familyPlans} empty=""
        render={(item) => <p key={item.id}>Chegada prevista em <CareerDate date={item.dueAt} /> · {item.kind === 'adoption' ? 'Adoção' : 'Família em construção'}</p>} />}
      {career.player.age >= 18 && <button type="button" disabled={busy} onClick={() => plan('adoption')}>Planejar adoção</button>}
    </section>
    <OutingPanel career={career} busy={busy} walletBusy={walletBusy} onAction={onWalletAction} />
    {media}
  </section>;
}
