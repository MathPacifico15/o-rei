import { useState } from 'react';
import type { CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, type SocialLife } from '@/game/social-life';
import { ageOnDate, applySocialRelationshipAction, createRelationshipState, relationshipActionBlock, relationshipActionLabels, relationshipActions, relationshipProgressHint, type RelationshipAction } from '@/game/relationships';
import { emptyFamilyLife, planChild, recordChildMemory, childAge } from '@/game/family-life';

export function LifePanel({ career, busy, onChange }: { career: CareerState; busy: boolean; onChange: (life: SocialLife, expense?: number) => void }) {
  const [message, setMessage] = useState('');
  const [childPage, setChildPage] = useState(0);
  const [archivePage, setArchivePage] = useState(0);
  const [contactPage, setContactPage] = useState(0);
  const date = career.datedSeason?.calendar.currentDate ?? career.lastCalendarDate ?? `${career.season}-01-01`;
  const seasonId = career.datedSeason?.calendar.season.id ?? `season:${career.season}`;
  const life = ensureSocialLife(career.socialLife, career.seed, seasonId, date);
  const playerBorn = `${Number(date.slice(0,4))-career.player.age}-01-01`;
  const relationships = life.relationships ?? createRelationshipState();
  const family = life.family ?? emptyFamilyLife();
  const fixedMatchOnBirthday = (born: string) => career.datedSeason?.calendar.editions.some((edition) =>
    edition.fixtures.some((fixture) => fixture.date === `${date.slice(0,4)}-${born.slice(5)}`
      && (fixture.homeId === career.player.clubId || fixture.awayId === career.player.clubId))) ?? false;
  const act = (personId: string, action: RelationshipAction) => {
    try {
      const person = life.people.find((entry) => entry.id === personId)!;
      const id = `life:${date}:${personId}:${relationships.processedActionIds.length}`;
      const result = applySocialRelationshipAction(relationships, action, { date, playerBorn, person, actionId: id, seed: career.seed, seasonId,
        ceremonyCost: action === 'casar' ? 5_000 : 0, wallet: career.balance });
      onChange({ ...life, relationships: result.state }, result.cost);
      setMessage(`${person.givenName} · ${relationshipActionLabels[action]}. Vínculo atualizado.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ação indisponível'); }
  };
  const plan = (kind: 'adoption'|'gestation', partnerId?: string) => {
    try {
      const partner = life.people.find((person) => person.id === partnerId);
      const next = planChild(family, { actionId: `family:${date}:${family.plans.length}`, careerSeed: career.seed,
        seasonId, date, kind, playerId: career.player.id, playerAge: career.player.age,
        partnerId, partnerAge: partner ? ageOnDate(partner.born, date) : undefined });
      onChange({ ...life, family: next }); setMessage(`Planejamento registrado. Data prevista: ${next.plans.at(-1)!.dueAt}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Planejamento indisponível'); }
  };
  return <details className="inline-event social-controls"><summary>VIDA · PESSOAS E FAMÍLIA</summary>
    <p>Atividades são opcionais. Ficar em casa e seguir a carreira também é uma escolha completa.</p>
    {busy && <p role="status">Pause o calendário ou conclua a cena atual para alterar seus vínculos e planos familiares.</p>}
    {life.people.length > 4 && <nav aria-label="Páginas dos contatos">
      <button type="button" disabled={contactPage === 0} onClick={() => setContactPage((page) => page - 1)}>Pessoas anteriores</button>
      <span>Página {contactPage + 1} de {Math.ceil(life.people.length / 4)}</span>
      <button type="button" disabled={(contactPage + 1) * 4 >= life.people.length} onClick={() => setContactPage((page) => page + 1)}>Próximas pessoas</button>
    </nav>}
    {life.people.slice(contactPage * 4, contactPage * 4 + 4).map((person) => { const relation = relationships.items.find((item) => item.npcId === person.id && item.stage !== 'ex');
      return <article key={person.id}><h3>{person.givenName} {person.surname}</h3>
        <p>{person.occupation} · {socialClue(person.preference)}</p>
        <p>{relation?.stage ?? 'amizade'} · Afinidade {relation?.affinity ?? person.affinity}/100 · Confiança {relation?.trust ?? person.trust}/100</p>
        <p>{person.history.length} cenas da carreira · {relation?.encounterMonths.length ?? 0} meses com encontros</p>
        <fieldset disabled={busy}>
        {relationshipProgressHint(relationships, person, date, playerBorn) && <p>{relationshipProgressHint(relationships, person, date, playerBorn)}</p>}
        {relationshipActions(relationships, person, date, playerBorn).map((action) => {
          const blocked = relationshipActionBlock(relationships, action, person.id, career.balance, 5_000);
          const breaksAgreement = ['ficar','namorar'].includes(action) && relationships.items.some((item) => item.npcId !== person.id && item.exclusive && item.stage !== 'ex');
          return <button type="button" key={action} disabled={Boolean(blocked)} onClick={() => act(person.id, action)}>
            {relationshipActionLabels[action]}{blocked ? ` · ${blocked}` : breaksAgreement ? ' · quebra acordo exclusivo vigente' : ''}
          </button>;
        })}
        {career.player.age >= 18 && ageOnDate(person.born, date) >= 18 && relation && ['namoro','noivado','casamento'].includes(relation.stage) &&
          <button type="button" onClick={() => plan('gestation', person.id)}>Planejar família · nove meses</button>}
        </fieldset>
      </article>; })}
    {!!relationships.items.length && <details><summary>Histórico dos vínculos</summary>
      {relationships.items.filter((item) => item.stage !== 'ex').slice(0, 3).map((item) => <p key={item.id}>{life.people.find((person) => person.id === item.npcId)?.givenName ?? item.npcId}
        {' · '}{item.stage} · desde {item.since} · {item.history.length} marcos</p>)}
      {relationships.items.filter((item) => item.stage === 'ex').slice(archivePage * 4, archivePage * 4 + 4).map((item) =>
        <p key={item.id}>{life.people.find((person) => person.id === item.npcId)?.givenName ?? item.npcId} · vínculo encerrado · {item.history.length} marcos preservados</p>)}
      {relationships.items.filter((item) => item.stage === 'ex').length > 4 && <nav aria-label="Páginas dos vínculos anteriores">
        <button type="button" disabled={archivePage === 0} onClick={() => setArchivePage((page) => page - 1)}>Anteriores</button>
        <span>Página {archivePage + 1}</span>
        <button type="button" disabled={(archivePage + 1) * 4 >= relationships.items.filter((item) => item.stage === 'ex').length}
          onClick={() => setArchivePage((page) => page + 1)}>Próximos</button></nav>}
    </details>}
    {career.player.age >= 18 && <button type="button" disabled={busy} onClick={() => plan('adoption')}>Planejar adoção · 6 a 12 meses</button>}
    {family.children.length > 4 && <nav aria-label="Páginas da família">
      <button type="button" disabled={childPage === 0} onClick={() => setChildPage((page) => page - 1)}>Crianças anteriores</button>
      <span>Página {childPage + 1} de {Math.ceil(family.children.length / 4)}</span>
      <button type="button" disabled={(childPage + 1) * 4 >= family.children.length} onClick={() => setChildPage((page) => page + 1)}>Próximas crianças</button>
    </nav>}
    {family.children.slice(childPage * 4, childPage * 4 + 4).map((child) => <article key={child.id}><h3>{child.name}</h3>
      <p>{childAge(child.born, date)} anos · presença {child.presence}/100 · {child.residence === 'shared' ? 'residência compartilhada' : child.residence === 'withPlayer' ? 'reside com o atleta' : 'reside com outro responsável'}</p>
      {date.slice(5,7) === child.born.slice(5,7) && !family.processedActionIds.includes(`birthday:${date.slice(0,4)}:${child.id}`) &&
        <fieldset disabled={busy}><p>Aniversário neste mês. Escolha como estar presente:</p>
          {fixedMatchOnBirthday(child.born) && <p>Há partida marcada no aniversário. A visita nesse dia não está disponível; você pode ligar ou comemorar depois.</p>}
          {([['Fazer uma chamada de vídeo',2],['Comemorar depois do jogo',4],['Visitar pessoalmente',6],['Avisar que não poderá comparecer',-4]] as const).map(([label,delta]) =>
            <button key={label} type="button" disabled={label === 'Visitar pessoalmente' && fixedMatchOnBirthday(child.born)} onClick={() => { try { const next = recordChildMemory(family, {
              actionId: `birthday:${date.slice(0,4)}:${child.id}`, childId: child.id, date, label, presenceDelta: delta });
              onChange({ ...life, family: next }); setMessage(`${label}: presença ${delta >= 0 ? '+' : ''}${delta}.`); }
              catch (error) { setMessage(error instanceof Error ? error.message : 'Escolha indisponível'); } }}>{label}</button>)}</fieldset>}
      <button type="button" disabled={busy} onClick={() => { try { const next = recordChildMemory(family, { actionId: `family-memory:${date}:${child.id}`,
        childId: child.id, date, label: 'Tempo juntos', presenceDelta: 5 }); onChange({ ...life, family: next }); setMessage('Memória registrada.'); }
        catch (error) { setMessage(error instanceof Error ? error.message : 'Memória indisponível'); } }}>Registrar tempo juntos</button>
    </article>)}
    {family.plans.filter((item) => item.status === 'pending').map((item) => <p key={item.id}>Família em construção · previsão {item.dueAt}</p>)}
    {message && <p role="status">{message}</p>}
  </details>;
}
