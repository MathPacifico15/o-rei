"use client";

import { useId, type ReactNode } from "react";
import type { CareerState, Club } from "@/game/types";
import { computeOvr } from "@/game/overall";
import { careerMentalDate, careerMentalState, hasCareerPsychologist, technicalMomentAttributes } from "@/game/career-mental";
import { injuryUnavailableUntil } from "@/game/eligibility";
import { visibleMood } from "@/game/mental-public";
import { bootBonus } from "@/game/shop-rules";
import { AvatarPreview } from "./avatar-preview";
import "./athlete-card.css";

const playerPositions = { ATA: "Atacante", MEI: "Meio-campista", GOL: "Goleiro" };
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });

export function AthleteCard({ career, club, crest, leagueName, onOpenProfile }: {
  career: CareerState;
  club: Club;
  crest: ReactNode;
  leagueName?: string;
  onOpenProfile: () => void;
}) {
  const nameId = useId();
  const player = career.player;
  const date = careerMentalDate(career);
  const mental = careerMentalState(career);
  const psychologist = hasCareerPsychologist(career, date);
  const mood = visibleMood(mental, date, { psychologist });
  const recovery = injuryUnavailableUntil(career, date);
  const moment = career.datedSeason?.pendingMoment;
  const base = computeOvr(player);
  const effective = computeOvr({ ...player,
    attributes: moment ? { ...player.attributes, ...moment.effectiveAttributesSnapshot } : technicalMomentAttributes(career, date),
  });
  const sources = [`Felicidade ${decimal.format(mental.happiness)}/100`];
  if (mood.effect && mood.bonus !== 0) sources.push(mood.effect.cause);
  if (psychologist && mood.bonus < 0) sources.push("Penalidade de humor reduzida pelo psicólogo");
  if (career.shop.activeSeasonal.includes("suplementacao")) sources.push("Suplementação");
  else if (career.shop.ownedPermanent.includes("preparador")) sources.push("Preparador físico permanente");
  if (bootBonus(career, date)) sources.push("Chuteiras profissionais");

  return <section className="ore-athlete-card" aria-labelledby={nameId}>
    <div className="ore-athlete-card__header">
      <div className="ore-athlete-card__identity">
        <AvatarPreview identity={player.avatar} age={player.age} view="front"
          name={player.name} number={player.shirtNumber} className="ore-athlete-card__portrait" />
        <div className="ore-athlete-card__name">
          <h1 id={nameId}>{player.avatar?.nickname ?? player.name}</h1>
          <div className="ore-athlete-card__club">
            {crest}
            <p><strong>{club.name}</strong>{leagueName && <span>{leagueName}</span>}</p>
          </div>
          <p>{player.age} anos · {playerPositions[player.position]}</p>
          <button type="button" className="ore-athlete-card__profile" onClick={onOpenProfile} aria-label={`Abrir perfil de ${player.name}`}>
            Perfil <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>
      <div className="ore-athlete-card__ratings" aria-label={`OVR base ${base}, OVR efetivo ${effective}`}>
        <div><span>OVR base</span><strong>{base}</strong></div>
        <span aria-hidden="true">→</span>
        <div><span>{moment ? "OVR no lance" : "OVR efetivo"}</span><strong>{effective}</strong></div>
      </div>
    </div>
    <dl className="ore-athlete-card__status">
      <div>
        <dt>Físico</dt>
        <dd>{recovery
          ? <>Em recuperação até <time dateTime={recovery}>{dateFormatter.format(new Date(`${recovery}T12:00:00Z`))}</time></>
          : "Sem lesão ativa"}</dd>
        {player.fatigue !== undefined && <dd>Fadiga {decimal.format(player.fatigue)}/100</dd>}
      </div>
      <div>
        <dt>Mental</dt>
        <dd>{mood.label} · Felicidade {decimal.format(mental.happiness)}/100</dd>
        {mood.effect && <dd>{mood.effect.cause}</dd>}
      </div>
    </dl>
    <details className="ore-athlete-card__modifiers">
      <summary>{moment ? "Como o OVR do lance foi definido" : "O que afeta a nota efetiva"}</summary>
      {moment ? <p>Os atributos efetivos foram registrados no início deste lance.</p> : <ul>{sources.map((source) => <li key={source}>{source}</li>)}</ul>}
    </details>
  </section>;
}
