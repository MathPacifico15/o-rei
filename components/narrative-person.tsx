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

export function NarrativePerson({ person, relationship, children }: {
  person?: Pick<SocialPerson, "givenName" | "surname" | "occupation">;
  relationship?: Relationship;
  children?: ReactNode;
}) {
  const name = person ? [person.givenName, person.surname].filter(Boolean).join(" ") : "Pessoa sem registro de contato";
  const initials = person ? [person.givenName, person.surname].map(part => Array.from(part.trim())[0] ?? "").join("").toLocaleUpperCase("pt-BR") : "?";
  return <header className="narrative-person">
    <span className="narrative-person__initials" aria-hidden="true">{initials || "?"}</span>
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
