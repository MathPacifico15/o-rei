import { calendarSeed } from './calendar-budget';

export interface SocialPerson {
  id: string; givenName: string; surname: string; born: string;
  avatar: { skin: string; hair: string; shirt: string };
  occupation: string; preference: 'conversa'|'futebol'|'musica';
  limits: string[]; affinity: number; trust: number; exposure: number;
  history: Array<{ eventId: string; date: string; choice: string; success: boolean }>;
}
export interface SocialLife { version: 1; people: SocialPerson[]; resolvedEventIds: string[] }
const first = ['Lia','Rafa','Camila','Davi','Joana','Caio','Nina','André'];
const last = ['Costa','Almeida','Rocha','Lima','Moura','Barros'];
const preferences = ['conversa','futebol','musica'] as const;
const clamp = (value: number) => Math.max(0, Math.min(100, value));

export function ensureSocialLife(life: SocialLife | undefined, seed: number, seasonId: string, date: string): SocialLife {
  if (life) return life;
  const draw = (domain: string) => calendarSeed(seed, seasonId, domain, 'social:friend', 0);
  return { version: 1, resolvedEventIds: [], people: [{
    id: `npc:${seed}:friend`, givenName: first[draw('name') % first.length], surname: last[draw('surname') % last.length],
    born: `${Number(date.slice(0,4))-19}-06-15`,
    avatar: { skin: ['claro','medio','escuro','retinto'][draw('skin') % 4], hair: ['curto','crespo','medio'][draw('hair') % 3], shirt: ['verde','azul','dourado'][draw('shirt') % 3] },
    occupation: ['estudante de fotografia','profissional de rádio','instrutor de música'][draw('occupation') % 3],
    preference: preferences[draw('preference') % 3], limits: ['Respeitar sua privacidade'], affinity: 35, trust: 40, exposure: 0, history: [],
  }] };
}

export function socialClue(preference: SocialPerson['preference']): string {
  return preference === 'futebol' ? 'Adora conversar sobre uma partida de bairro.'
    : preference === 'musica' ? 'Trouxe uma playlist para a tarde.' : 'Prefere uma conversa tranquila.';
}

export function resolveSocialScene(life: SocialLife, eventId: string, date: string, choice: string,
  answer: SocialPerson['preference']): { life: SocialLife; success: boolean } {
  if (!eventId || life.resolvedEventIds.includes(eventId)) throw new Error('Cena social já concluída');
  const person = life.people[0];
  if (!person) throw new Error('Pessoa da cena ausente');
  const success = answer === person.preference;
  return { success, life: { ...life, resolvedEventIds: [...life.resolvedEventIds, eventId],
    people: life.people.map((item) => item.id === person.id ? { ...item,
      affinity: clamp(item.affinity + (success ? 7 : 2)), trust: clamp(item.trust + (success ? 3 : 1)),
      history: [...item.history, { eventId, date, choice, success }] } : item) } };
}
