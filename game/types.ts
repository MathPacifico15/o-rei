export type Position = "GOL" | "MEI" | "ATA";
export type AttributeKey =
  | "reflexo" | "elasticidade" | "posicionamento" | "saida" | "lideranca" | "fisico"
  | "velocidade" | "passe" | "finalizacao" | "drible" | "cabecada" | "forca";

export type Attributes = Record<AttributeKey, number>;

export type Rarity = "raro" | "epico" | "lendario";
export type ContractRole = "promessa" | "rotacao" | "titular" | "estrela";
export type ShopItemId = "campanha" | "treino" | "chef" | "fisio" | "psicologo" | "preparador" | "empresario" | "chuteiras" | "ferias" | "suplementacao" | "analista" | "familia" | "imprensa" | "carro" | "casa" | "mansao" | "ilha" | "bairro" | "academia" | "apartamento" | "publicista";

export interface Club {
  id: string;
  name: string;
  country: string;
  leagueId: string;
  /** Competitions entered by this real club in the frozen catalogue edition. */
  competitionIds?: string[];
  crest: string;
  strength: number;
  /** Potencial da formação juvenil, entre 0 e 100. */
  youthPotential?: number;
  reputation: number;
  budget: number;
  style: "posse" | "vertical" | "defensivo" | "pressao";
  rivals: string[];
}

export interface Competition {
  id: string;
  name: string;
  country: string;
  /** Unicode flag shown wherever the player chooses this competition. */
  flag: string;
  tier: number;
  kind: "league" | "cup" | "continental" | "international" | "state";
  season: "calendar" | "european";
  prestige: number;
  /** A club can be chosen here when starting a career. Cups are calendar-only. */
  selectable: boolean;
  /** Fixed club total for the catalogue edition; makes missing clubs a release error. */
  expectedClubCount?: number;
}

export interface Player {
  id: string;
  happiness?: number;
  fatigue?: number;
  followers?: number;
  name: string;
  avatar?: import('./avatar').AvatarIdentity;
  nationality: string;
  position: Position;
  secondaryPosition?: Position;
  preferredFoot: "Direito" | "Esquerdo" | "Ambidestro";
  heightCm: number;
  shirtNumber: number;
  age: number;
  clubId: string;
  attributes: Attributes;
  form: number;
  fame: number;
  salary: number;
  marketValue: number;
  games: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  saves: number;
  titles: string[];
  awards: string[];
  clubIdolatry: Record<string, number>;
  judasAt: string[];
  injuries: number;
  benchAppearances?: number;
  nationalTeamGames?: number;
  nationalTeamGoals?: number;
  nationalTeamAssists?: number;
}

export interface ContractOffer {
  offerId?: string;
  expiresAt?: string;
  startsAt?: string;
  endsAt?: string;
  signingBonus?: number;
  promisedMinutes?: number;
  monthlyBudget?: number;
  clubId: string;
  monthlySalary: number;
  seasons: number;
  role: ContractRole;
  /** Percentual de partidas que o clube espera que o atleta dispute. */
  expectedMinutes: number;
  idolatryChange: number;
  kind?: "transfer" | "loan";
}
export interface MarketWindow {
  withdrawnOfferIds?: string[];
  season: number;
  offers: ContractOffer[];
  renewal: ContractOffer;
  phase?: "preference" | "offers";
  kind?: "transfer" | "loan";
  preferredCountry?: string;
  seed?: number;
}
export interface CareerContract {
  id?: string;
  startsAt?: string;
  endsAt?: string;
  signingBonus?: number;
  promisedMinutes?: number;
  clubId: string;
  monthlySalary: number;
  seasonsRemaining: number;
  role: ContractRole;
  expectedMinutes: number;
}

export interface LoanSpell {
  parentClubId: string;
  returnSeason: number;
  parentContract?: CareerContract;
}

export interface LeagueTableEntry {
  clubId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  position: number;
  /** Sorteio técnico persistente usado somente após todos os desempates esportivos. */
  tieBreaker?: number;
}

export interface LeagueTable {
  competitionId: string;
  season: number;
  entries: LeagueTableEntry[];
  promotionPlaces: number;
  relegationPlaces: number;
  promotionPlayoff?: { from: number; to: number };
}

export interface NationalTeamCampaign {
  competitionId?: string;
  competition: string;
  phase: string;
  games: number;
  goals: number;
  assists: number;
  qualified: boolean;
  title?: string;
  category?: "sub20" | "olympic" | "senior";
}

export interface ShopState {
  purchases?: import('./shop-rules').ShopPurchase[];
  subscriptions?: import('./shop-rules').ShopSubscription[];
  expires?: Partial<Record<ShopItemId, number>>;
  ownedPermanent: ShopItemId[];
  activeSeasonal: ShopItemId[];
  freeUses: ShopItemId[];
}

export interface ClubCareerRecord {
  clubId: string;
  titles: string[];
}

/** Movimento anual aguardando a decisão do minigame do jogador. */
export interface PendingDivisionSettlement {
  country: string;
  playerClubId: string;
  playerLeagueId: string;
}

/** A move earned at the end of the named season, applied to the following edition. */
export interface DivisionMovement {
  season: number;
  clubId: string;
  from: string;
  to: string;
}

/** Valores que evoluem somente dentro da carreira, sem mudar o catálogo base. */
export interface ClubDynamics {
  strength: number;
  reputation: number;
  budget: number;
  titles: number;
}

export interface RandomCareerStart {
  seed: number;
  position: Position;
  club: Club;
  league: Competition;
  nationality: string;
  preferredFoot: Player["preferredFoot"];
  heightCm: number;
  shirtNumber: number;
}

export interface UpgradeCard {
  id: string;
  rarity: Rarity;
  name: string;
  changes: Partial<Attributes>;
  eligible: Position[];
}

export interface CareerEvent {
  id: string;
  templateId?: string;
  templateVersion?: number;
  npcId?: string;
  contentFlags?: readonly ('friendship-only' | 'infidelity' | 'severe-crisis' | 'fictional-press')[];
  title: string;
  copy: string;
  sponsor?: { name: string; logo: string };
  context?: string;
  mentalTemplate?: 'press-rumor' | 'press-publication' | 'press-contract' | 'press-obligation';
  choices: Array<{ label: string; fame?: number; idolatry?: number; form?: number; salary?: number; injuryWeeks?: number }>;
}

/** A final generated from clubs that can plausibly take part in that cup. */
export interface CupFinal {
  competitionId: string;
  competitionName: string;
  opponentClubId: string;
  opponentClubName: string;
  /** Undefined while the minigame has not decided the final yet. */
  won?: boolean;
  stakes?: "cup" | "promotion" | "relegation" | "continental" | "titleAndPromotion" | "campaign";
  targetLeagueId?: string;
  /** A primeira decisão é pelo título; ao perdê-la, abre o jogo de acesso. */
  phase?: "title" | "access";
  /** Finais de seleções atualizam o histórico nacional, não o clube. */
  scope?: "club" | "national";
  campaignId?: string;
  /** Partida de uma campanha longa, como Copa do Mundo ou Super Mundial. */
  campaignMatchIndex?: number;
  campaignDifficulty?: number;
  /** Identidade estável da decisão; impede conclusão e recompensa duplicadas. */
  decisionId?: string;
  /** Mundiais usam a mesma modalidade em toda a edição. */
  worldStage?: "group" | "knockout";
  attempt?: "regulation" | "penalties";
  /** Sorteio de 50% congelado quando a campanha é criada. */
  rescueAvailable?: boolean;
  /** Legado de saves anteriores; a pressão atual é calculada pelo contexto da decisão. */
  worldCupDifficulty?: "easy" | "standard" | "hard" | "veryHard";
}

/** Escolha anual de evolução natural, separada das cartas de treino. */
export type EvolutionFocus = "assinatura" | "estilo" | "liderancaFisica";
export interface SeasonEvolution {
  season: number;
  age: number;
  points: number;
  mode: "normal" | "generational";
  available: EvolutionFocus[];
  focus?: EvolutionFocus;
  gains?: Partial<Attributes>;
  bonusSignature?: boolean;
  cardGains?: Partial<Attributes>;
  ageLosses?: Partial<Attributes>;
  titlePoints?: number;
  ovrBefore?: number;
  ovrAfter?: number;
}

export type CampaignStatus = "scheduled" | "active" | "eliminated" | "final" | "champion";
export type CampaignMatchResult = "pending" | "won" | "drawn" | "lost";
export interface CampaignMatch {
  id?: string;
  phase: string;
  opponentId?: string;
  opponentName: string;
  playerGoals?: number;
  opponentGoals?: number;
  result: CampaignMatchResult;
  playable?: boolean;
  difficulty?: number;
  penaltyShootout?: "pending" | "won" | "lost";
}
export interface CampaignQualification {
  competitionId: string;
  source: string;
}
export interface SeasonCampaign {
  id: string;
  competitionId: string;
  competitionName: string;
  category: "league" | "state" | "cup" | "supercup" | "continental" | "world" | "national";
  qualification: CampaignQualification;
  status: CampaignStatus;
  phase: string;
  matches: CampaignMatch[];
  prize: number;
  title?: string;
  groupTable?: Array<{ name: string; points: number; goalDifference: number; goalsFor: number; position: number }>;
  groupName?: string;
  format?: "world-48" | "club-world-32";
  participants?: Array<{ id: string; name: string; qualification: string; group?: string }>;
  groups?: Array<{ name: string; participantIds: string[] }>;
}
export interface CampaignResult extends SeasonCampaign {
  consequence?: string;
  clubId?: string;
}

export interface CareerTrophy {
  id: string;
  editionId: string;
  competitionId: string;
  winnerId: string;
  seasonId: string;
  date: string;
  scope: 'club' | 'national' | 'youth';
  name: string;
}

export interface SeasonResult {
  trophies?: CareerTrophy[];
  awardId?: string;
  stintPerformance?: Array<import('./calendar-fixtures').ClubStint & ClubSeasonPerformance>;
  calendarEndDate?: string;
  clubPerformance?: Record<string, ClubSeasonPerformance>;
  season: number;
  games: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  title?: string;
  award?: string;
  injuryWeeks: number;
  event?: CareerEvent;
  events: CareerEvent[];
  finalOpportunity: boolean;
  cupFinal?: CupFinal;
  /** Torneio de seleções disputado automaticamente ao atingir OVR 82. */
  nationalTeamCompetition?: string;
  /** Preenchido apenas quando o jogador conquista o torneio de seleções. */
  nationalTeamTitle?: string;
  leaguePosition?: number;
  leaguePoints?: number;
  benchAppearances?: number;
  nationalTeamCampaign?: NationalTeamCampaign;
  leagueId?: string;
  leagueName?: string;
  clubId?: string;
  rating?: number;
  annualEarnings?: number;
  titles?: string[];
  access?: "pending" | "promoted" | "stayed";
  relegated?: boolean;
  consequences?: string[];
  phaseReached?: string;
  opponentName?: string;
  /** Snapshot imutável da situação no começo da temporada. */
  division?: number;
  contractRole?: ContractRole;
  contractMonthlySalary?: number;
  calendar?: Array<{ competition: string; phase: string; opponent?: string }>;
  campaigns?: CampaignResult[];
  finals?: CupFinal[];
  evolution?: SeasonEvolution;
}

export interface ClubSeasonPerformance {
  games: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  titles?: string[];
}

export interface CareerState {
  contentIntensity?: 'standard' | 'gentle';
  hideNightclub?: boolean;
  contentHistory?: Array<{ eventId: string; templateId: string; version: number; season: number; date: string; choice: number; npcId?: string }>;
  retirement?: { date: string; age: number };
  annualCardSeason?: number;
  eligibility?: import('./eligibility').CareerEligibility;
  contractHistory?: CareerContract[];
  mentalPublic?: import('./mental-public').MentalPublicState;
  /** Pessoas e cenas sociais preservadas entre temporadas. Ausente em saves anteriores. */
  socialLife?: import('./social-life').SocialLife;
  /** Agenda datada da temporada em andamento. Ausente em saves antigos. */
  datedSeason?: import('./calendar-career').DatedSeasonState;
  /** Segmentos de clube preservados nas viradas e transferências. */
  clubStints?: import('./calendar-fixtures').ClubStint[];
  attentionHistory?: import('./calendar-budget').AttentionBudget[];
  monthlyLedger?: import('./calendar-budget').MonthlyState['ledger'];
  walletEntries?: import('./wallet').WalletEntry[];
  rouletteBets?: import('./leisure').RouletteBet[];
  outings?: import('./leisure').Outing[];
  /** Último dia civil fechado; impede retorno ou salto de meses ao mudar de calendário. */
  lastCalendarDate?: string;
  /** Somente carreiras criadas após a v2 têm este fluxo; ausente significa atleta profissional legado. */
  onboarding?: {
    version: 1;
    stage: 'trial' | 'debut' | 'complete';
    trial: import('./onboarding').TrialState;
    profile: import('./onboarding').TrialProfile;
    youth?: import('./onboarding').YouthRecord;
    debut?: import('./special3d').MatchMomentResult;
    debutMomentId?: string;
    /** Frozen at promotion. Older ongoing debuts keep their original base attributes. */
    debutAttributesSnapshot?: Attributes;
    debutRating?: number;
    debutMissedForInjury?: { date: string; availableOn: string };
    sportsMomentsUsed?: number;
  };
  evolutionRulesVersion?: 2;
  initialClubId?: string;
  cardEvolution?: { season:number; gains:Partial<Attributes>; losses:Partial<Attributes>; ovrBefore:number };
  /** Number of contract renewals accepted during this career. */
  renewalCount?: number;
  /** Finals outside world campaigns follow this permanent career identity. */
  playStyle?: import('./decision-selection').PlayStyle;
  miniGameHistory?: Array<{ season: number; decisionId: string; gameId: import('./minigames').MiniGameId }>;
  cardRedraws?: { used: number; lastSeason: number; nonce: number };
  /** Maior vínculo atingido: homenagens permanecem após uma transferência. */
  clubMilestones?: Record<string, number>;
  financialLedger?: Array<{season:number;label:string;amount:number}>;
  negotiatedOffers?: string[];
  exitRequests?: number;
  seed: number;
  season: number;
  player: Player;
  history: SeasonResult[];
  /** Histórico preciso de títulos por clube, criado em novas carreiras. */
  clubHistory: ClubCareerRecord[];
  currentCompetition: string;
  /** Carreira normal ou com a vantagem inicial de Craque Geracional. */
  mode?: "normal" | "generational";
  /** Saldo pessoal do atleta, em dólares. */
  balance: number;
  contract: CareerContract;
  loan?: LoanSpell;
  /** Divisão atual de cada clube dentro desta carreira. */
  leagueAssignments: Record<string, string>;
  divisionMovements?: DivisionMovement[];
  leagueTables: Record<string, LeagueTable>;
  /** A pirâmide do país do jogador só fecha após acesso/permanência. */
  pendingDivisionSettlement?: PendingDivisionSettlement;
  shop: ShopState;
  nationalTeam: { games: number; goals: number; assists: number; titles: string[] };
  originCountry: string;
  highestOvr: number;
  marketWindow?: MarketWindow;
  marketAfterLoan?: MarketWindow;
  /** Ajustes de força persistentes, sem mutar o catálogo global. */
  clubStrengthAdjustments?: Record<string, number>;
  recentEventIds?: string[];
  recentCardIds?: string[];
  clubDynamics?: Record<string, ClubDynamics>;
  /** Títulos anteriores que liberam copas continentais e supercopas. */
  clubHonors?: Record<string, string[]>;
  /** Transferência já assinada, aguardando a data de apresentação. */
  pendingTransfer?: ContractOffer;
  /** Especialização escolhida na pré-temporada. */
  careerProfile?: string;
  saveVersion?: number;
  /** Vagas conquistadas para o calendário seguinte, por clube. */
  campaignQualifications?: Record<string, CampaignQualification[]>;
  /** Campeões necessários para montar supercopas e ciclos do Mundial. */
  competitionWinners?: Record<string, Array<{ clubId: string; season: number }>>;
  /** Radar de Evolução pendente: a temporada não avança sem esta escolha. */
  pendingEvolution?: SeasonEvolution;
  lastEvolutionFocus?: EvolutionFocus;
  evolutionFocusStreak?: number;
  /** Um Mundial escolhe um minigame exclusivo e o mantém até a sua final. */
  campaignMiniGames?: Record<string, import("./minigames").MiniGameId>;
  /** Evita que a mesma decisão volte em finais imediatamente seguidas. */
  recentMiniGameIds?: import("./minigames").MiniGameId[];
  /** Decisões já consumidas continuam bloqueadas mesmo após recarregar o save. */
  resolvedDecisionIds?: string[];
  /** Última modalidade usada em cada tipo de Mundial, para variar a edição seguinte. */
  lastWorldMiniGames?: Partial<Record<"wc" | "cwc", import("./minigames").MiniGameId>>;
}
