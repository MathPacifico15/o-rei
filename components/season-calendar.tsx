"use client";

import { useId, useState } from "react";
import "./season-calendar.css";

/** Presentation data only. The career engine owns dates, results and eligibility. */
export interface SeasonCalendarFixture {
  id: string;
  date: string;
  phase: string;
  opponentName: string;
  opponentDivisionNote?: string;
  playerAvailability?: string;
  status: "scheduled" | "played" | "postponed" | "cancelled";
  homeGoals?: number;
  awayGoals?: number;
  homeAggregate?: number;
  awayAggregate?: number;
  homePenalties?: number;
  awayPenalties?: number;
  isHome?: boolean;
}

export interface SeasonCalendarEdition {
  id: string;
  competitionName: string;
  category: string;
  clubName?: string;
  format: "league" | "knockout";
  startDate: string;
  endDate: string;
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
  fixtures?: SeasonCalendarFixture[];
}

export interface SeasonCalendarQueueItem {
  id: string;
  date: string;
  label: string;
  kind: string;
  pending?: boolean;
}

export interface SeasonCalendarBudgetItem {
  label: string;
  used: number;
  limit: number;
}

export interface SeasonCalendarProps {
  seasonStart?: string;
  seasonEnd?: string;
  currentDate: string;
  editions: SeasonCalendarEdition[];
  onAdvance?: () => void;
  advancing?: boolean;
  advanceLabel?: string;
  blockedReason?: string;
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
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? formatter.format(date) : null;
}

const statusLabel: Record<SeasonCalendarEdition["status"], string> = {
  scheduled: "Agendada", active: "Em andamento", eliminated: "Eliminado", champion: "Campeão", completed: "Encerrada",
};

export function calendarPhaseLabel(phase: string) {
  const groupRound = /^group-(\d+)$/.exec(phase)?.[1];
  if (groupRound) return `Grupos · rodada ${groupRound}`;
  const round = /^round-(\d+)$/.exec(phase)?.[1];
  if (round) return `Rodada ${round}`;
  return ({ final: "Final", semifinal: "Semifinal", "round-of-8": "Quartas de final",
    "round-of-16": "Oitavas de final", "round-of-32": "16 avos de final", "round-of-64": "Fase de 64" } as Record<string, string>)[phase] ?? phase;
}

function fixtureLabel(fixture: SeasonCalendarFixture): string {
  if (fixture.status === "postponed") return "Adiado";
  if (fixture.status === "cancelled") return "Cancelado";
  if (fixture.status === "scheduled") return "Agendado";
  if (typeof fixture.homeGoals === "number" && typeof fixture.awayGoals === "number") {
    const shootout = typeof fixture.homePenalties === "number" && typeof fixture.awayPenalties === "number"
      ? ` · pênaltis ${fixture.homePenalties}–${fixture.awayPenalties}` : "";
    const aggregate = typeof fixture.homeAggregate === "number" && typeof fixture.awayAggregate === "number"
      ? ` · agregado ${fixture.homeAggregate}–${fixture.awayAggregate}` : "";
    return `${fixture.homeGoals}–${fixture.awayGoals}${aggregate}${shootout}`;
  }
  return "Jogado";
}

function FixtureArchive({ fixtures, name, currentDate }: {
  fixtures: readonly SeasonCalendarFixture[];
  name: string;
  currentDate: string;
}) {
  const firstFuture = fixtures.findIndex((fixture) => fixture.date >= currentDate && fixture.status === "scheduled");
  const [page, setPage] = useState<number>();
  const totalPages = Math.ceil(fixtures.length / fixturesPerPage);
  const shownPage = Math.min(totalPages - 1, page ?? Math.floor(Math.max(0, firstFuture) / fixturesPerPage));
  const first = shownPage * fixturesPerPage;
  return <details className="season-calendar__fixtures">
    <summary aria-label={`Ver jogos de ${name}`}>Jogos <span>{fixtures.length}</span></summary>
      <ol start={first + 1}>
        {fixtures.slice(first, first + fixturesPerPage).map((fixture) => <li key={fixture.id}>
          <time dateTime={fixture.date}>{formatDate(fixture.date, shortDateFormatter) ?? fixture.date}</time>
          <span>
            <b>{fixture.opponentName}</b>
            <small>{calendarPhaseLabel(fixture.phase)}{fixture.isHome === undefined ? "" : fixture.isHome ? " · Em casa" : " · Fora"}</small>
            {fixture.opponentDivisionNote && <small>{fixture.opponentDivisionNote}</small>}
            {fixture.playerAvailability && <small>{fixture.playerAvailability}</small>}
          </span>
          <strong>{fixtureLabel(fixture)}</strong>
        </li>)}
      </ol>
      {totalPages > 1 && <div className="season-calendar__pages">
        <button type="button" disabled={!shownPage} onClick={() => setPage(shownPage - 1)} aria-label={`Jogos anteriores de ${name}`}>Anteriores</button>
        <span aria-live="polite">{shownPage + 1} de {totalPages}</span>
        <button type="button" disabled={shownPage >= totalPages - 1} onClick={() => setPage(shownPage + 1)} aria-label={`Próximos jogos de ${name}`}>Próximos</button>
      </div>}
  </details>;
}

function CompetitionRow({ edition, currentDate }: { edition: SeasonCalendarEdition; currentDate: string }) {
  const isLeague = edition.format === "league";
  const complete = isLeague ? edition.completedRounds : edition.completedPhases;
  const total = isLeague ? edition.totalRounds : edition.totalPhases;
  const canMeasure = typeof complete === "number" && typeof total === "number" && total > 0;
  const progressLabel = isLeague ? "Rodadas concluídas" : "Etapas disputadas";
  const finished = edition.status === "eliminated" || edition.status === "champion" || edition.status === "completed";
  const nextDate = finished ? null : formatDate(edition.nextDate, shortDateFormatter);
  const eliminatedAt = formatDate(edition.eliminatedAt, shortDateFormatter);
  return <li className={`season-calendar__edition season-calendar__edition--${edition.status}`}>
    <div className="season-calendar__identity">
      <span className="season-calendar__category">{edition.category}{edition.clubName && ` · ${edition.clubName}`}</span>
      <h3 title={edition.competitionName}>{edition.competitionName}</h3>
      <p>{calendarPhaseLabel(edition.phase)}</p>
      {isLeague && typeof edition.position === "number" && <p>{edition.position}º lugar{typeof edition.points === "number" && ` · ${edition.points} pts`}</p>}
    </div>
    <div className="season-calendar__timeline">
      <div className="season-calendar__status-line">
        <span className="season-calendar__status">{statusLabel[edition.status]}</span>
        {nextDate && <small>Próximo <time dateTime={edition.nextDate}>{nextDate}</time></small>}
      </div>
      {canMeasure && <div className="season-calendar__progress">
        <progress max={total} value={Math.min(complete, total)} aria-label={`${edition.competitionName} · ${progressLabel}`} />
        <span>{complete}/{total} <span>{isLeague ? "rodadas" : "etapas"}</span></span>
      </div>}
      {edition.status === "eliminated" && <p className="season-calendar__elimination">{edition.eliminationReason ?? "Campanha encerrada"}{eliminatedAt && ` · ${eliminatedAt}`}</p>}
      {!!edition.fixtures?.length && <FixtureArchive fixtures={edition.fixtures} name={edition.competitionName} currentDate={currentDate} />}
    </div>
  </li>;
}

export function SeasonCalendar({
  seasonStart, seasonEnd, currentDate, editions, onAdvance, advancing = false,
  advanceLabel, blockedReason, simulatedDecisions = 0, queue = [], budget,
}: SeasonCalendarProps) {
  const id = useId();
  const month = formatDate(currentDate, monthFormatter);
  const date = formatDate(currentDate);
  const start = formatDate(seasonStart);
  const end = formatDate(seasonEnd);
  const pending = queue.some((item) => item.pending);
  return <section className="season-calendar" aria-labelledby={id}>
    <header className="season-calendar__header">
      <div>
        <span className="season-calendar__eyebrow">Calendário</span>
        <h2 id={id}>{month ?? "Agenda da carreira"}</h2>
        {start && end && <p>{start} – {end}</p>}
      </div>
      {date && <div className="season-calendar__date">
        <span>{seasonStart ? "Data atual" : "Temporada"}</span>
        <time dateTime={currentDate}>{date}</time>
      </div>}
    </header>
    <div className="season-calendar__next">
      <div>
        <strong>{seasonStart ? pending ? "Decisão pendente" : "Temporada em andamento" : "Pré-temporada"}</strong>
        {blockedReason && <p id={`${id}-blocked`} role="status">{blockedReason}</p>}
      </div>
      {onAdvance && <button className="season-calendar__advance" type="button" onClick={onAdvance}
        disabled={Boolean(blockedReason) && !advancing}
        aria-describedby={blockedReason ? `${id}-blocked` : undefined}>
        {advanceLabel ?? (advancing ? "Pausar calendário" : seasonStart ? "Avançar calendário" : "Começar temporada")}
      </button>}
    </div>
    {queue.length > 0 && <div className="season-calendar__queue" aria-label="Fila da agenda">
      <h3>Próximos compromissos</h3>
      <ul>{queue.slice(0, 5).map((item) => <li key={item.id}>
        <time dateTime={item.date}>{formatDate(item.date, shortDateFormatter) ?? item.date}</time>
        <span><b>{item.label}</b><small>{item.kind}{item.pending && " · Aguardando você"}</small></span>
      </li>)}</ul>
      {queue.length > 5 && <small>Mais {queue.length - 5} compromissos na agenda.</small>}
    </div>}
    {!!editions.length
      ? <ul className="season-calendar__editions" aria-label="Competições">
          {editions.map((edition) => <CompetitionRow key={edition.id} edition={edition} currentDate={currentDate} />)}
        </ul>
      : <p className="season-calendar__empty">{seasonStart
        ? "Nenhuma competição foi agendada para este período."
        : "As competições aparecem aqui ao iniciar a temporada."}</p>}
    {!!(simulatedDecisions || budget?.length) && <footer className="season-calendar__footer">
      {!!budget?.length && <dl className="season-calendar__budget" aria-label="Momentos da temporada">
        {budget.map(({ label, used, limit }) => <div key={label}><dt>{label}</dt><dd>{used}/{limit}</dd></div>)}
      </dl>}
      {simulatedDecisions > 0 && <p>{simulatedDecisions} {simulatedDecisions === 1 ? "decisão simulada" : "decisões simuladas"} pelo limite de momentos jogáveis.</p>}
    </footer>}
  </section>;
}
