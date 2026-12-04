import { useId } from 'react';
import {
  activeEmotionalEffects, moodDefinitions, personalityTraits,
  type MentalPublicState, type PublicIncident,
} from '@/game/mental-public';
import './mental-public-panel.css';
import { CareerList } from './career-panel-parts';
import { walletMoney } from '@/game/wallet';

const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });

const axes = [
  ['exposure', 'Exposição'],
  ['discipline', 'Disciplina'],
  ['bond', 'Vínculo'],
  ['communication', 'Comunicação'],
] as const;
const phaseLabels: Record<PublicIncident['phase'], string> = {
  rumor: 'Rumor',
  publication: 'Publicação',
  response: 'Resposta registrada',
  consequence: 'Consequência registrada',
  closed: 'Encerrado',
};
const reachLabels: Record<PublicIncident['reach'], string> = {
  private: 'Privado',
  local: 'Local',
  national: 'Nacional',
};
const outcomeLabels: Record<NonNullable<PublicIncident['outcome']>, string> = {
  contested: 'Alegação contestada',
  confirmed: 'Confirmado na narrativa',
  withdrawn: 'Alegação retirada',
};
const responses = {
  explain: 'Explicar o contexto',
  apologize: 'Pedir desculpas',
  no_comment: 'Não comentar',
  deny: 'Contestar a alegação',
} satisfies Record<NonNullable<PublicIncident['response']>, string>;

type IncidentResponse = keyof typeof responses;
type TechnicalPreview = ReadonlyArray<{ label: string; base: number; effective: number }>;
interface MentalPublicPanelProps {
  state: MentalPublicState;
  date: string;
  psychologist: boolean;
  busy?: boolean;
  onRespond: (incidentId: string, response: IncidentResponse) => void;
  technicalPreview?: TechnicalPreview;
  section?: 'wellbeing' | 'media';
}

function GameDate({ date }: { date: string }) {
  return <time dateTime={date}>{dateLabel.format(new Date(`${date}T00:00:00Z`))}</time>;
}

function BarMetric({ label, value }: { label: string; value: number }) {
  return <div className="mental-public__meter">
    <meter min={0} max={100} value={value} aria-label={label} />
    <span>{integer.format(value)}/100</span>
  </div>;
}

function IncidentCard({ incident, obligation, busy, onRespond }: {
  incident: PublicIncident;
  obligation?: MentalPublicState['obligations'][number];
  busy: boolean;
  onRespond: MentalPublicPanelProps['onRespond'];
}) {
  const evidence = incident.evidence === 'recorded';
  return <article className="mental-public__incident" aria-label={incident.cause}>
    <div className="mental-public__incident-header">
      <strong role="status">{phaseLabels[incident.phase]}</strong>
      <GameDate date={incident.date} />
    </div>
    <p><b>{evidence ? 'Evidência registrada' : 'Alegação sem evidência verificada'}</b> · {incident.cause}</p>
    <p>Alcance {reachLabels[incident.reach].toLowerCase()} · Gravidade {incident.severity}/3</p>
    {incident.lastActionAt !== incident.date && <p>Último andamento em <GameDate date={incident.lastActionAt} /></p>}
    {obligation && <p>Obrigação registrada em <GameDate date={obligation.establishedAt} /> · {obligation.cause} · Custo máximo de {walletMoney(obligation.maxCost)} em saldo virtual.</p>}
    {incident.response && <p>Resposta · {responses[incident.response]}</p>}
    {incident.outcome && <p>Desfecho · {outcomeLabels[incident.outcome]}</p>}
    {typeof incident.cost === 'number' && incident.cost > 0 && <p>Custo registrado · {walletMoney(incident.cost)} em saldo virtual</p>}
    {incident.phase === 'publication' && <fieldset className="mental-public__responses" disabled={busy}>
      <legend>Responder à publicação</legend>
      <div>
        {(Object.entries(responses) as Array<[IncidentResponse, string]>)
          .filter(([response]) => evidence ? response !== 'deny' : response !== 'apologize')
          .map(([response, label]) => <button type="button" key={response} onClick={() => onRespond(incident.id, response)}>{label}</button>)}
      </div>
    </fieldset>}
  </article>;
}

export function MentalPublicPanel({ state, date, psychologist, busy = false, onRespond, technicalPreview, section }: MentalPublicPanelProps) {
  const headingId = useId();
  const effects = activeEmotionalEffects(state, date, { psychologist });
  const [highlightedEffect] = effects;
  const mood = moodDefinitions[highlightedEffect?.mood ?? 'neutral'];
  const traits = personalityTraits(state);
  const obligations = new Map(state.obligations.map((item) => [item.id, item]));
  const incidents = [...state.incidents].reverse();
  const openIncidents = incidents.filter((incident) => incident.phase !== 'closed');
  const closedIncidents = incidents.filter((incident) => incident.phase === 'closed');

  return <section className={`mental-public${section ? ' ore-section ore-mental-section' : ''}`} aria-labelledby={headingId}>
    <header className="mental-public__header">
      <h2 id={headingId}>{section === 'wellbeing' ? 'Bem-estar' : section === 'media' ? 'Mídia' : 'Bem-estar e imagem pública'}</h2>
    </header>
    <div className="mental-public__columns">
      {section !== 'media' && <div className="mental-public__area">
        {!section && <h3>Bem-estar</h3>}
        <dl className="mental-public__metrics mental-public__metrics--mental">
          <div><dt>Felicidade</dt><dd>{decimal.format(state.happiness)}<span>/100</span></dd></div>
          <div><dt>Humor atual</dt><dd className="mental-public__mood">
            <span aria-hidden="true" data-tone={mood.priority >= 60 ? 'negative' : mood.priority > 0 ? 'positive' : 'neutral'} />
            {mood.label}
          </dd></div>
        </dl>
        {highlightedEffect ? <p className="mental-public__cause">
          {highlightedEffect.cause} · Expira em <GameDate date={highlightedEffect.effectiveEndsAt} />
        </p> : <p className="mental-public__cause">Sem efeito emocional ativo.</p>}
        <details className="mental-public__details">
          <summary>Por que estou assim?</summary>
          {effects.length > 0 ? <ul className="mental-public__effects">{effects.map((effect) =>
            <li key={effect.id}>
              <strong>{moodDefinitions[effect.mood].label}</strong><span>{effect.id === highlightedEffect?.id ? 'Em evidência' : 'Latente'}</span>
              <p>{effect.cause}</p>
              <p>Começou em <GameDate date={effect.startsAt} /> · Expira em <GameDate date={effect.effectiveEndsAt} /></p>
              {effect.effectiveEndsAt !== effect.endsAt && <p>Prazo original <GameDate date={effect.endsAt} /> · Reduzido pelo acompanhamento psicológico.</p>}
            </li>)}</ul> : <p>Os efeitos aparecem aqui quando um acontecimento muda o humor.</p>}
          {psychologist && <p>O acompanhamento psicológico neutraliza a penalidade técnica do humor negativo e reduz sua duração em um mês, com mínimo de um mês.</p>}
          <p>Os ajustes técnicos são temporários e ficam registrados no lance quando ele é preparado. Os atributos base são preservados.</p>
          {technicalPreview && technicalPreview.length > 0 && <dl className="mental-public__technical">
            {technicalPreview.map(({ label, base, effective }) => <div key={label}>
              <dt>{label}</dt><dd>{base} base → {effective} no lance</dd>
            </div>)}
          </dl>}
        </details>
        <details className="mental-public__details">
          <summary>Personalidade <span>{traits.length ? traits.join(' · ') : 'Perfil em construção'}</span></summary>
          <p>O perfil descreve suas atitudes ao longo da carreira.</p>
          <dl className="mental-public__axes">{axes.map(([id, label]) => <div key={id}>
            <dt>{label}</dt><dd><BarMetric label={label} value={state.personality.axes[id]} /></dd>
          </div>)}</dl>
        </details>
      </div>}
      {section !== 'wellbeing' && <div className="mental-public__area">
        {!section && <h3>Mídia</h3>}
        <dl className="mental-public__metrics">
          <div><dt>Fama</dt><dd>{integer.format(state.fame)}<span>/100</span></dd></div>
          <div><dt>Seguidores</dt><dd>{integer.format(state.followers)}</dd></div>
          <div><dt>Confiança pública</dt><dd><BarMetric label="Confiança pública" value={state.publicTrust} /></dd></div>
        </dl>
        {openIncidents.length > 0 && <div className="mental-public__incidents">
          <h4>Ocorrências em andamento</h4>
          {busy && openIncidents.some((incident) => incident.phase === 'publication') && <p>Pause o calendário ou conclua a decisão atual para responder.</p>}
          <CareerList label="Páginas de ocorrências ativas" empty="" items={openIncidents} pageSize={4} render={(incident) =>
            <IncidentCard key={incident.id} incident={incident} obligation={incident.obligationId ? obligations.get(incident.obligationId) : undefined}
              busy={busy} onRespond={onRespond} />} />
        </div>}
        {closedIncidents.length > 0 && <details className="mental-public__details">
          <summary>Histórico de ocorrências <span>{integer.format(closedIncidents.length)}</span></summary>
          <div className="mental-public__incidents">
            <CareerList label="Páginas do histórico de mídia" empty="" items={closedIncidents} pageSize={5} render={(incident) =>
              <IncidentCard key={incident.id} incident={incident} obligation={incident.obligationId ? obligations.get(incident.obligationId) : undefined}
                busy={busy} onRespond={onRespond} />} />
          </div>
        </details>}
        {!incidents.length && <p>Sem ocorrências na mídia.</p>}
      </div>}
    </div>
  </section>;
}
