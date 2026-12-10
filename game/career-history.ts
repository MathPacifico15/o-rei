import type {CareerState,SeasonResult,ContractOffer} from './types';
import { cappedSalary, effectiveSalaryBounds, findSalaryClub } from './salary';
import { computeOvr } from './overall';
import { activateContract, changeSalarySegments, contractEnd, contractSeasonStart, datedContract, offerExpiryReason, renewalEffectiveStart, roleMinutes, signingBonusFor } from './contracts';
import { domainSeed } from './vnext';
export interface CareerStint {clubId:string;start:number;end:number;games:number;goals:number;assists:number;cleanSheets:number;titles:string[]}
export function rememberClubMilestones(state:CareerState):CareerState{
 const milestones={...state.clubMilestones};
 for(const [id,value]of Object.entries(state.player.clubIdolatry))milestones[id]=Math.max(milestones[id]??0,value);
 return {...state,clubMilestones:milestones};
}
export function careerStints(history:SeasonResult[]):CareerStint[]{
  const result: CareerStint[] = [];
  for (const season of history) {
    const records = season.clubPerformance ?? (season.clubId ? { [season.clubId]: { ...season,
      titles: (season.titles ?? (season.title ? [season.title] : [])).filter((name) => name !== season.nationalTeamTitle),
    } } : {});
    for (const [clubId, stats] of Object.entries(records)) {
      let stint = result.at(-1);
      if (!stint || stint.clubId !== clubId) {
        stint = { clubId, start: season.season, end: season.season, games: 0, goals: 0, assists: 0, cleanSheets: 0, titles: [] };
        result.push(stint);
      }
      stint.end = season.season;
      stint.games += stats.games;
      stint.goals += stats.goals;
      stint.assists += stats.assists;
      stint.cleanSheets += stats.cleanSheets;
      stint.titles.push(...(stats.titles ?? []));
    }
  }
  return result;
}
export function groupedTitles(titles:string[]){return Object.entries(titles.reduce<Record<string,number>>((r,t)=>({...r,[t]:(r[t]??0)+1}),{}));}
export function acceptRenewal(state:CareerState,offer:ContractOffer):CareerState {
  if (offer.clubId !== state.player.clubId) return state;
  const dated = state.datedSeason;
  const expired = offerExpiryReason(state, offer);
  if (expired) throw Error(expired);
  const startsAt = renewalEffectiveStart(state);
  const previous = datedContract(state, dated?.calendar.season.startDate ?? contractSeasonStart(state, state.player.clubId));
  const renewed = activateContract(previous, offer, startsAt);
  if (renewed === previous) return state;
  const monthly = renewed.datedSeason?.monthly;
  return { ...renewed,
    ...(state.evolutionRulesVersion === 2 && state.initialClubId === offer.clubId ? { renewalCount: (state.renewalCount ?? 0) + 1 } : {}),
    ...(renewed.datedSeason && monthly && startsAt <= renewed.datedSeason.calendar.season.endDate ? { datedSeason: { ...renewed.datedSeason, monthly: {
      ...monthly, monthlySalary: offer.monthlySalary, salarySegments: changeSalarySegments(previous, renewed.contract, startsAt),
    } } } : {}),
    marketWindow: undefined };
}

export function offerNegotiated(state: CareerState, offer: ContractOffer) {
  const played = state.negotiatedOffers ?? [];
  return played.includes(offer.offerId ?? `${state.season}:${state.marketWindow?.kind ?? 'transfer'}:${offer.clubId}`)
    || played.includes(`${state.season}:${state.marketWindow?.kind ?? 'transfer'}:${offer.clubId}`)
    || played.includes(`${state.season}:${offer.clubId}`);
}

export type NegotiationPriority = 'salary' | 'role' | 'duration' | 'minutes';
export function negotiateOffer(state: CareerState, clubId: string, legacyRandom: () => number,
  priority: NegotiationPriority = 'salary'): { state: CareerState; message: string } {
  const market = state.marketWindow;
  const offer = market?.offers.find((item) => item.clubId === clubId);
  if (!market || !offer || offerNegotiated(state, offer)) return { state, message: 'Esta oferta não permite outra negociação.' };
  const expired = market.season !== state.season ? 'A janela desta temporada expirou.' : offerExpiryReason(state, offer);
  if (expired) return { state, message: expired };
  const club = findSalaryClub(clubId);
  const ovr = computeOvr(state.player);
  const cap = club ? Math.min(effectiveSalaryBounds(state, club, ovr).maximum, offer.monthlyBudget ?? Infinity) : 0;
  if (priority === 'salary' && offer.monthlySalary >= cap)
    return { state, message: 'A proposta já atingiu o limite salarial. Você ainda pode assiná-la.' };
  if (priority === 'duration' && (offer.kind === 'loan' || offer.seasons >= 5))
    return { state, message: 'A duração máxima desta proposta já foi atingida.' };
  if (priority === 'role' && offer.role === 'estrela')
    return { state, message: 'A proposta já oferece o papel de estrela.' };
  if (priority === 'minutes' && (offer.promisedMinutes ?? offer.expectedMinutes) >= 95)
    return { state, message: 'A proposta já oferece a maior garantia disponível.' };
  const key = offer.offerId ?? `${state.season}:${market.kind ?? 'transfer'}:${clubId}`;
  const draw = offer.offerId ? domainSeed(state.seed, `market:${market.seed ?? state.season}`, 'negotiation', key, 0) / 0x1_0000_0000 : legacyRandom();
  const accepted = draw < .55;
  const withdrawn = draw >= .85;
  let changed = offer;
  if (accepted && priority === 'salary' && club) {
    const monthlySalary = Math.min(cap, Math.max(offer.monthlySalary, cappedSalary(state, club, offer.monthlySalary * 1.12, ovr)));
    changed = { ...offer, monthlySalary, signingBonus: offer.signingBonus
      ? Math.min(offer.signingBonus, signingBonusFor(monthlySalary, cap)) : offer.signingBonus };
  } else if (accepted && priority === 'duration') {
    const seasons = offer.seasons + 1;
    changed = { ...offer, seasons, ...(offer.startsAt ? { endsAt: contractEnd(offer.startsAt, seasons) } : {}) };
  } else if (accepted && priority === 'minutes') {
    const promisedMinutes = Math.min(95, (offer.promisedMinutes ?? offer.expectedMinutes) + 8);
    changed = { ...offer, promisedMinutes };
  } else if (accepted && priority === 'role') {
    const roles = ['promessa', 'rotacao', 'titular', 'estrela'] as const;
    const role = roles[roles.indexOf(offer.role) + 1];
    const expectedMinutes = roleMinutes(role);
    changed = { ...offer, role, expectedMinutes, promisedMinutes: Math.max(offer.promisedMinutes ?? 0, expectedMinutes) };
  }
  const offers = withdrawn ? market.offers.filter((item) => item !== offer)
    : market.offers.map((item) => item === offer ? changed : item);
  return { state: { ...state, negotiatedOffers: [...(state.negotiatedOffers ?? []), key], marketWindow: { ...market, offers } },
    message: accepted ? 'Contraproposta aceita. Confira os novos termos antes de assinar.'
      : withdrawn ? 'O clube retirou a proposta. As outras ofertas continuam disponíveis.'
        : 'O clube recusou a contraproposta, mas manteve a oferta original.' };
}
