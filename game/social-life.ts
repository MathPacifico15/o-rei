import { calendarSeed } from './calendar-budget';

export interface SocialPerson {
  id: string; givenName: string; surname: string; born: string;
  avatar: { skin: string; hair: string; shirt: string };
  occupation: string; preference: 'conversa'|'futebol'|'musica';
  limits: string[]; affinity: number; trust: number; exposure: number;
  history: Array<{ eventId: string; date: string; choice: string; success: boolean }>;
}
export interface SocialLife { version: 1; people: SocialPerson[]; resolvedEventIds: string[];
  relationships?: import('./relationships').RelationshipState;
  family?: import('./family-life').FamilyLife;
}
export type SocialSceneKind = 'passeio'|'hobby'|'comunidade';
export interface SocialScenePlan { id: string; kind: SocialSceneKind; title: string; setup: string; prompt: string }
const first = ['Lia','Rafa','Camila','Davi','Joana','Caio','Nina','André'];
const last = ['Costa','Almeida','Rocha','Lima','Moura','Barros'];
const preferences = ['conversa','futebol','musica'] as const;
const clamp = (value: number) => Math.max(0, Math.min(100, value));

export function ensureSocialLife(life: SocialLife | undefined, seed: number, seasonId: string, date: string): SocialLife {
  if (life) {
    const year = Number(date.slice(0,4));
    const id = `npc:${seed}:season:${seasonId}`;
    const firstYear = Number(life.people[0]?.born.slice(0,4)) + 19;
    if (year <= firstYear + 1 || year % 2 !== 0 || life.people.length >= 8 || life.people.some((person) => person.id === id)) return life;
    const draw = (domain: string) => calendarSeed(seed, seasonId, domain, id, 0);
    const person: SocialPerson = { id, givenName: first[draw('name') % first.length], surname: last[draw('surname') % last.length],
      born: `${year-19}-03-15`, avatar: { skin: ['claro','medio','escuro','retinto'][draw('skin') % 4],
        hair: ['curto','crespo','medio'][draw('hair') % 3], shirt: ['verde','azul','dourado'][draw('shirt') % 3] },
      occupation: ['fotógrafa de bairro','professor de música','organizadora comunitária','bibliotecária'][draw('occupation') % 4],
      preference: preferences[draw('preference') % 3], limits: ['Respeitar sua privacidade'], affinity: 25, trust: 35, exposure: 0, history: [] };
    return { ...life, people: [...life.people, person] };
  }
  const draw = (domain: string) => calendarSeed(seed, seasonId, domain, 'social:friend', 0);
  return { version: 1, resolvedEventIds: [], people: Array.from({ length: 3 }, (_, index) => ({
    id: index === 0 ? `npc:${seed}:friend` : `npc:${seed}:contact:${index}`,
    givenName: first[(draw('name') + index * 3) % first.length], surname: last[(draw('surname') + index) % last.length],
    born: `${Number(date.slice(0,4))-19-index}-06-15`,
    avatar: { skin: ['claro','medio','escuro','retinto'][(draw('skin') + index) % 4],
      hair: ['curto','crespo','medio'][(draw('hair') + index) % 3], shirt: ['verde','azul','dourado'][(draw('shirt') + index) % 3] },
    occupation: ['estudante de fotografia','profissional de rádio','instrutor de música'][(draw('occupation') + index) % 3],
    preference: preferences[(draw('preference') + index) % 3], limits: ['Respeitar sua privacidade'],
    affinity: 35, trust: 40, exposure: 0, history: [],
  })) };
}

export function socialClue(preference: SocialPerson['preference']): string {
  return preference === 'futebol' ? 'Adora conversar sobre uma partida de bairro.'
    : preference === 'musica' ? 'Trouxe uma playlist para a tarde.' : 'Prefere uma conversa tranquila.';
}

/** The season gets a stable situation; choosing a contact is up to the player. */
export function socialScenePlan(seed: number, seasonId: string, eventId: string): SocialScenePlan {
  const kinds: SocialSceneKind[] = ['passeio','hobby','comunidade'];
  const kind = kinds[calendarSeed(seed, seasonId, 'social-scene-kind', eventId, 0) % kinds.length];
  const copy: Record<SocialSceneKind, { title: string; setup: string; prompt: string }> = {
    passeio: { title: 'Uma tarde fora do estádio', setup: 'Vocês encontram uma pausa entre as viagens e passeiam pela cidade.', prompt: 'Uma conversa começa. Qual assunto combina com a pista?' },
    hobby: { title: 'Atividade na folga', setup: 'Uma atividade simples abre espaço para se conhecerem melhor.', prompt: 'Escolha como participar sem atropelar a preferência da outra pessoa.' },
    comunidade: { title: 'Encontro no bairro', setup: 'Um encontro comunitário reúne amigos e conhecidos fora do campo.', prompt: 'Encontre um jeito de se aproximar durante a atividade.' },
  };
  return { id: eventId, kind, ...copy[kind] };
}

export function resolveSocialScene(life: SocialLife, eventId: string, date: string, choice: string,
  answer: SocialPerson['preference'] | 'solo', personId = life.people[0]?.id): { life: SocialLife; success: boolean } {
  if (!eventId || life.resolvedEventIds.includes(eventId)) throw new Error('Cena social já concluída');
  const person = life.people.find((item) => item.id === personId);
  if (!person) throw new Error('Pessoa da cena ausente');
  const success = answer === 'solo' || answer === person.preference;
  return { success, life: { ...life, resolvedEventIds: [...life.resolvedEventIds, eventId],
    people: life.people.map((item) => item.id === person.id && answer !== 'solo' ? { ...item,
      affinity: clamp(item.affinity + (success ? 7 : 2)), trust: clamp(item.trust + (success ? 3 : 1)),
      history: [...item.history, { eventId, date, choice, success }] } : item) } };
}
