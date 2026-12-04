import { useState } from 'react';
import { personalityTraits } from '@/game/mental-public';
import { careerMentalDate } from '@/game/career-mental';
import { childAge } from '@/game/family-life';
import { bestClubIdolatry, legacyHonours, sportingRankingScore } from '@/game/legacy-record';
import { careerStints, groupedTitles } from '@/game/career-history';
import { clubs } from '@/game/catalog';
import { legacy } from '@/game/engine';
import { computeOvr } from '@/game/overall';
import type { CareerState } from '@/game/types';
import { AvatarPreview } from './avatar-preview';
import { CareerDate, CareerList, CareerPanelDialog } from './career-panel-parts';

const clubName = (id: string) => clubs.find((club) => club.id === id)?.name ?? id;
const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const tabs = ['Esporte', 'Pessoal', 'Público'] as const;

function titleSummary(titles: string[]) {
  return groupedTitles(titles).map(([title, count]) => `${count}× ${title}`).join(' · ');
}

function retrospectiveStints(career: CareerState) {
  const dated = career.history.flatMap((row) => (row.stintPerformance ?? []).map((stint) => ({
    ...stint, end: stint.end ?? row.calendarEndDate ?? String(row.season),
    titles: (row.trophies ?? []).filter((cup) => cup.scope === 'club' && cup.winnerId === stint.clubId
      && cup.date >= stint.start && (!stint.end || cup.date < stint.end)).map((cup) => cup.name),
  })));
  return [...careerStints(career.history.filter((row) => !row.stintPerformance)), ...dated];
}

function legacyChildren(career: CareerState) {
  const date = career.retirement?.date ?? careerMentalDate(career);
  return (career.socialLife?.family?.children ?? []).filter((child) => child.born <= date)
    .map((child) => ({ ...child, age: childAge(child.born, date) }));
}

function downloadSummary(career: CareerState, includeChildren: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const lines: Array<{ text: string; gold: boolean }> = [];
  ctx.font = '24px Arial';
  const add = (text: string, gold = false) => {
    let current = '';
    for (const word of text.split(' ')) {
      if (ctx.measureText(word).width > 900) {
        if (current) lines.push({ text: current, gold });
        current = '';
        for (const char of word) {
          if (ctx.measureText(current + char).width > 900) {
            lines.push({ text: current, gold });
            current = '';
          }
          current += char;
        }
        continue;
      }
      if (ctx.measureText(`${current} ${word}`).width > 900) {
        lines.push({ text: current, gold });
        current = word;
      } else current += `${current ? ' ' : ''}${word}`;
    }
    lines.push({ text: current, gold });
  };
  const { player, socialLife, nationalTeam, mentalPublic } = career;
  add('O REI · ARQUIVO DE CARREIRA', true);
  add(player.name);
  add(`OVR ${computeOvr(player)} · Glória ${legacy(player).score}/1000`, true);
  add(`${player.games} jogos · ${player.position === 'GOL' ? `${player.cleanSheets} jogos sem sofrer gols · ${player.saves} defesas` : `${player.goals} gols · ${player.assists} assistências`}`);
  for (const stint of retrospectiveStints(career)) {
    add('');
    add(`${clubName(stint.clubId)} · ${stint.start}–${stint.end}`, true);
    add(`${stint.games} J · ${stint.goals} G · ${stint.assists} A · ${stint.titles.length} títulos`);
    add(`Idolatria atual: ${player.clubIdolatry[stint.clubId] ?? 0}/100`);
    add(titleSummary(stint.titles) || 'Sem títulos nesta passagem.');
  }
  const youth = career.onboarding?.youth;
  if (youth) {
    add('');
    add(`Base · ${youth.youthSeasons} temporadas · promoção aos ${youth.promotionAge} anos`, true);
    add(`${youth.youthGoals} gols juvenis · ${youth.trophies.length} títulos juvenis · peneira ${youth.score}/100`);
  }
  add('');
  add(`Seleção · ${player.nationality}`, true);
  add(`${nationalTeam.games} jogos · ${nationalTeam.goals} gols · ${nationalTeam.assists} assistências`);
  add(titleSummary(nationalTeam.titles) || 'Sem títulos pela seleção.');
  add('');
  add('Vida fora de campo', true);
  for (const person of socialLife?.people ?? []) add(`${person.givenName} ${person.surname} · ${person.history.length} encontros`);
  if (includeChildren) {
    for (const child of legacyChildren(career)) add(`${child.name} · ${child.age} anos · ${child.memories.length} memórias`);
  }
  add('');
  add('Títulos e prêmios', true);
  for (const honour of legacyHonours(career)) add(`${honour.season} · ${honour.name}`);
  add('');
  add('Imagem pública', true);
  add(`Fama ${integer.format(player.fame)}/100`);
  if (mentalPublic) add(`${integer.format(mentalPublic.followers)} seguidores · Confiança pública ${integer.format(mentalPublic.publicTrust)}/100`);
  canvas.height = 100 + lines.length * 38;
  ctx.fillStyle = '#101821';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '24px Arial';
  lines.forEach((line, index) => {
    ctx.fillStyle = line.gold ? '#e4bd72' : '#edf3fa';
    ctx.fillText(line.text, 48, 60 + index * 38);
  });
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'o-rei-carreira.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

function SportsLegacy({ career }: { career: CareerState }) {
  const { player, nationalTeam } = career;
  const youth = career.onboarding?.youth;
  const honours = Object.entries(player.clubIdolatry).reduce(
    (milestones, [id, value]) => ({ ...milestones, [id]: Math.max(milestones[id] ?? 0, value) }), { ...career.clubMilestones });
  const stints = retrospectiveStints(career);
  const stats = [
    [computeOvr(player), 'Overall'], [`${legacy(player).score}/1000`, 'Glória'], [player.games, 'Jogos de clube'],
    [player.position === 'GOL' ? player.cleanSheets : player.goals, player.position === 'GOL' ? 'Jogos sem sofrer gols' : 'Gols'],
    [player.position === 'GOL' ? player.saves : player.assists, player.position === 'GOL' ? 'Defesas' : 'Assistências'],
    [player.titles.length + nationalTeam.titles.length, 'Títulos profissionais'],
  ];
  return <>
    <section className="ore-section" aria-label="Resumo esportivo">
      <h2>Trajetória esportiva</h2>
      <dl className="ore-metrics">{stats.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    <section className="ore-section" aria-label="Galeria de títulos e prêmios">
      <h2>Títulos e prêmios</h2>
      <CareerList items={legacyHonours(career).reverse()} label="Páginas da galeria" empty="Nenhum título ou prêmio registrado."
        render={(item) => <article className="ore-record" key={item.id}>
          <h3>{item.name}</h3><p>{item.scope === 'award' ? 'Prêmio individual' : item.scope === 'national' ? 'Seleção' : 'Clube'} · {item.season}
            {'date' in item && <> · <CareerDate date={String(item.date)} /></>}</p>
        </article>} />
    </section>
    <section className="ore-section">
      <h2>Marcas da carreira</h2>
      <p>OVR atual {computeOvr(player)} · Maior OVR registrado {career.highestOvr ?? computeOvr(player)}</p>
      <p>Maior idolatria {integer.format(bestClubIdolatry(career))}/100 · Mérito esportivo (fórmula 2) {integer.format(sportingRankingScore(career))}</p>
    </section>
    <section className="ore-section" aria-label="Passagens pelos clubes">
      <h2>Clubes</h2>
      <CareerList items={stints} label="Páginas de passagens" empty="As passagens aparecem ao concluir uma temporada."
        render={(stint) => <article className="ore-record" key={`${stint.clubId}:${stint.start}:${stint.end}`}>
          <div className="ore-record-heading"><h3>{clubName(stint.clubId)}</h3><span>{stint.start}–{stint.end}</span></div>
          <p>Idolatria atual {integer.format(player.clubIdolatry[stint.clubId] ?? 0)}/100</p>
          <p>{stint.games} jogos · {player.position === 'GOL' ? `${stint.cleanSheets} jogos sem sofrer gols` : `${stint.goals} gols · ${stint.assists} assistências`}</p>
          <p className={stint.titles.length ? 'ore-achievement' : undefined}>{titleSummary(stint.titles) || 'Sem títulos nesta passagem.'}</p>
        </article>} />
    </section>
    <section className="ore-section" aria-label="Homenagens">
      <h2>Homenagens</h2>
      <CareerList label="Páginas de homenagens" items={Object.entries(honours).filter(([, value]) => value >= 80).sort((a, b) => b[1] - a[1])}
        empty="Nenhuma homenagem de clube conquistada."
        render={([id, value]) => <p className="ore-achievement" key={id}>{value >= 95 ? 'Estátua de lenda' : 'Homenagem de ídolo'} · {clubName(id)}</p>} />
    </section>
    <section className="ore-section" aria-label="Seleção">
      <h2>Seleção · {player.nationality}</h2>
      <p>{nationalTeam.games} jogos · {nationalTeam.goals} gols · {nationalTeam.assists} assistências</p>
      <p className={nationalTeam.titles.length ? 'ore-achievement' : undefined}>{titleSummary(nationalTeam.titles) || 'Sem títulos pela seleção.'}</p>
    </section>
    {youth && <section className="ore-section" aria-label="Formação na base">
      <h2>Formação na base</h2>
      <p>{youth.youthSeasons} temporadas · Promoção aos {youth.promotionAge} anos · Peneira {youth.score}/100</p>
      <p>{youth.youthGoals} gols juvenis · {youth.trophies.length} títulos juvenis</p>
      <CareerList label="Páginas de títulos juvenis" items={youth.trophies} empty="Nenhum título juvenil."
        render={(item) => <p key={item.id} className="ore-achievement">{item.title}</p>} />
    </section>}
  </>;
}

function PersonalLegacy({ career }: { career: CareerState }) {
  const { socialLife } = career;
  return <>
    <section className="ore-section" aria-label="Pessoas">
      <h2>Pessoas</h2>
      <CareerList items={socialLife?.people ?? []} label="Páginas de pessoas" empty="Nenhum encontro registrado na carreira."
        render={(person) => {
          const relationship = socialLife?.relationships?.items.findLast((item) => item.npcId === person.id);
          return <article className="ore-record" key={person.id}>
            <h3>{person.givenName} {person.surname}</h3>
            <p>{relationship?.stage === 'ex' ? 'Vínculo encerrado' : relationship?.stage ?? 'Amizade'} · {person.history.length} memórias</p>
            {relationship && <p>Desde <CareerDate date={relationship.since} /> · {relationship.exclusive ? 'Acordo exclusivo' : 'Sem exclusividade'}</p>}
            <details><summary>Memórias</summary>
              <CareerList label={`Memórias de ${person.givenName}`} items={person.history.slice().reverse()} empty="Nenhuma memória compartilhada."
                render={(entry) => <p key={entry.eventId}><CareerDate date={entry.date} /> · {entry.choice}</p>} />
            </details>
          </article>;
        }} />
    </section>
    <section className="ore-section" aria-label="Família">
      <h2>Família</h2>
      <CareerList items={legacyChildren(career)} label="Páginas de família" empty="Sem filhos registrados. A trajetória pessoal pode seguir outros caminhos."
        render={(child) => <article className="ore-record" key={child.id}>
          <h3>{child.name}</h3><p>{child.age} anos · Presença {child.presence}/100 · {child.memories.length} memórias</p>
          <details><summary>Memórias da família</summary>
            <CareerList items={child.memories.slice().reverse()} label={`Memórias de ${child.name}`} empty="Nenhuma memória registrada."
              render={(entry) => <p key={entry.id}><CareerDate date={entry.date} /> · {entry.label}</p>} />
          </details>
        </article>} />
      {!!socialLife?.family?.plans.some((plan) => plan.status === 'pending') && <CareerList
        items={socialLife.family.plans.filter((plan) => plan.status === 'pending')} label="Páginas dos planos familiares" empty=""
        render={(item) => <p key={item.id}>Chegada prevista em <CareerDate date={item.dueAt} /></p>} />}
    </section>
  </>;
}

function PublicLegacy({ career }: { career: CareerState }) {
  const mental = career.mentalPublic;
  const traits = mental ? personalityTraits(mental) : [];
  return <section className="ore-section" aria-label="Imagem pública">
    <h2>Imagem pública</h2>
    <dl className="ore-metrics">
      <div><dt>Fama</dt><dd>{integer.format(career.player.fame)}/100</dd></div>
      {mental && <><div><dt>Seguidores</dt><dd>{integer.format(mental.followers)}</dd></div>
        <div><dt>Confiança pública</dt><dd>{integer.format(mental.publicTrust)}/100</dd></div></>}
    </dl>
    {!!traits.length && <p>Personalidade · {traits.join(' · ')}</p>}
    <h3>Histórico de mídia</h3>
    <CareerList items={mental?.incidents.slice().reverse() ?? []} label="Páginas de mídia" empty="Nenhuma ocorrência pública registrada."
      render={(item) => <article className="ore-record" key={item.id}>
        <p><CareerDate date={item.date} /> · {item.phase === 'closed' ? 'Encerrada' : 'Em andamento'}</p>
        <p>{item.cause}</p>
      </article>} />
  </section>;
}

export function CareerRetrospective({ career, onClose, retired = false, onRestart, inline = false, onExportPlaytest }: {
  career: CareerState; onClose: () => void; retired?: boolean; onRestart?: () => void; inline?: boolean;
  onExportPlaytest?: () => boolean;
}) {
  const [area, setArea] = useState<(typeof tabs)[number]>('Esporte');
  const [includeChildren, setIncludeChildren] = useState(false);
  const [playtestExportError, setPlaytestExportError] = useState(false);
  const currentPartner = career.socialLife?.relationships?.items.findLast((item) => item.stage !== 'ex');
  const partner = career.socialLife?.people.find((person) => person.id === currentPartner?.npcId);
  const content = <section className="ore-panel ore-legacy" aria-label="Legado">
    <header className="ore-panel-header">
      <div><h1>{retired ? 'Legado da carreira' : 'Legado'}</h1><p>Arquivo de {career.player.name}</p></div>
      {!inline && <button type="button" autoFocus onClick={onClose}>Voltar</button>}
    </header>
    <div className="ore-legacy-athlete">
      <AvatarPreview identity={career.player.avatar} age={career.player.age} view="front" name={career.player.name} number={career.player.shirtNumber} />
      <div><strong>{career.player.name}</strong><p>{clubName(career.player.clubId)} · {career.player.nationality}</p>
        {career.history.length > 0 && <p>{legacy(career.player).global}</p>}
        {career.retirement && <p>Aposentadoria aos {career.retirement.age} anos · <CareerDate date={career.retirement.date} /></p>}
        {partner && currentPartner && <p>{partner.givenName} {partner.surname} · {currentPartner.stage}</p>}
        {includeChildren && legacyChildren(career).map((child) => <p key={child.id}>{child.name} · {child.age} anos</p>)}
      </div>
    </div>
    <div className="ore-segments" role="group" aria-label="Categorias do legado">
      {tabs.map((tab) => <button type="button" key={tab} aria-pressed={area === tab} onClick={() => setArea(tab)}>{tab}</button>)}
    </div>
    {area === 'Esporte' && <SportsLegacy career={career} />}
    {area === 'Pessoal' && <PersonalLegacy career={career} />}
    {area === 'Público' && <PublicLegacy career={career} />}
    <div className="ore-actions">
      {legacyChildren(career).length > 0 && <label><input type="checkbox" checked={includeChildren}
        onChange={(event) => setIncludeChildren(event.target.checked)} /> Incluir filhos no retrato e na imagem</label>}
      <button type="button" onClick={() => downloadSummary(career, includeChildren)}>Salvar imagem da carreira</button>
      {onExportPlaytest && <button type="button" onClick={() => setPlaytestExportError(!onExportPlaytest())}>Exportar medição local</button>}
      {playtestExportError && <p role="status">Não foi possível exportar a medição.</p>}
      {retired && onRestart && <button type="button" className="ore-action-primary" onClick={onRestart}>Nova carreira</button>}
    </div>
  </section>;
  return inline ? content : <CareerPanelDialog name="Resumo da carreira" onClose={onClose}>{content}</CareerPanelDialog>;
}
