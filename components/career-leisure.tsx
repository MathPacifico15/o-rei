import { useEffect, useRef, useState } from 'react';
import type { CareerState } from '@/game/types';
import {
  finishOuting, nightclubPrice, outingBlock, outingCommitment, outingHappiness, placeRouletteBet, RHYTHM_BEATS,
  rouletteColor, rouletteLimit, rouletteSpins, seasonOutings, settleRouletteBet, startOuting,
  type Outing, type RouletteChoice,
} from '@/game/leisure';
import { walletDate, walletMoney } from '@/game/wallet';
import { CareerDate } from './career-panel-parts';
import { DecisionConfirmation } from './decision-confirmation';

export type WalletAction = (update: (current: CareerState) => CareerState) => Promise<boolean>;

const colors = { red: 'Vermelho', black: 'Preto', zero: 'Zero' };
export function RoulettePanel({ career, busy, onAction }: { career: CareerState; busy: boolean; onAction: WalletAction }) {
  const [stake, setStake] = useState('1');
  const [choice, setChoice] = useState<RouletteChoice>('red');
  const [retry, setRetry] = useState(false);
  const pending = career.rouletteBets?.find((bet) => bet.status === 'pending');
  const [open, setOpen] = useState(Boolean(pending));
  const latest = career.rouletteBets?.at(-1);
  const spins = rouletteSpins(career);
  const limit = rouletteLimit(career);
  const amount = Number(stake);
  useEffect(() => {
    if (!pending || busy || retry) return;
    const timer = window.setTimeout(() => {
      void onAction((state) => settleRouletteBet(state, pending.betId)).then((saved) => { if (!saved) setRetry(true); });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [pending, busy, retry, onAction]);
  return <details className="inline-event wallet-leisure" open={open || Boolean(pending)}
    onToggle={(e) => { if (!pending) setOpen(e.currentTarget.open); }}>
    <summary>Cassino fictício</summary>
    <p>Apenas saldo virtual do jogo. Vermelho e preto têm 18/37 de chance cada. O zero perde para as duas cores.</p>
    <p>Retorno bruto em uma vitória: 2×. Retorno médio teórico: 36/37 (97,30%).</p>
    <p>Saldo <strong>{walletMoney(career.balance)}</strong> · {spins} de 5 rodadas nesta temporada · Limite por rodada {walletMoney(limit)}</p>
    {pending && <div className="roulette-pending" role="status"><span aria-hidden="true" /> Rodada registrada. Revelando o resultado…</div>}
    {pending && retry && <button type="button" disabled={busy} onClick={() => setRetry(false)}>Revelar rodada registrada</button>}
    {latest?.status === 'settled' && <p role="status">Resultado {latest.outcome} · {colors[rouletteColor(latest.outcome)]}.
      {' '}Saldo da rodada {latest.ledgerCreditId ? '+' : '−'}{walletMoney(latest.stake)}.</p>}
    <fieldset disabled={busy || Boolean(pending) || limit < 1 || spins >= 5}>
      <legend>Rodada opcional</legend>
      <label>Cor <select value={choice} onChange={(e) => setChoice(e.target.value as RouletteChoice)}>
        <option value="red">Vermelho</option><option value="black">Preto</option>
      </select></label>
      <label>Valor <input type="number" min={1} max={limit} step={1} value={stake} onChange={(e) => setStake(e.target.value)} /></label>
      <button type="button" disabled={!Number.isInteger(amount) || amount < 1 || amount > limit}
        onClick={() => { void onAction((state) => placeRouletteBet(state, amount, choice, `bet:${state.season}:${spins + 1}`)); }}>Girar roleta</button>
    </fieldset>
  </details>;
}

const beatAt = (index: number) => 850 + index * 1000;
const roundLength = 15_250;
function RhythmRound({ outing, busy, onAction }: { outing: Outing; busy: boolean; onAction: WalletAction }) {
  const start = useRef(0);
  const hits = useRef(new Set<number>());
  const pad = useRef<HTMLButtonElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(true);
  const [elapsed, setElapsed] = useState(-1);
  const [pause, setPause] = useState<'running' | 'paused' | number>('running');
  const laneFor = (index: number) => ((index * 7) ^ (index >> 1) ^ outing.id.length) % 2;
  useEffect(() => {
    if (elapsed < 0 || elapsed >= roundLength || pause !== 'running') return;
    const frame = requestAnimationFrame((now) => setElapsed(Math.min(roundLength, now - start.current)));
    return () => cancelAnimationFrame(frame);
  }, [elapsed, pause]);
  const started = elapsed >= 0;
  useEffect(() => {
    if (started) pad.current?.focus();
  }, [started]);
  useEffect(() => () => { void audio.current?.close(); }, []);
  useEffect(() => {
    const onHidden = () => {
      if (!document.hidden || !started) return;
      void audio.current?.suspend().catch(() => {});
      setPause('paused');
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [started]);
  useEffect(() => {
    if (typeof pause !== 'number') return;
    const timer = window.setTimeout(() => {
      if (pause > 1) { setPause(pause - 1); return; }
      if (document.hidden) { setPause('paused'); return; }
      start.current = performance.now() - elapsed;
      void audio.current?.resume().catch(() => {});
      setPause('running');
      pad.current?.focus();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [elapsed, pause]);
  const begin = () => {
    if (sound && typeof AudioContext !== 'undefined') {
      const context = new AudioContext();
      audio.current = context;
      void context.resume().then(() => {
        if (context.state === 'closed') return;
        const opening = context.currentTime;
        for (let index = 0; index < RHYTHM_BEATS; index++) {
          const at = opening + beatAt(index) / 1000;
          const note = context.createOscillator();
          const volume = context.createGain();
          note.frequency.value = laneFor(index) ? 660 : 440;
          volume.gain.setValueAtTime(.065, at);
          volume.gain.exponentialRampToValueAtTime(.001, at + .10);
          note.connect(volume).connect(context.destination);
          note.start(at);
          note.stop(at + .11);
        }
      }).catch(() => {});
    }
    start.current = performance.now();
    setElapsed(0);
  };
  const tap = (lane: number) => {
    if (!start.current || elapsed >= roundLength || pause !== 'running') return;
    const time = performance.now() - start.current;
    const beat = Math.round((time - beatAt(0)) / 1000);
    if (beat < 0 || beat >= RHYTHM_BEATS || lane !== laneFor(beat) || Math.abs(beatAt(beat) - time) > 260) return;
    hits.current.add(beat);
  };
  const finish = () => { void onAction((state) => finishOuting(state, outing.id, hits.current.size)); };
  return <div className="career-overlay" role="dialog" aria-modal="true" aria-labelledby="outing-rhythm-title">
    <section className="shop-wrap outing-rhythm" onKeyDown={(e) => {
      if (e.repeat || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault(); tap(e.key === 'ArrowRight' ? 1 : 0);
    }}>
      <h2 id="outing-rhythm-title">{outing.kind === 'friends' ? 'Ritmo com os amigos' : 'Pista de dança'}</h2>
      <p>Toque no lado certo quando a nota chegar à marca, ou use as setas ← e →.</p>
      {elapsed < 0 ? <>
        <label><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Som das batidas</label>
        <button type="button" autoFocus disabled={busy} onClick={begin}>Começar · 15 segundos</button>
      </>
        : <>
          <p>{hits.current.size} de {RHYTHM_BEATS} acertos · {Math.max(0, Math.ceil((roundLength - elapsed) / 1000))} s</p>
          {elapsed < roundLength && pause === 'paused' && <button type="button" onClick={() => setPause(3)}>Retomar ritmo</button>}
          {typeof pause === 'number' && <p role="status">Retomando em {pause}.</p>}
          <div className="rhythm-board" aria-hidden="true">
            {[0, 1].map((lane) => <div className="rhythm-lane" key={lane}>
              <span className="rhythm-target" />
              {Array.from({ length: RHYTHM_BEATS }, (_, index) => index).filter((index) => {
                const distance = beatAt(index) - elapsed;
                return laneFor(index) === lane && distance < 1400 && distance > -380 && !hits.current.has(index);
              }).map((index) => <span className="rhythm-note" key={index}
                style={{ top: `${75 - (beatAt(index) - elapsed) / 20}%` }} />)}
            </div>)}
          </div>
          <div className="rhythm-buttons">
            <button ref={pad} type="button" disabled={elapsed >= roundLength} onClick={() => tap(0)}>← Esquerda</button>
            <button type="button" disabled={elapsed >= roundLength} onClick={() => tap(1)}>Direita →</button>
          </div>
        </>}
      <button type="button" disabled={busy} onClick={finish}>{elapsed >= roundLength ? 'Registrar resultado' : 'Encerrar saída'}</button>
    </section>
  </div>;
}

export function OutingPanel({ career, busy, walletBusy, onAction }: {
  career: CareerState; busy: boolean; walletBusy: boolean; onAction: WalletAction;
}) {
  const [late, setLate] = useState(false);
  const [confirmNightclub, setConfirmNightclub] = useState(false);
  const [acceptedWarning, setAcceptedWarning] = useState<string>();
  const pending = career.outings?.find((outing) => outing.status === 'pending');
  const outings = seasonOutings(career);
  const last = outings.findLast((outing) => outing.status === 'complete');
  const nightclubBlock = outingBlock(career, 'nightclub');
  const friendsBlock = outingBlock(career, 'friends');
  const warning = late ? outingCommitment(career) : undefined;
  return <section className="wallet-leisure ore-outing" aria-label="Tempo livre">
    <header><h3>Tempo livre</h3><CareerDate date={walletDate(career)}/></header>
    <p>{outings.length} de 2 saídas nesta temporada · Intervalo de 90 dias</p>
    {outings.length < 2 && <p>Até +{outings.length === 0 ? 5 : 2} de felicidade conforme os acertos. Humor Feliz por um mês.</p>}
    {last && <p role="status">Última saída · {last.hits ?? 0}/{RHYTHM_BEATS} acertos · Bônus de felicidade +{outingHappiness(career, last, last.hits ?? 0)}
      {last.late && ' · +8 de fadiga'}</p>}
    {career.player.age >= 18 && !career.hideNightclub && <fieldset disabled={busy}>
      <legend>Boate</legend>
      <p>Entrada {walletMoney(nightclubPrice(career))} em saldo virtual.</p>
      <label><input type="checkbox" checked={late} onChange={(e) => { setLate(e.target.checked); setAcceptedWarning(undefined); }} /> Voltar tarde (+8 de fadiga)</label>
      {warning && <label><input type="checkbox" checked={acceptedWarning === warning}
        onChange={(e) => setAcceptedWarning(e.target.checked ? warning : undefined)} /> {warning} Quero sair mesmo assim.</label>}
      <button type="button" disabled={Boolean(nightclubBlock || (warning && acceptedWarning !== warning))}
        onClick={() => setConfirmNightclub(true)}>Ir à boate</button>
      {nightclubBlock && <p>{nightclubBlock}</p>}
    </fieldset>}
    <button type="button" disabled={busy || Boolean(friendsBlock)}
      onClick={() => { void onAction((state) => startOuting(state, 'friends')); }}>Encontrar amigos · Grátis</button>
    {friendsBlock && !pending && <p>{friendsBlock}</p>}
    {confirmNightclub && !pending && <DecisionConfirmation title="Confirmar saída à boate" confirmLabel="Pagar entrada"
      disabledReason={nightclubBlock ?? (warning && acceptedWarning !== warning ? warning : undefined)}
      onClose={() => setConfirmNightclub(false)} onConfirm={async () => {
        const saved = await onAction(state => startOuting(state, 'nightclub', late, acceptedWarning === warning));
        if (!saved) throw Error('A entrada não foi registrada. Confira saldo e disponibilidade antes de tentar novamente.');
      }}>
      <p>Entrada de {walletMoney(nightclubPrice(career))} em saldo virtual. Pagamento único.</p>
      <p>{late ? 'Voltar tarde acrescenta 8 de fadiga ao concluir a saída.' : 'Volta no horário habitual.'}</p>
      {warning && <p>{warning}</p>}
    </DecisionConfirmation>}
    {pending && <RhythmRound key={pending.id} outing={pending} busy={walletBusy} onAction={onAction} />}
  </section>;
}
