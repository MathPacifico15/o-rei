"use client";

import "./season-calendar.css";

/** Presentation data only: the career engine owns dates, results and eligibility. */
export interface SeasonCalendarFixture {
  id: string;
  date: string;
  phase: string;
  opponentName: string;
  opponentDivisionNote?: string;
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

export interface SeasonCalendarProps {
  seasonStart: string;
  seasonEnd: string;
  currentDate: string;
  editions: SeasonCalendarEdition[];
  onAdvance?: () => void;
  advancing?: boolean;
  simulatedDecisions?: number;
}

const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

function parseDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date.getTime();
}

function formatDate(value?: string): string | null {
  const timestamp = value ? parseDate(value) : null;
  return timestamp === null ? null : dateFormatter.format(timestamp);
}

function percentBetween(start: number, end: number, value: number): number {
  return end <= start ? 0 : Math.max(0, Math.min(100, ((value - start) / (end - start)) * 100));
}

function seasonMonths(start: number, end: number): Date[] {
  const first = new Date(start);
  const month = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1, 12));
  const result: Date[] = [];
  while (month.getTime() <= end && result.length < 18) {
    result.push(new Date(month));
    month.setUTCMonth(month.getUTCMonth() + 1);
  }
  return result;
}

function statusLabel(status: SeasonCalendarEdition["status"]): string {
  return ({ scheduled: "Agendada", active: "Em andamento", eliminated: "Eliminado", champion: "Campeão", completed: "Encerrada" })[status];
}

function editionDetail(edition: SeasonCalendarEdition): string {
  if (edition.status === "eliminated") {
    const date = formatDate(edition.eliminatedAt);
    return `${edition.eliminationReason || "Campanha encerrada"}${date ? ` · ${date}` : ""}`;
  }
  if (edition.format === "league") {
    const rounds = `${edition.completedRounds ?? 0}/${edition.totalRounds ?? "?"} rodadas`;
    const position = edition.position ? ` · ${edition.position}º lugar` : "";
    const points = typeof edition.points === "number" ? ` · ${edition.points} pts` : "";
    return `${edition.phase} · ${rounds}${position}${points}`;
  }
  const phases = edition.totalPhases ? ` · ${edition.completedPhases ?? 0}/${edition.totalPhases} fases` : "";
  return `${edition.phase}${phases}`;
}

export function calendarPhaseLabel(phase: string) {
  return ({ final: "Final", semifinal: "Semifinal", "round-of-8": "Quartas de final",
    "round-of-16": "Oitavas de final", "round-of-32": "Fase de 32", "round-of-64": "Fase de 64" } as Record<string, string>)[phase] ?? phase;
}

function fixtureLabel(fixture: SeasonCalendarFixture): string {
  if (fixture.status === "postponed") return "Adiado";
  if (fixture.status === "cancelled") return "Cancelado";
  if (fixture.status === "scheduled") return "Agendado";
  if (typeof fixture.homeGoals === "number" && typeof fixture.awayGoals === "number") {
    const shootout = typeof fixture.homePenalties === 'number' && typeof fixture.awayPenalties === 'number'
      ? ` · pênaltis ${fixture.homePenalties}–${fixture.awayPenalties}` : '';
    const aggregate = typeof fixture.homeAggregate === 'number' && typeof fixture.awayAggregate === 'number'
      ? ` · agregado ${fixture.homeAggregate}–${fixture.awayAggregate}` : '';
    return `${fixture.homeGoals}–${fixture.awayGoals}${aggregate}${shootout}`;
  }
  return "Jogado";
}

export function SeasonCalendar({ seasonStart, seasonEnd, currentDate, editions, onAdvance, advancing = false, simulatedDecisions = 0 }: SeasonCalendarProps) {
  const start = parseDate(seasonStart);
  const end = parseDate(seasonEnd);
  const now = parseDate(currentDate);
  const validRange = start !== null && end !== null && end > start;
  const months = validRange ? seasonMonths(start, end) : [];

  return <section className="season-calendar" aria-labelledby="season-calendar-title">
    <header className="season-calendar__header">
      <div>
        <span className="season-calendar__eyebrow">CARREIRA / CALENDÁRIO</span>
        <h2 id="season-calendar-title">Temporada em andamento</h2>
        <p>Competições, datas e caminho até a próxima decisão.</p>
      </div>
      <div className="season-calendar__date" aria-label={`Data atual: ${formatDate(currentDate) ?? currentDate}`}>
        <span>AGORA</span><strong>{formatDate(currentDate) ?? currentDate}</strong>
      </div>
    </header>

    {validRange && <div className="season-calendar__axis" aria-label={`Temporada de ${formatDate(seasonStart)} a ${formatDate(seasonEnd)}`}>
      <span>COMPETIÇÃO</span>
      <div className="season-calendar__months">{months.map((month) => <span key={month.toISOString()}><b>{monthFormatter.format(month).replace(".", "")}</b><small>{month.getUTCFullYear()}</small></span>)}</div>
    </div>}

    <div className="season-calendar__editions">
      {editions.length === 0 && <p className="season-calendar__empty">Nenhuma competição elegível foi agendada para este período.</p>}
      {editions.map((edition) => {
        const editionStart = parseDate(edition.startDate);
        const editionEnd = parseDate(edition.endDate);
        const stopDate = edition.status === "eliminated" ? parseDate(edition.eliminatedAt ?? "") : now;
        const windowStart = start !== null && end !== null && end > start && editionStart !== null ? Math.max(start, editionStart) : null;
        const windowEnd = start !== null && end !== null && end > start && editionEnd !== null ? Math.min(end, editionEnd) : null;
        const startPercent = windowStart !== null && start !== null && end !== null ? percentBetween(start, end, windowStart) : 0;
        const endPercent = windowEnd !== null && start !== null && end !== null ? percentBetween(start, end, windowEnd) : 100;
        const elapsedPercent = windowStart !== null && windowEnd !== null && stopDate !== null
          ? percentBetween(windowStart, windowEnd, stopDate) : 0;
        const nextDate = edition.status === "eliminated" || edition.status === "champion" || edition.status === "completed"
          ? null : formatDate(edition.nextDate);
        const progressLabel = edition.format === "league"
          ? `${edition.completedRounds ?? 0} de ${edition.totalRounds ?? "?"} rodadas; barra indica ${Math.round(elapsedPercent)}% do calendário da competição transcorrido`
          : `${edition.completedPhases ?? 0} de ${edition.totalPhases ?? "?"} fases concluídas`;
        const fillPercent = edition.format === "league" ? elapsedPercent : edition.totalPhases
          ? Math.max(0, Math.min(100, ((edition.completedPhases ?? 0) / edition.totalPhases) * 100)) : 0;

        return <article className={`season-calendar__edition season-calendar__edition--${edition.status}`} key={edition.id}>
          <div className="season-calendar__identity">
            <span className="season-calendar__category">{edition.category}</span>
            <h3>{edition.competitionName}</h3>
            <p>{editionDetail(edition)}</p>
            {nextDate && <small>Próximo jogo: <time dateTime={edition.nextDate}>{nextDate}</time></small>}
          </div>
          <div className="season-calendar__timeline">
            <div className="season-calendar__track" role="progressbar" aria-label={`${edition.competitionName}: ${progressLabel}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fillPercent)}>
              {validRange && <span className="season-calendar__span" style={{ left: `${startPercent}%`, width: `${Math.max(0, endPercent - startPercent)}%` }}>
                <span className="season-calendar__fill" style={{ width: `${fillPercent}%` }} />
              </span>}
              {validRange && now !== null && <span className="season-calendar__today" style={{ left: `${percentBetween(start, end, now)}%` }} aria-hidden="true" />}
            </div>
            <span className="season-calendar__status">{edition.status === "champion" && <span aria-hidden="true">🏆 </span>}{statusLabel(edition.status)}</span>
          </div>
          {edition.fixtures && edition.fixtures.length > 0 && <details className="season-calendar__fixtures">
            <summary>Ver jogos de {edition.competitionName}</summary>
            <ol>{edition.fixtures.map((fixture) => <li key={fixture.id}>
              <time dateTime={fixture.date}>{formatDate(fixture.date) ?? fixture.date}</time>
              <span>{calendarPhaseLabel(fixture.phase)} · {fixture.isHome === undefined ? "" : fixture.isHome ? "Casa · " : "Fora · "}{fixture.opponentName}
                {fixture.opponentDivisionNote && <small>{fixture.opponentDivisionNote}</small>}</span>
              <strong>{fixtureLabel(fixture)}</strong>
            </li>)}</ol>
          </details>}
        </article>;
      })}
    </div>

    <footer className="season-calendar__footer">
      <p>Você pode ter <strong>até 3 momentos em campo neste ano</strong>, conforme jogos, classificação e disponibilidade.</p>
      {simulatedDecisions > 0 && <p role="status">{simulatedDecisions} decisão{simulatedDecisions === 1 ? '' : 'ões'} simulada{simulatedDecisions === 1 ? '' : 's'} após o limite de momentos jogáveis.</p>}
      {onAdvance && <button type="button" onClick={onAdvance} disabled={advancing} aria-busy={advancing}>
        {advancing ? "Avançando…" : "Avançar ao próximo marco"}<span aria-hidden="true"> →</span>
      </button>}
    </footer>
  </section>;
}
