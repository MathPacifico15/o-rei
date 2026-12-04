import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { clubs } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, transferWithinCalendar } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { proratedMonthlySalary, closeCalendarMonth } = await vite.ssrLoadModule('/game/calendar-budget.ts');
  const { purchaseProduct, currentResidence, sellResidence, shopMigrationMatrix, shopPrice, shopProducts } = await vite.ssrLoadModule('/game/economy.ts');
  const { activePurchase, activeSubscription, cancelSubscription, injuryMultiplier, renewShopSubscriptions } = await vite.ssrLoadModule('/game/shop-rules.ts');
  const { creditTrophy, walletEntries, postCalendarWallet, postWallet, validateWallet } = await vite.ssrLoadModule('/game/wallet.ts');
  const { placeRouletteBet, settleRouletteBet, rouletteColor, rouletteLimit, startOuting, finishOuting } = await vite.ssrLoadModule('/game/leisure.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const reload = (career) => decodeSave(JSON.stringify({ version: 8, career })).career;
  const player = { id: 'wallet-athlete', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito',
    heightCm: 180, shirtNumber: 9, age: 23, clubId: 'flamengo', attributes: baseAttributes(), form: 70, fame: 25,
    fatigue: 30, salary: 30_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { flamengo: 18 } };
  const initial = { seed: 45, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId: player.clubId, titles: [] }],
    currentCompetition: 'Brasileirão', mode: 'normal', balance: 3_000_000,
    contract: { clubId: player.clubId, monthlySalary: 30_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 75 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: 'Brasil', highestOvr: 60 };
  const on = (state, date) => ({ ...state, datedSeason: { ...state.datedSeason, calendar: { ...state.datedSeason.calendar, currentDate: date } } });
  const product = (id) => shopProducts.find((item) => item.id === id);

  const legacy = reload({ ...initial, shop: { ...initial.shop, ownedPermanent: ['fisio', 'casa'] },
    financialLedger: [{ season: 2025, label: 'Casa própria', amount: -6_000_000 }] });
  assert.equal(walletEntries(legacy)[0].kind, 'opening-legacy');
  assert.equal(walletEntries(legacy)[0].balanceAfter, initial.balance);
  assert.equal(shopMigrationMatrix(legacy).find((item) => item.id === 'casa').paid, 6_000_000);
  assert.equal(injuryMultiplier(legacy), .65);
  assert.throws(() => purchaseProduct(legacy, 'fisio'), /superior/);
  assert.equal(legacy.player.fame, initial.player.fame);
  const legacyWithoutReceipt = { ...legacy, financialLedger: [] };
  const replacement = purchaseProduct(legacyWithoutReceipt, 'apartamento');
  assert.equal(reload(replacement).balance, initial.balance - 250_000);
  assert.ok(shopMigrationMatrix(replacement).find((entry) => entry.id === 'casa').archived.replacedOn);
  assert.ok(shopProducts.every((item) => existsSync(`public/shop/${item.id}.png`)));

  let moved = on(enterDatedSeason(initial), '2026-06-14');
  const target = clubs.find((club) => club.id !== initial.player.clubId && club.leagueId === initial.leagueAssignments[initial.player.clubId]);
  moved = transferWithinCalendar(moved, { clubId: target.id, monthlySalary: 60_000, seasons: 2, role: 'titular', expectedMinutes: 75, idolatryChange: 0 });
  assert.equal(shopPrice(moved, product('chuteiras')), 4_500, 'old contract still covers June 14');
  moved = on(moved, '2026-06-15');
  assert.equal(shopPrice(moved, product('chuteiras')), 9_000);
  moved = purchaseProduct(moved, 'chuteiras');
  moved = purchaseProduct(moved, 'psicologo');
  assert.equal(moved.balance, initial.balance - 15_000);
  assert.equal(activeSubscription(moved, 'psicologo'), true);
  assert.equal(proratedMonthlySalary('2026-06', moved.datedSeason.monthly.salarySegments), 46_000);
  const monthly = moved.datedSeason.monthly;
  const closed = closeCalendarMonth(monthly, '2026-06', []);
  moved = postCalendarWallet(moved, closed.state.ledger.slice(monthly.ledger.length), closed.state.wallet);
  assert.equal(moved.walletEntries.filter((entry) => entry.sourceId === 'salary:2026-06').length, 1);
  assert.equal(closeCalendarMonth(closed.state, '2026-06', []).state, closed.state);
  assert.equal(reload(moved).balance, initial.balance + 31_000);
  assert.equal(activePurchase(moved, 'chuteiras', '2026-12-31').itemId, 'chuteiras');
  assert.equal(activePurchase(moved, 'chuteiras', '2027-01-01'), undefined);
  const physio = purchaseProduct(moved, 'fisio');
  assert.equal(injuryMultiplier(physio), .8);
  assert.equal(injuryMultiplier(physio, '2027-01-01'), 1);
  assert.equal(injuryMultiplier({ ...physio, shop: { ...physio.shop, ownedPermanent: ['fisio'] } }), .65);

  const drained = postWallet(moved, { id: 'expense', sourceId: 'expense', date: '2026-06-30', amount: -moved.balance, kind: 'event' });
  const suspended = renewShopSubscriptions(drained, '2026-07-01');
  assert.equal(suspended.shop.subscriptions[0].status, 'suspended');
  assert.equal(activeSubscription(suspended, 'psicologo', '2026-07-01'), false);
  assert.equal(suspended.walletEntries.length, drained.walletEntries.length);
  assert.equal(suspended.balance, 0);
  assert.throws(() => purchaseProduct(drained, 'carro'), /insuficiente/);
  const canceled = cancelSubscription(moved, 'psicologo');
  assert.equal(activeSubscription(canceled, 'psicologo', '2026-06-30'), true);
  assert.equal(renewShopSubscriptions(canceled, '2026-07-01'), canceled);

  const apartment = purchaseProduct(initial, 'apartamento');
  const house = purchaseProduct(apartment, 'casa');
  assert.equal(apartment.player.happiness, 68);
  assert.equal(house.player.happiness, 70, 'residential benefit tops up the previous bonus');
  assert.equal(house.balance, initial.balance - 250_000 + 175_000 - 1_200_000);
  const houseId = currentResidence(house).id;
  const resale = sellResidence(house, houseId);
  assert.equal(resale.walletEntries.at(-1).sourceId, houseId);
  assert.equal(resale.balance - house.balance, 840_000);
  assert.equal(purchaseProduct(reload(resale), 'casa').player.happiness, 70);
  const vacation = purchaseProduct(initial, 'ferias');
  assert.equal(vacation.player.happiness, 70);
  assert.equal(vacation.player.fatigue, 20);
  assert.throws(() => purchaseProduct(reload(vacation), 'ferias'), /já usadas/);

  let roulette = initial;
  for (let spin = 1; spin <= 5; spin++) {
    const id = `bet:2026:${spin}`;
    const probe = placeRouletteBet(roulette, 100, 'red', id);
    const color = rouletteColor(probe.rouletteBets.at(-1).outcome);
    const choice = color === 'black' ? 'black' : 'red';
    const pending = placeRouletteBet(roulette, 100, choice, id);
    assert.equal(pending.balance, roulette.balance - 100);
    assert.equal(placeRouletteBet(pending, 100, choice, id), pending);
    assert.throws(() => placeRouletteBet(pending, 100, choice, id + ':duplicate'), /andamento/);
    const restored = reload(pending);
    assert.deepEqual(restored.rouletteBets, pending.rouletteBets);
    const settled = settleRouletteBet(restored, id);
    const entries = settled.walletEntries.filter((entry) => entry.sourceId === id);
    assert.deepEqual(entries.map((entry) => entry.amount), color === 'zero' ? [-100] : [-100, 200]);
    assert.equal(settled.balance, roulette.balance + (color === 'zero' ? -100 : 100));
    assert.equal(settleRouletteBet(settled, id), settled);
    validateWallet(settled);
    roulette = settled;
  }
  assert.throws(() => placeRouletteBet(roulette, 1, 'red', 'sixth'), /cinco/);
  assert.equal(rouletteLimit({ ...initial, balance: 49 }), 0);
  assert.throws(() => placeRouletteBet({ ...initial, balance: 49 }, 1, 'red', 'no-funds'), /limite/);
  assert.equal(Array.from({ length: 37 }, (_, i) => rouletteColor(i)).filter((color) => color === 'red').length, 18);
  assert.equal(Array.from({ length: 37 }, (_, i) => rouletteColor(i)).filter((color) => color === 'black').length, 18);
  assert.deepEqual(simulateSeason(initial).result.finals, simulateSeason(roulette).result.finals);
  const prize = creditTrophy(initial, 'trophy:test', 250_000);
  assert.equal(creditTrophy(reload(prize), 'trophy:test', 250_000).balance, initial.balance + 250_000);
  assert.throws(() => reload({ ...prize, balance: prize.balance + 1 }), /divergente/);

  assert.throws(() => startOuting({ ...initial, player: { ...player, age: 17 } }, 'nightclub'), /18/);
  assert.throws(() => startOuting({ ...initial, player: { ...player, age: 24 }, hideNightclub: true }, 'nightclub'), /preferências/);
  const preferredOuting = startOuting({ ...initial, hideNightclub: true }, 'friends');
  assert.equal(preferredOuting.season, initial.season);
  assert.equal(preferredOuting.datedSeason, initial.datedSeason);
  assert.equal(preferredOuting.balance, initial.balance);
  let social = on(enterDatedSeason(initial), '2026-01-15');
  const beforeAttention = social.datedSeason.attention;
  social = startOuting(social, 'nightclub', true, true);
  assert.equal(social.balance, initial.balance - 600);
  social = finishOuting(reload(social), social.outings[0].id, 15);
  assert.equal(social.player.happiness, 70);
  assert.equal(social.player.fatigue, 38);
  assert.equal(social.datedSeason.calendar.currentDate, '2026-01-15');
  assert.deepEqual(social.datedSeason.attention, beforeAttention);
  assert.equal(social.mentalPublic.effects.at(-1).endsAt, '2026-02-15');
  assert.throws(() => startOuting(on(social, '2026-03-01'), 'friends'), /90 dias/);
  social = startOuting(on(social, '2026-04-15'), 'friends');
  social = finishOuting(social, social.outings[1].id, 15);
  assert.equal(social.balance, initial.balance - 600);
  assert.throws(() => startOuting(on(social, '2026-08-01'), 'friends'), /Duas/);
  assert.equal(reload(social).outings.length, 2);
  console.log('Wallet: migration, transfers, subscriptions, resale, expiration, rewards, roulette, finals and outings verified.');
} finally {
  await vite.close();
}
