"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  bestCompletedTrial,
  practiceTrialAction,
  promotionBand,
  retryTrial,
  scoreTrialAction,
  startTrial,
  submitTrialAction,
  trialChallenge,
  trialDomainSeed,
  trialScore,
  type TrialAction,
  type TrialState,
} from "@/game/onboarding";
import "./onboarding-trial.css";

interface OnboardingTrialProps {
  trial: TrialState;
  onUpdate: (next: TrialState) => void;
  onConfirm: () => void;
  clubName: string;
  playerName: string;
}

const laneNames = ["Esquerda", "Centro", "Direita"] as const;
const fieldTaskNames = { pass: "Passe", shot: "Chute", control: "Domínio" } as const;
const keeperTaskNames = { pass: "Reposição", shot: "Defesa", control: "Encaixe" } as const;
const tasks = [
  { id: "pass", weight: "30%" },
  { id: "shot", weight: "45%" },
  { id: "control", weight: "25%" },
] as const;
const markerPeriodMs = 2100;
const observationMs = 3_000;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The three controls use the same deterministic challenge for practice and the scored attempt. */
export function OnboardingTrial({ trial, onUpdate, onConfirm, clubName, playerName }: OnboardingTrialProps) {
  const [practicing, setPracticing] = useState(false);
  const practiceState = useMemo(() => ({ ...trial, seed: trialDomainSeed(trial.seed, "practice", `${trial.position}:${trial.attempt}`) }), [trial]);
  const challenge = useMemo(() => trialChallenge(practicing ? practiceState : trial), [practicing, practiceState, trial]);
  const [lane, setLane] = useState(1);
  const [power, setPower] = useState(60);
  const [marker, setMarker] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markerRef = useRef(0);
  const submittedRef = useRef<string | null>(null);
  const arenaRef = useRef<HTMLDivElement>(null);
  const tutorialHeading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const playing = trial.phase === "active" || (trial.phase === "tutorial" && practicing);
  const isKeeper = trial.position === "GOL";
  const taskNames = isKeeper ? keeperTaskNames : fieldTaskNames;

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let lastTime = 0;
    let elapsed = 0;
    const advance = (time: number) => {
      if (lastTime) elapsed += Math.min(64, time - lastTime);
      lastTime = time;
      const step = (elapsed % markerPeriodMs) / markerPeriodMs;
      const position = step <= 0.5 ? step * 2 : (1 - step) * 2;
      markerRef.current = position;
      setMarker(position);
      setElapsedMs(elapsed);
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    const resetClock = () => { lastTime = 0; };
    document.addEventListener("visibilitychange", resetClock);
    window.addEventListener("blur", resetClock);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", resetClock);
      window.removeEventListener("blur", resetClock);
    };
  }, [playing, challenge?.id]);

  useEffect(() => {
    if (trial.phase === "tutorial" && !playing) tutorialHeading.current?.focus();
    if (trial.phase === "active") arenaRef.current?.focus();
    if (trial.phase === "review") reviewHeading.current?.focus();
  }, [playing, trial.phase, trial.taskIndex, trial.attempt]);

  function resetRound() {
    setLane(1);
    setPower(60);
    setMarker(0);
    setElapsedMs(0);
    setFeedback(null);
    setError(null);
    markerRef.current = 0;
    submittedRef.current = null;
  }

  function makeAction(): TrialAction | undefined {
    if (!challenge) return undefined;
    const common = { actionId: `${challenge.id}:official`, timing: clamp(markerRef.current, 0, 1) };
    if (challenge.task === "pass") return { ...common, task: "pass", lane };
    if (challenge.task === "shot") return { ...common, task: "shot", sector: lane, power: power / 100 };
    return { ...common, task: "control" };
  }

  function takeAction() {
    if (!playing || !challenge || submittedRef.current === challenge.id) return;
    if (!practicing && elapsedMs < observationMs) return;
    const action = makeAction();
    if (!action) return;
    try {
      const score = practicing ? practiceTrialAction(practiceState, action) : scoreTrialAction(challenge, trial.position, action);
      if (practicing) {
        setFeedback(`Treino: ${score}/100. Esta nota não entra no resultado.`);
        return;
      }
      submittedRef.current = challenge.id;
      const next = submitTrialAction(trial, action);
      resetRound();
      submittedRef.current = challenge.id;
      setFeedback(`${taskNames[challenge.task]}: ${score}/100`);
      onUpdate(next);
    } catch (cause) {
      submittedRef.current = null;
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar a jogada.");
    }
  }

  function onArenaKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!playing || !challenge || event.target !== event.currentTarget) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); setLane((current) => Math.max(0, current - 1)); }
    if (event.key === "ArrowRight") { event.preventDefault(); setLane((current) => Math.min(2, current + 1)); }
    if (event.key === "ArrowUp" && challenge.task === "shot" && !isKeeper) { event.preventDefault(); setPower((current) => Math.min(100, current + 5)); }
    if (event.key === "ArrowDown" && challenge.task === "shot" && !isKeeper) { event.preventDefault(); setPower((current) => Math.max(0, current - 5)); }
    if (event.key === " " || event.key === "Enter") { event.preventDefault(); takeAction(); }
  }

  if (trial.phase === "review" || trial.phase === "confirmed") {
    const best = bestCompletedTrial(trial);
    const band = promotionBand(best.score);
    const attemptScores = trial.attempts.map(trialScore);
    return <main className="trial-shell">
      <section className="trial-wrap trial-review" aria-labelledby="trial-review-heading">
        <p className="trial-eyebrow">O REI · PENEIRA EM {clubName.toUpperCase()}</p>
        <h1 id="trial-review-heading" ref={reviewHeading} tabIndex={-1}>Seu começo está definido, {playerName}.</h1>
        <p>Todos chegam ao profissional. Seu desempenho define a trajetória inicial.</p>
        <div className="trial-score-hero">
          <div><span>NOTA GERAL / 100</span><strong>{best.score}</strong><b>{band.label}</b></div>
          <dl className="trial-promotion">
            <div><dt>Promoção</dt><dd>{band.age} anos</dd></div>
            <div><dt>Bônus técnico</dt><dd>+{band.technicalBonus}</dd></div>
            <div><dt>Bônus de fama</dt><dd>+{band.fameBonus}</dd></div>
          </dl>
        </div>
        <dl className="trial-score-grid" aria-label="Notas da tentativa mantida">
          {tasks.map(({ id, weight }) => <div key={id}>
            <dt>{taskNames[id]} <span>{weight} da nota</span></dt>
            <dd>{best.qualities[id]}<span>/100</span></dd>
          </div>)}
        </dl>
        <p className="trial-formula">
          <span>A média ponderada é arredondada.</span>
          <code>S = round(0,30 × {taskNames.pass.toLowerCase()} + 0,45 × {taskNames.shot.toLowerCase()} + 0,25 × {taskNames.control.toLowerCase()})</code>
        </p>
        {attemptScores.length === 2 && <section className="trial-attempt-review" aria-label="Comparação das tentativas">
          <ul>
            {attemptScores.map((score, index) => <li key={index}>
              {index + 1}ª tentativa · {score}/100{best.attemptIndex === index && <b>Mantida</b>}
            </li>)}
          </ul>
          {attemptScores[0] === attemptScores[1] && <p>Em caso de empate, vale a primeira tentativa.</p>}
        </section>}
        <div className="trial-actions">
          {trial.attempt === 1 && <button type="button" className="trial-button trial-button-secondary" onClick={() => { resetRound(); setPracticing(false); onUpdate(retryTrial(trial)); }}>REPETIR PENEIRA GRÁTIS</button>}
          <button type="button" className="trial-button trial-button-primary" disabled={trial.phase === "confirmed"} onClick={onConfirm}>CONTINUAR PARA A BASE</button>
        </div>
      </section>
    </main>;
  }

  return <main className="trial-shell">
    <section className="trial-wrap" aria-labelledby="trial-heading">
      <p className="trial-eyebrow">O REI · PENEIRA EM {clubName.toUpperCase()}</p>
      <div className="trial-heading"><div><h1 id="trial-heading" ref={tutorialHeading} tabIndex={-1}>Mostre como será o seu começo.</h1><p>{playerName}, faça três jogadas para definir o início da sua carreira. Todos chegam ao profissional.</p></div><span className="trial-attempt">TENTATIVA {trial.attempt} DE 2</span></div>
      <ol className="trial-progress" aria-label="Etapas da peneira">
        {tasks.map(({ id }, index) => <li key={id} className={index === trial.taskIndex ? "active" : index < trial.taskIndex ? "done" : ""} aria-current={index === trial.taskIndex ? "step" : undefined}>
          <span aria-hidden="true">{index < trial.taskIndex ? "✓" : index + 1}</span>
          <div>{taskNames[id]}{index < trial.taskIndex && <b>{trial.scores[id]}/100</b>}</div>
        </li>)}
      </ol>
      {trial.phase === "tutorial" && !practicing && <div className="trial-tutorial">
        <span className="trial-step-label">ANTES DE ENTRAR EM CAMPO</span>
        <h2>{isKeeper ? "Prepare a reposição e a defesa." : "Escolha a direção e acerte o tempo."}</h2>
        <p>O marcador branco vai e volta. Acione a jogada quando ele entrar na faixa dourada. Na {isKeeper ? "reposição e na defesa" : "jogada de passe e no chute"}, escolha também o setor destacado. {isKeeper ? "Seu treino inclui reposição, defesa e encaixe." : "No chute, ajuste a força para perto da marca indicada."}</p>
        <p>Use toque ou mouse. No teclado, as setas escolhem o setor e ajustam a força; Espaço executa a jogada. Observe cada lance por {observationMs / 1000} segundos antes de agir. O treino usa outra jogada e mostra sua nota sem registrá-la.</p>
        <div className="trial-actions"><button type="button" className="trial-button trial-button-secondary" onClick={() => { resetRound(); setPracticing(true); }}>TREINAR SEM PONTUAR</button><button type="button" className="trial-button trial-button-primary" onClick={() => { resetRound(); setPracticing(false); onUpdate(startTrial(trial)); }}>COMEÇAR PENEIRA</button></div>
      </div>}
      {playing && challenge && <div className="trial-play" ref={arenaRef} tabIndex={0} onKeyDown={onArenaKeyDown} aria-label={`${challenge.label}. Setas selecionam o setor; espaço executa a jogada.`}>
        <div className="trial-play-head"><span className="trial-step-label">{practicing ? "TREINO LIVRE · SEM PONTUAÇÃO" : `PROVA ${trial.taskIndex + 1} DE 3`}</span><h2>{challenge.label}</h2><p>{challenge.task === "pass" ? `Encontre o companheiro no setor ${laneNames[challenge.lane].toLowerCase()} e escolha o instante ${isKeeper ? "da reposição" : "do passe"}.` : challenge.task === "shot" ? isKeeper ? `Antecipe o chute no setor ${laneNames[challenge.lane].toLowerCase()} e defenda na hora certa.` : `Mire no setor ${laneNames[challenge.lane].toLowerCase()}, ajuste a força e finalize no momento certo.` : isKeeper ? "Acompanhe a bola e encaixe quando o marcador chegar à faixa." : "Receba a bola no instante indicado para um domínio limpo."}</p></div>
        <div className="trial-field" aria-hidden="true"><div className="trial-field-midline"/><div className="trial-field-circle"/><div className="trial-field-goal"/><div className={`trial-field-target trial-field-target-${challenge.lane}`}>{challenge.task === "pass" ? "9" : challenge.task === "shot" && isKeeper ? "●" : "◎"}</div><div className="trial-field-ball"/></div>
        {challenge.task !== "control" && <fieldset className="trial-lanes"><legend>{challenge.task === "pass" ? isKeeper ? "Direção da reposição" : "Direção do passe" : isKeeper ? "Lado da defesa" : "Direção do chute"}</legend><div>{laneNames.map((name, index) => <button key={name} type="button" className={lane === index ? "selected" : ""} aria-pressed={lane === index} onClick={() => setLane(index)}>{name}</button>)}</div></fieldset>}
        {challenge.task === "shot" && !isKeeper && <label className="trial-power">Força do chute: <strong>{power}%</strong><input type="range" min="0" max="100" step="1" value={power} onChange={(event) => setPower(Number(event.target.value))} /><span>Marca ideal: {Math.round(challenge.power * 100)}%</span></label>}
        <div className="trial-timing"><div className="trial-timing-label"><span>TEMPO DA JOGADA</span><span>{!practicing && elapsedMs < observationMs ? `Observe: ${Math.ceil((observationMs - elapsedMs) / 1000)}s` : "Acione na faixa dourada"}</span></div><div className="trial-timing-track" role="img" aria-label="Marcador móvel de precisão com faixa de acerto"><span className="trial-timing-target" style={{ left: `${(challenge.target - .055) * 100}%` }} /><span className="trial-timing-marker" style={{ left: `${marker * 100}%` }} /></div></div>
        <button type="button" className="trial-button trial-button-primary trial-play-action" disabled={!practicing && elapsedMs < observationMs} onClick={takeAction}>{!practicing && elapsedMs < observationMs ? `OBSERVE A JOGADA · ${Math.ceil((observationMs - elapsedMs) / 1000)}s` : `${challenge.actionLabel.toUpperCase()} · ESPAÇO`}</button>
        {feedback && <p className="trial-feedback" role="status">{feedback}</p>}
        {error && <p className="trial-error" role="alert">{error}</p>}
        {practicing && <button type="button" className="trial-button trial-button-secondary trial-start" onClick={() => { resetRound(); setPracticing(false); onUpdate(startTrial(trial)); }}>COMEÇAR PENEIRA VALENDO</button>}
      </div>}
    </section>
  </main>;
}

export default OnboardingTrial;
