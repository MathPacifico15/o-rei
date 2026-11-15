import { useState } from 'react';
import type { CareerEvent, CareerState } from '@/game/types';
import { ensureSocialLife, socialClue, type SocialPerson } from '@/game/social-life';

export function SocialScene({ career, event, onChoose }: { career: CareerState; event: CareerEvent;
  onChoose: (index: number, answer: SocialPerson['preference']) => void }) {
  const dated = career.datedSeason;
  const planned = dated?.eventPlan.find((item) => item.id === event.id);
  const life = ensureSocialLife(career.socialLife, career.seed, dated?.calendar.season.id ?? `season:${career.season}`, planned?.date ?? `${career.season}-04-30`);
  const person = life.people[0];
  const [answer, setAnswer] = useState<SocialPerson['preference'] | null>(null);
  const [choice, setChoice] = useState(0);
  if (!person) return null;
  const options: Array<{ id: SocialPerson['preference']; text: string }> = [
    { id: 'conversa', text: 'Puxar uma conversa tranquila' },
    { id: 'futebol', text: 'Falar da partida de bairro' },
    { id: 'musica', text: 'Ouvir música juntos' },
  ];
  return <section className="inline-event" aria-label="Cena social jogável">
    <small>VIDA · ENCONTRO</small><h3>{person.givenName} {person.surname}</h3>
    <p>{person.occupation} · {socialClue(person.preference)}</p>
    <p>{event.copy}</p>
    <fieldset><legend>Escolha um assunto a partir da pista</legend>
      {options.map((option) => <button type="button" key={option.id} aria-pressed={answer === option.id}
        onClick={() => setAnswer(option.id)}>{option.text}</button>)}
    </fieldset>
    {answer && <p role="status">{answer === person.preference ? 'Você encontrou um assunto em comum.' : 'O assunto não encaixou; a conversa pode continuar.'}</p>}
    <label htmlFor={`social-choice-${event.id}`}>Como passar o restante da folga?</label>
    <select id={`social-choice-${event.id}`} value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
      {event.choices.map((item, index) => <option key={index} value={index}>{item.label}</option>)}
    </select>
    <button type="button" disabled={!answer} onClick={() => answer && onChoose(choice, answer)}>Concluir encontro</button>
  </section>;
}
