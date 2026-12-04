import type { CareerState, ShopItemId } from './types';
import { careerMentalState, recordCareerMentalEvent, technicalMomentAttributes, withCareerMental } from './career-mental';
import { postWallet, walletDate } from './wallet';
import { clubs, competitions } from './catalog';
import { activePurchase, activeSubscription, changeSubscription, injuryMultiplier, isResidence,
  isSubscription, salaryShopPrice, type ShopPurchase } from './shop-rules';
export interface ShopProduct { id: ShopItemId; name:string; icon:string; description:string; price:number; category:'Equipe'|'Temporada'|'Patrimônio'; duration?:number }
export const legacyShopProducts:ShopProduct[] = [
 {id:'chef',name:'Chef particular',icon:'🥗',description:'Preparação alimentar: +5 de forma na abertura de cada temporada.',price:420000,category:'Equipe'},
 {id:'fisio',name:'Fisioterapeuta pessoal',icon:'🛡',description:'Reduz o risco de lesão em 35%.',price:620000,category:'Equipe'},
 {id:'psicologo',name:'Psicólogo esportivo',icon:'🧠',description:'Remove a penalidade técnica do humor negativo e reduz sua validade em um mês, com mínimo de um mês. A felicidade segue seu próprio curso.',price:480000,category:'Equipe'},
 {id:'preparador',name:'Preparador físico',icon:'🏋',description:'+4 de preparo efetivo nas simulações, sem ultrapassar limites dos atributos.',price:700000,category:'Equipe'},
 {id:'empresario',name:'Representante dedicado',icon:'🤝',description:'As novas ofertas salariais podem aumentar até 15%, respeitando o limite do clube.',price:550000,category:'Equipe'},
 {id:'chuteiras',name:'Equipamento profissional',icon:'👟',description:'Bônus de 8% na produção de gols ou jogos sem sofrer gols por uma temporada.',price:35000,category:'Temporada',duration:1},
 {id:'ferias',name:'Recuperação programada',icon:'🌴',description:'+5 de forma na próxima preparação.',price:28000,category:'Temporada',duration:1},
 {id:'suplementacao',name:'Suporte nutricional',icon:'🥤',description:'+2 de preparo efetivo por duas temporadas.',price:32000,category:'Temporada',duration:2},
 {id:'analista',name:'Analista de vídeo',icon:'📊',description:'Bônus de 10% na criação de assistências; goleiros ganham leitura defensiva.',price:44000,category:'Temporada',duration:1},
 {id:'familia',name:'Visita da família',icon:'🏡',description:'+4 de forma na próxima preparação.',price:30000,category:'Temporada',duration:1},
 {id:'imprensa',name:'Assessoria de imprensa',icon:'🎙',description:'Orienta as opções da próxima coletiva. Consumida ao responder.',price:38000,category:'Temporada'},
 {id:'carro',name:'Carro esportivo',icon:'🚘',description:'+2 de fama na aquisição.',price:90000,category:'Patrimônio'},
 {id:'casa',name:'Casa própria',icon:'🏠',description:'+2 de forma por temporada.',price:150000,category:'Patrimônio'},
 {id:'mansao',name:'Residência com campo',icon:'🏟',description:'+3 de preparo efetivo e +2 de fama na aquisição.',price:900000,category:'Patrimônio'},
 {id:'ilha',name:'Refúgio particular',icon:'🏝',description:'+4 de fama na aquisição.',price:1400000,category:'Patrimônio'},
 {id:'bairro',name:'Campo do bairro',icon:'⚽',description:'+5 de idolatria na aquisição e +1 por temporada no clube atual.',price:750000,category:'Patrimônio'},
 {id:'academia',name:'Centro de formação',icon:'🏫',description:'+15 de fama na aquisição e até 20% nas propostas, respeitando o limite do clube.',price:1800000,category:'Patrimônio'},
].map(item => ({ ...item, price: item.price * 2 * (item.category === 'Patrimônio' ? 20 : item.category === 'Equipe' ? 8 : 3) })) as ShopProduct[];

const revised = {
  chuteiras: { name: 'Chuteiras profissionais', description: '+1 na finalização efetiva até o fim da temporada.', price: 500 },
  fisio: { name: 'Fisioterapia da temporada', description: 'Risco de lesão ×0,80 até o fim da temporada. Vale a melhor proteção disponível.', price: 2000, category: 'Temporada' },
  psicologo: { name: 'Psicólogo esportivo', description: 'Retira a penalidade técnica de humor negativo e reduz sua duração em um mês, com mínimo de um mês.', price: 200 },
  preparador: { name: 'Preparador físico', description: 'Recupera mais 5 de fadiga no fechamento de cada mês pago.', price: 300 },
  ferias: { name: 'Férias', description: '+5 de felicidade e −10 de fadiga, uma vez por temporada.', price: 500 },
  carro: { description: '+2 de fama na primeira aquisição.', price: 500_000 },
  casa: { description: 'Até +5 de felicidade na primeira aquisição. O bônus residencial anterior conta nesse total.', price: 1_200_000 },
  mansao: { name: 'Mansão', description: 'Residência de coleção, com efeito visual no patrimônio.', price: 6_000_000 },
} satisfies Partial<Record<ShopItemId, Partial<ShopProduct>>>;

export const shopProducts: ShopProduct[] = [
  ...legacyShopProducts.map((item) => ({ ...item, ...revised[item.id as keyof typeof revised] })),
  { id: 'apartamento', name: 'Apartamento', icon: '', description: 'Até +3 de felicidade na primeira aquisição. O bônus residencial anterior conta nesse total.', price: 250_000, category: 'Patrimônio' },
  { id: 'publicista', name: 'Publicista', icon: '', description: 'Reduz em 20% a perda de confiança em consequências públicas elegíveis.', price: 150, category: 'Equipe' },
];

export function shopPrice(state: CareerState, item: ShopProduct, date = walletDate(state)) {
  const id = item.id;
  return isSubscription(id) || id === 'chuteiras' || id === 'fisio' || id === 'ferias' ? salaryShopPrice(state, id, date) : item.price;
}

export function shopSeasonExpiry(state: CareerState, duration = 1) {
  const clubId = state.pendingTransfer?.clubId ?? state.player.clubId;
  const leagueId = state.leagueAssignments[clubId] ?? clubs.find((club) => club.id === clubId)?.leagueId;
  const europe = competitions.find((competition) => competition.id === leagueId)?.season === 'european';
  const finalDate = state.datedSeason?.calendar.season.endDate ?? (europe ? `${state.season}-06-30` : `${state.season}-12-31`);
  const first = new Date(Date.parse(`${finalDate}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return `${Number(first.slice(0, 4)) + duration - 1}${first.slice(4)}`;
}

export function shopMigrationMatrix(state: CareerState) {
  const ids = new Set([...state.shop.ownedPermanent, ...state.shop.activeSeasonal, ...state.shop.freeUses,
    ...Object.keys(state.shop.expires ?? {}) as ShopItemId[],
    ...(state.shop.purchases ?? []).filter((item) => item.legacy).map((item) => item.itemId)]);
  return [...ids].flatMap((id) => {
    const old = legacyShopProducts.find((item) => item.id === id);
    const archived = state.shop.purchases?.find((item) => item.legacy && item.itemId === id);
    const recorded = state.financialLedger?.findLast((item) => item.amount < 0 && item.label === old?.name);
    if (!archived && !recorded && state.shop.purchases?.some((item) => !item.legacy && item.itemId === id)) return [];
    const paid = archived?.pricePaid ?? (recorded ? -recorded.amount : null);
    const current = shopProducts.find((item) => item.id === id);
    const active = state.shop.ownedPermanent.includes(id) || state.shop.activeSeasonal.includes(id) || state.shop.freeUses.includes(id);
    return [{ id, old, current, paid, archived, active, season: recorded?.season,
      expirySeason: state.shop.expires?.[id], changed: Object.hasOwn(revised, id) }];
  });
}

export function currentResidence(state: CareerState): ShopPurchase | undefined {
  const owned = state.shop.purchases?.findLast((item) => isResidence(item.itemId) && !item.soldOn && !item.replacedOn);
  if (owned) return owned;
  const row = shopMigrationMatrix(state).find((item) => isResidence(item.id) && state.shop.ownedPermanent.includes(item.id));
  return row && { itemId: row.id, id: `legacy-property:${row.id}`, legacy: true, pricePaid: row.paid,
    date: row.season ? `${row.season}-01-01` : walletDate(state), season: row.season ?? state.season };
}

export function resaleValue(purchase: ShopPurchase) {
  return purchase.pricePaid === null ? null : Math.round(purchase.pricePaid * 70) / 100;
}

export function sellResidence(state: CareerState, purchaseId: string): CareerState {
  const property = currentResidence(state);
  if (!property || property.id !== purchaseId) throw Error('Residência indisponível.');
  const refund = resaleValue(property);
  if (refund === null) throw Error('O preço pago pela residência não consta no save.');
  const date = walletDate(state);
  const next = postWallet(state, { id: `resale:${property.id}`, date, kind: 'resale', sourceId: property.id, amount: refund });
  return archiveResidence(next, { ...property, soldOn: date });
}

function archiveResidence(state: CareerState, property: ShopPurchase): CareerState {
  return { ...state, shop: { ...state.shop, ownedPermanent: state.shop.ownedPermanent.filter((id) => id !== property.itemId),
    purchases: [...(state.shop.purchases ?? []).filter((item) => item.id !== property.id), property] } };
}

const homeBonus: Partial<Record<ShopItemId, number>> = { apartamento: 3, casa: 5 };
const oldFame: Partial<Record<ShopItemId, number>> = { ilha: 4, academia: 15 };
const newRules = new Set<ShopItemId>([...Object.keys(revised) as ShopItemId[], 'apartamento', 'publicista']);

export function purchaseBlock(state: CareerState, id: ShopItemId) {
  if (isSubscription(id)) {
    if (state.shop.ownedPermanent.includes(id)) return 'Benefício permanente legado';
    const subscription = state.shop.subscriptions?.find((entry) => entry.id === id);
    if (subscription?.status === 'paid') return 'Assinatura ativa';
    if (subscription?.status === 'suspended' && subscription.billedMonth === walletDate(state).slice(0, 7)) return 'Suspensa neste mês por saldo insuficiente';
    if (subscription?.status === 'canceled' && subscription.billedMonth === walletDate(state).slice(0, 7)
      && !activeSubscription(state, id)) return 'Disponível no próximo mês';
    return;
  }
  if (id === 'fisio' && injuryMultiplier(state) <= .65) return 'Proteção permanente superior ativa';
  if (id === 'ferias' && state.shop.purchases?.some((item) => item.itemId === id && item.season === state.season))
    return 'Férias já usadas nesta temporada';
  if (state.shop.ownedPermanent.includes(id) || state.shop.activeSeasonal.includes(id) || activePurchase(state, id))
    return 'Benefício já está ativo';
}

export function previewShopEffect(state: CareerState, id: ShopItemId): string | undefined {
  if (id === 'fisio') return `Risco ×${injuryMultiplier(state)} → ×${Math.min(injuryMultiplier(state), .8)}`;
  if (id === 'chuteiras') {
    const date = walletDate(state);
    const before = technicalMomentAttributes(state, date).finalizacao;
    const preview: CareerState = { ...state, shop: { ...state.shop, purchases: [...(state.shop.purchases ?? []),
      { id: 'preview', date, season: state.season, itemId: id, pricePaid: null }] } };
    return `Finalização efetiva ${before} → ${technicalMomentAttributes(preview, date).finalizacao}`;
  }
  const happiness = state.player.happiness ?? 65;
  const fatigue = state.player.fatigue ?? 0;
  if (id === 'ferias') return `Felicidade ${happiness} → ${Math.min(100, happiness + 5)} · Fadiga ${fatigue} → ${Math.max(0, fatigue - 10)}`;
  if (homeBonus[id]) return `Felicidade ${happiness} → ${Math.min(100, happiness + residenceHappiness(state, id))}`;
  if (id === 'preparador') return 'Recuperação mensal de fadiga 12 → 17';
  if (id === 'publicista') return 'Perda de confiança elegível de 100% → 80% do impacto';
  if (id === 'psicologo') return 'Penalidade técnica do humor negativo → 0 · Duração −1 mês';
  if (id === 'carro') return `Fama ${state.player.fame} → ${purchaseBlock(state, id) ? state.player.fame : Math.min(100, state.player.fame + 2)}`;
}

function residenceHappiness(state: CareerState, id: ShopItemId) {
  const previous = (state.shop.purchases ?? []).reduce((highest, item) =>
    Math.max(highest, item.legacy ? 0 : homeBonus[item.itemId] ?? 0), 0);
  return Math.max(0, (homeBonus[id] ?? 0) - previous);
}

export function purchaseProduct(state: CareerState, id: ShopItemId): CareerState {
  const item = shopProducts.find((entry) => entry.id === id);
  if (!item) throw Error('Produto inexistente.');
  const block = purchaseBlock(state, id);
  if (block) throw Error(block);
  const date = walletDate(state);
  if (isSubscription(id)) return changeSubscription(state, id, date, false);
  const property = isResidence(id) ? currentResidence(state) : undefined;
  if (property) state = resaleValue(property) === null
    ? archiveResidence(state, { ...property, replacedOn: date })
    : sellResidence(state, property.id);
  const price = shopPrice(state, item);
  const sourceId = `shop:${state.season}:${state.shop.purchases?.length ?? 0}:${id}`;
  const next = postWallet(state, { id: sourceId, sourceId, kind: 'purchase', amount: -price, date });
  const seasonal = item.category === 'Temporada';
  const legacyRules = !newRules.has(id);
  const purchase: ShopPurchase = { id: sourceId, itemId: id, date, season: state.season, pricePaid: price,
    ...(seasonal && id !== 'imprensa' && { expiresOn: shopSeasonExpiry(state, id === 'suplementacao' ? 2 : 1) }) };
  const player = { ...next.player, clubIdolatry: { ...next.player.clubIdolatry } };
  player.fame = Math.min(100, player.fame + (id === 'carro' ? 2 : oldFame[id] ?? 0));
  if (id === 'bairro') player.clubIdolatry[player.clubId] = Math.min(100, (player.clubIdolatry[player.clubId] ?? 0) + 5);
  const shop = { ...next.shop, purchases: [...(next.shop.purchases ?? []), purchase],
    ownedPermanent: legacyRules && !seasonal ? [...next.shop.ownedPermanent, id] : next.shop.ownedPermanent,
    activeSeasonal: legacyRules && seasonal ? [...next.shop.activeSeasonal, id] : next.shop.activeSeasonal,
    expires: legacyRules && item.duration ? { ...next.shop.expires, [id]: next.season + item.duration } : next.shop.expires };
  let result = withCareerMental({ ...next, player, shop }, { ...careerMentalState(next), fame: player.fame });
  const happinessDelta = id === 'ferias' ? 5 : residenceHappiness(state, id);
  if (happinessDelta) result = recordCareerMentalEvent(result, { id: sourceId, date, happinessDelta, cause: item.name });
  if (id === 'ferias') {
    const fatigue = Math.max(0, (result.player.fatigue ?? 0) - 10);
    const dated = result.datedSeason;
    result = { ...result, player: { ...result.player, fatigue },
      ...(dated && { datedSeason: { ...dated, monthly: { ...dated.monthly, fatigue } } }) };
  }
  return result;
}
