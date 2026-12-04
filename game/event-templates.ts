import type { CareerEvent, CareerState } from './types';
import { calendarSeed } from './calendar-budget';

type Effects = Omit<CareerEvent['choices'][number], 'label' | 'salary'>;
type Eligibility = 'always' | 'birthday' | 'separated' | 'transfer' | 'friend' | 'last-seasons';
type Category = 'social' | 'dilemma';
type Choice = { label: string; effects: Effects };

export interface EventTemplate {
  id: string;
  version: number;
  category: Category;
  eligibility: Eligibility;
  requiresPlayable: boolean;
  interactionId: 'social-conversation' | 'career-choice';
  choices: readonly Choice[];
  followups: readonly { id: string; afterChoice?: number }[];
  priority: number;
  cooldown: number;
  ageGate: number;
  contentFlags: NonNullable<CareerEvent['contentFlags']>;
  displayText: { title: string; copy: string };
}

const choice = (label: string, effects: Effects): Choice => ({ label, effects });

function template(
  category: Category, id: string, title: string, copy: string, choices: readonly Choice[],
  options: Partial<Pick<EventTemplate, 'eligibility' | 'followups' | 'priority' | 'contentFlags' | 'ageGate'>> = {},
): EventTemplate {
  return {
    id, version: 1, category, eligibility: 'always', requiresPlayable: category === 'social',
    interactionId: category === 'social' ? 'social-conversation' : 'career-choice',
    choices, followups: [], priority: 0, cooldown: 2, ageGate: 0, contentFlags: [],
    displayText: { title, copy }, ...options,
  };
}

const friendship = (id: string, title: string, copy: string, meet: Choice, privateChoice: Choice,
  rest: number, options: Parameters<typeof template>[5] = {}) => template('social', id, title, copy,
  [meet, privateChoice, choice('Descansar e guardar a tarde para si', { form: rest })],
  { ...options, contentFlags: ['friendship-only'] });

export const eventTemplates = [
  template('social', 'open-afternoon', 'Uma tarde na cidade', 'Escolha com quem passar a tarde livre e quanto tempo reservar para você.',
    [choice('Passar a folga com alguém próximo', { form: 2, fame: 1 }),
     choice('Guardar parte da tarde para a família', { form: 3 }), choice('Descansar em casa', { form: 4 })]),
  friendship('birthday-invite', 'Um aniversário com seus amigos', 'Entre os compromissos do mês, chegou a hora de celebrar mais um ano.',
    choice('Reunir os amigos no bairro', { idolatry: 1, form: -1 }),
    choice('Combinar uma comemoração em casa', { form: 2 }), 3,
    { eligibility: 'birthday', followups: [{ id: 'birthday-thanks', afterChoice: 0 }] }),
  friendship('birthday-thanks', 'Obrigado pela presença', 'A lembrança da comemoração voltou quando vocês puderam conversar com calma.',
    choice('Agradecer pessoalmente e retribuir o convite', { form: 2, fame: -1 }),
    choice('Enviar uma lembrança em particular', { form: 1 }), 2, { eligibility: 'friend' }),
  friendship('friends-new-city', 'Primeira folga na nova cidade', 'Após a mudança de clube, as referências do cotidiano ainda são novas.',
    choice('Conhecer um campo comunitário com uma amizade', { idolatry: 2, form: -1 }),
    choice('Fazer uma chamada com as pessoas do antigo bairro', { form: 3 }), 4,
    { eligibility: 'transfer', followups: [{ id: 'friends-return-visit', afterChoice: 1 }] }),
  friendship('friends-return-visit', 'Visita de volta', 'Uma pessoa que manteve contato à distância conseguiu vir à sua cidade.',
    choice('Mostrar o bairro e apresentar a torcida local', { fame: 1, idolatry: 1, form: -2 }),
    choice('Organizar um programa reservado', { fame: -1, form: 2 }), 3, { eligibility: 'friend' }),
  friendship('separation-support', 'O tempo depois da separação', 'A rotina mudou. Uma amizade se oferece para ouvir como você está.',
    choice('Pedir companhia e conversar sobre a rotina', { form: 2 }),
    choice('Combinar horários claros para tratar de pendências por mensagem', { form: 1, fame: -1 }), 3,
    { eligibility: 'separated', ageGate: 18, followups: [{ id: 'friendship-routine', afterChoice: 0 }] }),
  friendship('friendship-routine', 'De volta à rotina com amigos', 'Uma amizade propõe retomar um hábito que vocês deixaram de lado.',
    choice('Reservar uma hora fixa de conversa depois do treino', { form: 2, idolatry: -1 }),
    choice('Convidar a pessoa para uma manhã com sua família', { form: 1, idolatry: 1 }), 3, { eligibility: 'friend' }),
  friendship('community-equipment', 'A caixa de equipamentos', 'A associação do bairro precisa separar material antes de abrir o campo.',
    choice('Ajudar na entrega pública', { idolatry: 2, fame: 1, form: -2 }),
    choice('Ajudar a separar o material em horário reservado', { idolatry: 1, form: 1 }), 3),
  friendship('shared-archive', 'A foto que ficou guardada', 'Vocês reencontram uma imagem do bairro e conversam sobre quem deve guardá-la.',
    choice('Deixar uma cópia no arquivo comunitário', { idolatry: 2, fame: 1 }),
    choice('Guardar a lembrança em família', { fame: -1, form: 1 }), 2),
  template('dilemma', 'return-after-transfer', 'Bilhete da antiga torcida', 'Uma carta do clube anterior chegou ao seu novo endereço.',
    [choice('Responder à carta em particular', { form: 2 }), choice('Publicar um agradecimento', { fame: 2, idolatry: -1 })],
    { eligibility: 'transfer', followups: [{ id: 'farewell-archive', afterChoice: 0 }] }),
  template('dilemma', 'farewell-archive', 'O que fica no clube', 'O arquivo esportivo quer registrar o que você aprendeu no futebol.',
    [choice('Ceder espaço aos colegas da sua geração', { idolatry: 2, fame: -1 }), choice('Contar uma passagem em primeira pessoa', { fame: 2, form: -1 })],
    { eligibility: 'last-seasons', priority: 1 }),
  template('dilemma', 'extra-drills', 'Última série do treino', 'A comissão oferece uma série extra entre duas partidas.',
    [choice('Completar a série mesmo cansado', { form: 4, injuryWeeks: 1 }), choice('Encerrar para preservar o corpo', { form: 1 })]),
  template('dilemma', 'captain-mediation', 'Quem conversa primeiro', 'O capitão pede ajuda para ouvir dois grupos antes de uma reunião.',
    [choice('Abrir espaço para os dois grupos', { idolatry: 2, form: -2 }), choice('Entregar as observações em particular', { form: 2 })]),
  template('dilemma', 'loan-mentoring', 'Recepção de um atleta recém-chegado', 'Um jogador novo está tentando entender as instruções da comissão.',
    [choice('Pedir ajuda ao grupo e traduzir a orientação', { idolatry: 3, form: -1 }), choice('Enviar a explicação gravada', { fame: -1, form: 1 })]),
  template('dilemma', 'unverified-message', 'Uma publicação sem prova', 'Um perfil ficcional publicou uma alegação não confirmada sobre seu atleta.',
    [choice('Pedir que a assessoria apure primeiro', { fame: -1, form: 1 }), choice('Dizer publicamente que a alegação está em apuração', { fame: 1, form: -1 })],
    { contentFlags: ['fictional-press'] }),
  template('dilemma', 'confirmed-schedule', 'O treino mudou no boletim', 'O boletim oficial do clube confirma uma mudança de horário. A agenda está apertada.',
    [choice('Reorganizar a rotina com a comissão', { form: 3, idolatry: -1 }), choice('Manter o trabalho voluntário antes do treino', { idolatry: 2, form: -2 })]),
  template('dilemma', 'charity-attribution', 'Crédito de uma ação solidária', 'O clube vai divulgar uma ação financiada e organizada pelo elenco.',
    [choice('Pedir crédito para o grupo inteiro', { idolatry: 3, fame: -1 }), choice('Dar a entrevista e citar quem ajudou', { fame: 3, form: -1 })]),
  template('dilemma', 'recovery-notes', 'O relatório de recuperação', 'O preparador sugere uma avaliação extra antes do próximo treino.',
    [choice('Fazer a avaliação no horário livre', { form: 3 }), choice('Manter o treino aberto e remarcar a consulta', { idolatry: 2, form: -1 })]),
] satisfies EventTemplate[];

type ContentHistoryEntry = NonNullable<CareerState['contentHistory']>[number];

export function eventTemplatePredecessor(state: CareerState, templateId: string): ContentHistoryEntry | undefined {
  const history = state.contentHistory ?? [];
  return history.findLast((record) => {
    if (state.season - record.season > 2 || history.some((item) => item.templateId === templateId && item.date >= record.date)) return false;
    const previous = eventTemplates.find((entry) => entry.id === record.templateId && entry.version === record.version);
    return previous?.followups.some(({ id, afterChoice }) => id === templateId && (afterChoice === undefined || afterChoice === record.choice));
  });
}

export function selectEventTemplate(state: CareerState, category: Category, seasonId: string, slot: string,
  excluded: ReadonlySet<string> = new Set()): EventTemplate {
  const history = state.contentHistory ?? [];
  const eligible = (entry: EventTemplate) => {
    if (state.player.age < entry.ageGate || excluded.has(entry.id)) return false;
    if (state.contentIntensity === 'gentle' && entry.contentFlags.some((flag) => flag === 'infidelity' || flag === 'severe-crisis')) return false;
    switch (entry.eligibility) {
      case 'birthday': return true;
      case 'friend': return state.socialLife?.people.some((person) => person.history.length > 0);
      case 'separated': return state.socialLife?.relationships?.items.some((item) => item.stage === 'ex');
      case 'transfer': return new Set(state.clubStints?.map((stint) => stint.clubId)).size >= 2 || Boolean(state.pendingTransfer);
      case 'last-seasons': return state.player.age >= 36;
      case 'always': return true;
    }
  };
  const available = eventTemplates.filter((entry) => entry.category === category && eligible(entry) &&
    (!eventTemplates.some((parent) => parent.followups.some(({ id }) => id === entry.id)) || eventTemplatePredecessor(state, entry.id)));
  const fresh = available.filter((entry) => !history.some((item) => item.templateId === entry.id && state.season - item.season <= entry.cooldown));
  const pool = fresh.length ? fresh : available;
  const followup = pool.find((entry) => eventTemplatePredecessor(state, entry.id));
  if (followup) return followup;
  if (category === 'social' && state.season % 2 === 0)
    return available.find((entry) => entry.id === 'open-afternoon') ?? pool[0];
  const priority = Math.max(...pool.map((entry) => entry.priority));
  const choices = pool.filter((entry) => entry.priority === priority);
  return choices[calendarSeed(state.seed, seasonId, `content:${category}`, slot, 0) % choices.length];
}

export function eventFromTemplate(entry: EventTemplate, id: string): CareerEvent {
  return { id, templateId: entry.id, templateVersion: entry.version, contentFlags: entry.contentFlags,
    ...entry.displayText, context: entry.category === 'social' ? 'vida social' : 'cotidiano',
    choices: entry.choices.map(({ label, effects }) => ({ label, ...effects })) };
}
