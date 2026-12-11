import type { ReactNode } from "react";
import type { Relationship } from "@/game/relationships";
import type { SocialPerson } from "@/game/social-life";
import { CareerDate } from "./career-panel-parts";
import "./narrative-ui.css";

const stageLabels: Record<Relationship["stage"], string> = {
  conhecidos: "Amizade", ficantes: "Ficando", namoro: "Namoro", noivado: "Noivado",
  casamento: "Casamento", pausa: "Vínculo em pausa", ex: "Vínculo encerrado",
};

export function narrativeRelationshipLabel(relationship?: Relationship) {
  return relationship ? stageLabels[relationship.stage] : "Contato";
}

export function narrativeDateOrder<T extends { date: string }>(items: readonly T[]) {
  return [...items].reverse().sort((a, b) => b.date.localeCompare(a.date));
}

const skinColors: ReadonlyMap<string, string> = new Map([
  ["claro", "#efbb99"], ["medio", "#c98d65"], ["escuro", "#995f43"], ["retinto", "#693e32"],
]);
const shirtColors: ReadonlyMap<string, string> = new Map([
  ["verde", "#41947c"], ["azul", "#598ce3"], ["dourado", "#d4a742"],
]);
const hairShapes: ReadonlyMap<string, string> = new Map([
  ["curto", "M8 21v-6a12 12 0 0 1 24 0v6l-4-7c-5 3-11 4-17 3z"],
  ["crespo", "M8 23l-2-4 1-5 3-2 1-5 5 1 4-3 4 3 5-1 1 5 3 2 1 5-2 4-4-6-4 1-4-2-4 2-4-1z"],
  ["medio", "M7 28V16a13 13 0 0 1 26 0v12l-5-3v-8c-6 0-10-2-12-5l-4 6v7z"],
]);

function NarrativePortrait({ avatar, initials }: { avatar?: SocialPerson["avatar"]; initials: string }) {
  const skin = skinColors.get(avatar?.skin ?? "");
  const shirt = shirtColors.get(avatar?.shirt ?? "");
  const hair = hairShapes.get(avatar?.hair ?? "");
  return <span className="narrative-person__initials" aria-hidden="true">
    {skin && shirt && hair ? <svg viewBox="0 0 40 40" width="40" height="40" focusable="false">
      <path fill={shirt} d="M3 40c1-7 7-11 17-11s16 4 17 11z" />
      <path fill={skin} d="M17 27h6v7a4 4 0 0 1-6 0z" />
      <path fill={skin} d="M9 15h22v8c0 5-5 9-11 9S9 28 9 23z" />
      <path fill="#211a1b" d={hair} />
      <path fill="#211a1b" d="M14 21h2v2h-2zm10 0h2v2h-2z" />
      <path d="M18 26q2 2 4 0" fill="none" stroke="#211a1b" strokeLinecap="round" />
    </svg> : initials || "?"}
  </span>;
}

export function NarrativePerson({ person, relationship, children }: {
  person?: Pick<SocialPerson, "givenName" | "surname" | "occupation"> & Partial<Pick<SocialPerson, "avatar">>;
  relationship?: Relationship;
  children?: ReactNode;
}) {
  const name = person ? [person.givenName, person.surname].filter(Boolean).join(" ") : "Pessoa sem registro de contato";
  const initials = person ? [person.givenName, person.surname].map(part => Array.from(part.trim())[0] ?? "").join("").toLocaleUpperCase("pt-BR") : "?";
  return <header className="narrative-person">
    <NarrativePortrait avatar={person?.avatar} initials={initials} />
    <div className="narrative-person__name">
      <b>{name}</b>
      {person?.occupation && <small>{person.occupation}</small>}
      {children}
    </div>
    <span className="narrative-tag">{narrativeRelationshipLabel(relationship)}</span>
  </header>;
}

export function NarrativeHistoryEntry({ id, date, children }: { id: string; date: string; children: ReactNode }) {
  return <div className="narrative-history-entry" data-history-id={id}>
    <CareerDate date={date} /><div>{children}</div>
  </div>;
}
