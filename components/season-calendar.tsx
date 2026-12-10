"use client";

import { useId, useState } from "react";
import type { FixtureScore } from "@/game/calendar-fixtures";
import type { LeagueTableEntry } from "@/game/types";
import { ConfirmedScore } from "./confirmed-score";
import "./season-calendar.css";

export interface SeasonCalendarFixture {
  id: string;
  date: string;
  phase: string;
  opponentName: string;
  homeName: string;
  awayName: string;
  opponentDivisionNote?: string;
  playerAvailability?: string;
  status: "scheduled" | "played" | "postponed" | "cancelled";
  score?: FixtureScore;
  moment?: { minute: number; score: FixtureScore };
  isHome?: boolean;
}

export interface SeasonCalendarEdition {
  id: string;
  competitionId: string;
  competitionName: string;
  category: string;
  clubName?: string;
  entrants?: number;
  format: "league" | "knockout";
  status: "scheduled" | "active" | "eliminated" | "champion" | "completed";
  phase: string;
  nextDate?: string;
  completedRounds?: number;
  totalRounds?: number;
  points?: number;
  position?: number;
  completedPhases?: number;
  totalPhases?: number;
  eliminatedAt?: string;
  eliminationReason?: string;
  eliminationFixture?: SeasonCalendarFixture;
  table?: Array<LeagueTableEntry & { name: string; current: boolean }>;
  fixtures: SeasonCalendarFixture[];
}

export interface SeasonCalendarMatch {
  competitionId: string;
  competitionName: string;
  sideName?: string;
  playedMoment?: boolean;
  fixture: SeasonCalendarFixture;
}

export interface SeasonCalendarQueueItem {
  id: string;
  date: string;
  label: string;
  kind: string;
  pending?: boolean;
  match?: SeasonCalendarMatch;
}

export interface SeasonCalendarBudgetItem {
  label: string;
  used: number;
  limit: number;
}

const calendarStatus = {
  idle: "Pré-temporada", running: "Temporada em andamento", paused: "Calendário pausado",
  pending: "Decisão pendente", empty: "Sem compromissos confirmados", finished: "Temporada encerrada",
} as const;

export interface SeasonCalendarProps {
  season: number;
  seasonStart?: string;
  seasonEnd?: string;
  currentDate?: string;
  editions: SeasonCalendarEdition[];
  onAdvance?: () => void;
  state: keyof typeof calendarStatus;
  lastMatch?: SeasonCalendarMatch;
  fast?: boolean;
  onToggleSpeed?: () => void;
  blockedReason?: string;
  decisionLink?: boolean;
  simulatedDecisions?: number;
  queue?: readonly SeasonCalendarQueueItem[];
  budget?: readonly SeasonCalendarBudgetItem[];
}

const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" });
const shortDateFormatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const fixturesPerPage = 8;

function formatDate(value?: string, formatter = dateFormatter) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? formatter.format(date) : null;
}

const statusLabel: Record<SeasonCalendarEdition["status"], string> = {
  scheduled: "Agendada", active: "Em andamento", eliminated: "Eliminado", champion: "Campeão", completed: "Encerrada",
};

export function calendarPhaseLabel(phase: string) {
  const groupRound = /^group-(\d+)$/.exec(phase)?.[1];
  if (groupRound) return "Grupos · rodada " + groupRound;
  const round = /^round-(\d+)$/.exec(phase)?.[1];
  if (round) return "Rodada " + round;
  return ({ final: "Final", semifinal: "Semifinal", "round-of-8": "Quartas de final",
    "round-of-16": "Oitavas de final", "round-of-32": "16 avos de final", "round-of-64": "Fase de 64", "round-of-128": "Fase de 128", "round-of-256": "Fase de 256" } as Record<string, string>)[phase] ?? phase;
}

function ScoreParts({ score, live = false, highlight = false }: { score: FixtureScore; live?: boolean; highlight?: boolean }) {
  const parts = [
    { label: live ? "No lance" : "Tempo normal", value: score },
    { label: "Agregado", value: score.aggregate },
    { label: "Prorrogação", value: score.extraTime },
    { label: "Pênaltis", value: score.penalties },
  ];
  return <dl className="season-calendar__score" aria-label="Placar · mandante e visitante">
    {parts.map(({ label, value }, index) => value && <div key={label}>
      <dt>{label}</dt><dd>{highlight && index === 0 ? <ConfirmedScore home={value.home} away={value.away} /> : value.home + "–" + value.away}</dd>
    </div>)}
  </dl>;
}

function FixtureScoreLine({ fixture }: { fixture: SeasonCalendarFixture }) {
  return fixture.score ? <ScoreParts score={fixture.score} /> : <strong>{{
    postponed: "Adiado", cancelled: "Cancelado", scheduled: "Agendado", played: "Jogado · placar indisponível",
  }[fixture.status]}</strong>;
}

function Standings({ edition }: { edition: SeasonCalendarEdition }) {
  return <details className="season-calendar__fixtures season-calendar__standings">
    <summary aria-label={"Classificação de " + edition.competitionName}>Classificação</summary>
    {edition.table?.length ? <table>
      <caption className="season-calendar__visually-hidden">Classificação de {edition.competitionName}</caption>
      <thead><tr><th scope="col">Pos.</th><th scope="col">Clube</th><th scope="col"><abbr title="Jogos">J</abbr></th>
        <th scope="col"><abbr title="Saldo de gols">SG</abbr></th><th scope="col"><abbr title="Pontos">Pts</abbr></th></tr></thead>
      <tbody>{edition.table.map(row => <tr key={row.clubId} data-career-club={row.current || undefined}>
        <td>{row.position}</td><th scope="row">{row.name}{row.current && <small> · Seu clube nesta edição</small>}</th>
        <td>{row.played}</td><td>{row.goalsFor - row.goalsAgainst}</td><td>{row.points}</td>
      </tr>)}</tbody>
    </table> : <p>Classificação ainda indisponível nesta edição.</p>}
  </details>;
}

function FixtureArchive({ fixtures, name, currentDate }: {
  fixtures: readonly SeasonCalendarFixture[];
  name: string;
  currentDate?: string;
}) {
  const firstFuture = fixtures.findIndex(fixture => fixture.date >= (currentDate ?? "") && fixture.status === "scheduled");
  const [page, setPage] = useState<number>();
  const totalPages = Math.ceil(fixtures.length / fixturesPerPage);
  const shownPage = Math.min(totalPages - 1, page ?? Math.floor(Math.max(0, firstFuture) / fixturesPerPage));
  const first = shownPage * fixturesPerPage;
  return <details className="season-calendar__fixtures">
    <summary aria-label={"Ver jogos de " + name}>Jogos <span>{fixtures.length}</span></summary>
    <ol start={first + 1}>
      {fixtures.slice(first, first + fixturesPerPage).map(fixture => <li key={fixture.id} data-fixture-id={fixture.id}>
        <time dateTime={fixture.date}>{formatDate(fixture.date, shortDateFormatter) ?? fixture.date}</time>
        <span>
          <b>{fixture.opponentName}</b>
          <small>{calendarPhaseLabel(fixture.phase)}{fixture.isHome === undefined ? "" : fixture.isHome ? " · Em casa" : " · Fora"}</small>
          {fixture.opponentDivisionNote && <small>{fixture.opponentDivisionNote}</small>}
          {fixture.playerAvailability && <small>{fixture.playerAvailability}</small>}
        </span>
        <FixtureScoreLine fixture={fixture} />
      </li>)}
    </ol>
    {totalPages > 1 && <div className="season-calendar__pages">
      <button type="button" disabled={!shownPage} onClick={() => setPage(shownPage - 1)} aria-label={"Jogos anteriores de " + name}>Anteriores</button>
      <span aria-live="polite">{shownPage + 1} de {totalPages}</span>
      <button type="button" disabled={shownPage >= totalPages - 1} onClick={() => setPage(shownPage + 1)} aria-label={"Próximos jogos de " + name}>Próximos</button>
    </div>}
  </details>;
}

function CompetitionRow({ edition, currentDate }: { edition: SeasonCalendarEdition; currentDate?: string }) {
  const isLeague = edition.format === "league";
  const complete = isLeague ? edition.completedRounds : edition.completedPhases;
  const total = isLeague ? edition.totalRounds : edition.totalPhases;
  const canMeasure = typeof complete === "number" && typeof total === "number" && total > 0;
  const progressLabel = isLeague ? "Rodadas concluídas" : "Etapas disputadas";
  const finished = edition.status === "eliminated" || edition.status === "champion" || edition.status === "completed";
  const nextDate = finished ? null : formatDate(edition.nextDate, shortDateFormatter);
  const eliminatedAt = formatDate(edition.eliminatedAt, shortDateFormatter);
  return <li className={"season-calendar__edition season-calendar__edition--" + edition.status} data-edition-id={edition.id} data-competition-id={edition.competitionId}>
    <div className="season-calendar__identity">
      <span className="season-calendar__category">{edition.category}{edition.clubName && " · " + edition.clubName}</span>
      <h3>{edition.competitionName}</h3>
      <p>{calendarPhaseLabel(edition.phase)}{edition.entrants !== undefined && " · " + edition.entrants + " participantes"}</p>
      {isLeague && (typeof edition.position === "number"
        ? <p>{edition.position}º lugar{typeof edition.points === "number" && " · " + edition.points + " pts"}</p>
        : <p>Classificação ainda indisponível</p>)}
    </div>
    <div className="season-calendar__timeline">
      <div className="season-calendar__status-line">
        <span className="season-calendar__status">{statusLabel[edition.status]}</span>
        {nextDate && <small>Próximo <time dateTime={edition.nextDate}>{nextDate}</time></small>}
      </div>
      {canMeasure && <div className="season-calendar__progress">
        <progress max={total} value={Math.min(complete, total)} aria-label={edition.competitionName + " · " + progressLabel} />
        <span>{complete}/{total} <span>{isLeague ? "rodadas" : "etapas"}</span></span>
      </div>}
      {edition.status === "eliminated" && <div className="season-calendar__elimination" data-fixture-id={edition.eliminationFixture?.id}>
        <p>{edition.eliminationReason ?? "Campanha encerrada"}{eliminatedAt && " · " + eliminatedAt}</p>
        {edition.eliminationFixture && <FixtureScoreLine fixture={edition.eliminationFixture} />}
      </div>}
      {isLeague && <Standings edition={edition} />}
      {!!edition.fixtures.length && <FixtureArchive fixtures={edition.fixtures} name={edition.competitionName} currentDate={currentDate} />}
    </div>
  </li>;
}

export function SeasonCalendar({
  season, seasonStart, seasonEnd, currentDate, editions, onAdvance, state,
  blockedReason, decisionLink, simulatedDecisions = 0, queue = [], budget, lastMatch, fast, onToggleSpeed,
}: SeasonCalendarProps) {
  const id = useId();
  const month = formatDate(currentDate, monthFormatter);
  const date = formatDate(currentDate);
  const start = formatDate(seasonStart);
  const end = formatDate(seasonEnd);
  const next = queue[0];
  const match = next?.match;
  const advancing = state === "running";
  return <section className="season-calendar" aria-labelledby={id} data-calendar-status={state}>
    <header className="season-calendar__header">
      <div>
        <span className="season-calendar__eyebrow">Calendário · temporada {season}</span>
        <h2 id={id}>{month ?? "Agenda da carreira"}</h2>
        {start && end && <p>{start} – {end}</p>}
      </div>
      {date && <div className="season-calendar__date">
        <span>{state === "finished" ? "Data de encerramento" : "Data atual"}</span>
        <time className="ui-score-confirmed" key={currentDate} dateTime={currentDate}>{date}</time>
      </div>}
    </header>
    <div className="season-calendar__commitment" data-commitment-id={next?.id} data-competition-id={match?.competitionId}>
      <span className="season-calendar__eyebrow">{next?.pending ? "Compromisso pendente" : "Próximo compromisso"}</span>
      {next ? <>
        <h3>{match ? match.fixture.opponentName : next.label}</h3>
        {match && <p><b>{match.competitionName}</b>{match.sideName ? " · " + match.sideName : ""}</p>}
        <p><time dateTime={next.date}>{formatDate(next.date) ?? next.date}</time> · {next.kind}
          {match?.fixture.isHome !== undefined && (match.fixture.isHome ? " · Em casa" : " · Fora")}
          {match?.fixture.moment && (" · " + match.fixture.moment.minute + "′")}</p>
        {match?.fixture.moment && <><small>{match.fixture.homeName} × {match.fixture.awayName}</small>
          <ScoreParts score={match.fixture.moment.score} live highlight /></>}
      </> : <p>{seasonStart ? "Nenhuma partida ou evento confirmado na agenda." : "Os jogos aparecem ao iniciar a temporada."}</p>}
    </div>
    <div className="season-calendar__next">
      <div>
        <strong role="status">{calendarStatus[state]}</strong>
        {blockedReason && <p id={id + "-blocked"}>{blockedReason}</p>}
      </div>
      <div className="season-calendar__controls">
        {onToggleSpeed && <button className="season-calendar__speed" type="button" onClick={onToggleSpeed}
          aria-pressed={fast}>{fast ? "Ritmo rápido" : "Ritmo normal"}</button>}
        {decisionLink && !advancing && <a className="season-calendar__decision-link" href="#calendar-decision">Ir à decisão</a>}
        {onAdvance && (!decisionLink || advancing) && <button className="season-calendar__advance" type="button" onClick={onAdvance}
          disabled={Boolean(blockedReason) && !advancing} aria-describedby={blockedReason ? id + "-blocked" : undefined}>
          {advancing ? "Pausar calendário" : seasonStart ? "Avançar calendário" : "Começar temporada"}
        </button>}
      </div>
    </div>
    {lastMatch && <div className="season-calendar__latest" data-fixture-id={lastMatch.fixture.id} data-competition-id={lastMatch.competitionId}>
      <span className="season-calendar__eyebrow">{lastMatch.playedMoment ? "Último lance jogável" : "Último resultado"}</span>
      <h3>{lastMatch.fixture.homeName} × {lastMatch.fixture.awayName}</h3>
      <p>{lastMatch.competitionName} · {calendarPhaseLabel(lastMatch.fixture.phase)} · <time dateTime={lastMatch.fixture.date}>{formatDate(lastMatch.fixture.date)}</time></p>
      {lastMatch.fixture.score ? <ScoreParts score={lastMatch.fixture.score} highlight /> : <FixtureScoreLine fixture={lastMatch.fixture} />}
    </div>}
    {queue.length > 1 && <details className="season-calendar__queue" aria-label="Fila da agenda">
      <summary>Ver próximos compromissos</summary>
      <ul>{queue.slice(1, 6).map(item => <li key={item.id}>
        <time dateTime={item.date}>{formatDate(item.date, shortDateFormatter) ?? item.date}</time>
        <span><b>{item.label}</b><small>{item.kind}{item.pending && " · Aguardando você"}</small></span>
      </li>)}</ul>
      {queue.length > 6 && <small>Mais {queue.length - 6} compromissos na agenda.</small>}
    </details>}
    {!!editions.length
      ? <ul className="season-calendar__editions" aria-label="Competições">
          {editions.map(edition => <CompetitionRow key={edition.id} edition={edition} currentDate={currentDate} />)}
        </ul>
      : <p className="season-calendar__empty">{seasonStart
        ? "Nenhuma competição foi agendada para este período."
        : state === "finished" ? "Veja as campanhas registradas no resumo." : "As competições aparecem aqui ao iniciar a temporada."}</p>}
    {!!(simulatedDecisions || budget?.length) && <footer className="season-calendar__footer">
      {!!budget?.length && <dl className="season-calendar__budget" aria-label="Momentos da temporada">
        {budget.map(({ label, used, limit }) => <div key={label}><dt>{label}</dt><dd>{used}/{limit}</dd></div>)}
      </dl>}
      {simulatedDecisions > 0 && <p>{simulatedDecisions} {simulatedDecisions === 1 ? "decisão simulada" : "decisões simuladas"} pelo limite de momentos jogáveis.</p>}
    </footer>}
  </section>;
}
