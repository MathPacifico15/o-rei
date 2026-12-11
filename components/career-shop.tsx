import { useEffect, useRef, useState } from 'react';
import type { CareerState } from '@/game/types';
import {
  currentResidence, previewShopEffect, purchaseBlock, purchaseProduct, resaleValue, sellResidence,
  shopMigrationMatrix, shopPrice, shopProducts, shopSeasonExpiry, type ShopProduct,
} from '@/game/economy';
import { activePurchase, activeSubscription, cancelSubscription, isResidence, isSubscription, nextShopMonth } from '@/game/shop-rules';
import { WALLET_CURRENCY, walletDate, walletEntries, walletMoney, walletRound, type WalletEntry } from '@/game/wallet';
import { CareerDate, CareerList, CareerPanelDialog } from './career-panel-parts';
import { DecisionConfirmation } from './decision-confirmation';
import './career-shop.css';

const kindLabels: Record<string, string> = {
  'opening-legacy': 'Saldo inicial legado', salary: 'Salário', trophy: 'Prêmio de troféu', purchase: 'Compra', resale: 'Revenda',
  subscription: 'Assinatura', recurring: 'Despesa recorrente', event: 'Evento', media: 'Compromisso publicitário', ceremony: 'Cerimônia',
  'roulette-stake': 'Atividade anterior · débito', 'roulette-payout': 'Atividade anterior · crédito', nightclub: 'Entrada da boate',
  'signing-bonus': 'Bônus de assinatura',
};
const categories = ['Equipe', 'Temporada', 'Patrimônio'] as const;
type Category = (typeof categories)[number];
type Selection = { item: ShopProduct; action: 'buy' | 'cancel' } | { action: 'resell'; propertyId: string };
type Transaction = (update: (current: CareerState) => CareerState) => Promise<void>;

function money(amount: number) { return walletMoney(walletRound(amount)); }

function purchaseQuote(career: CareerState, item: ShopProduct) {
  const date = walletDate(career);
  const id = item.id;
  const recurring = isSubscription(id);
  const subscription = recurring ? career.shop.subscriptions?.find(entry => entry.id === id) : undefined;
  const purchase = activePurchase(career, id, date);
  const previous = career.shop.purchases?.findLast(entry => entry.itemId === id);
  const owned = career.shop.ownedPermanent.includes(id) || Boolean(purchase && item.category === 'Patrimônio');
  const active = owned || Boolean(purchase || career.shop.activeSeasonal.includes(id)) || (isSubscription(id) && activeSubscription(career, id, date));
  const resumes = subscription?.status === 'canceled' && subscription.billedMonth === date.slice(0, 7)
    && Boolean(subscription.paidThrough && date < subscription.paidThrough);
  const expiry = subscription?.paidThrough ?? purchase?.expiresOn;
  const expired = !active && Boolean((previous?.expiresOn && previous.expiresOn <= date) || (expiry && expiry <= date));
  const currentHome = isResidence(id) ? currentResidence(career) : undefined;
  const refund = currentHome ? resaleValue(currentHome) : undefined;
  const price = shopPrice(career, item, date);
  const debit = resumes ? 0 : price;
  const balance = walletRound(career.balance + (refund ?? 0) - debit);
  const block = purchaseBlock(career, id);
  const reason = block ?? (balance < 0 ? 'Saldo insuficiente.' : undefined);
  const status = subscription?.status === 'suspended' ? 'Assinatura suspensa'
    : subscription?.status === 'canceled' ? 'Renovação cancelada'
      : owned ? 'Adquirido' : active ? 'Ativo' : expired ? 'Expirado'
        : previous?.usedOn ? 'Utilizado' : previous?.soldOn ? 'Revendido' : previous?.replacedOn ? 'Substituído'
          : block ? 'Bloqueado' : balance < 0 ? 'Saldo insuficiente' : 'Disponível';
  return { date, recurring, subscription, price, debit, refund, balance, reason, status, resumes, expiry,
    previewExpiry: item.category === 'Temporada' && id !== 'imprensa' ? shopSeasonExpiry(career, item.duration) : undefined,
    pastExpiry: previous?.expiresOn, nextBill: nextShopMonth(date),
  };
}

type Quote = ReturnType<typeof purchaseQuote>;

function ProductTerms({ career, item, quote, confirming = false }: { career: CareerState; item: ShopProduct; quote: Quote; confirming?: boolean }) {
  const recurrence = quote.recurring ? 'Mensal' : item.id === 'ferias' ? 'Uma vez por temporada' : 'Pagamento único';
  const activeExpiry = confirming && quote.recurring ? quote.nextBill : quote.expiry;
  return <dl className="ore-product-details">
    <div><dt>Pagamento</dt><dd>{recurrence}</dd></div>
    <div><dt>Validade</dt><dd>{activeExpiry ? <>Encerra em <CareerDate date={activeExpiry}/></>
      : item.id === 'imprensa' ? 'Próxima coletiva'
        : quote.pastExpiry && !confirming ? <>Encerrou em <CareerDate date={quote.pastExpiry}/></>
          : quote.previewExpiry ? <>Encerra em <CareerDate date={quote.previewExpiry}/></>
            : quote.recurring ? 'Ciclo mensal' : 'Permanente'}</dd></div>
    {quote.recurring && (confirming || quote.subscription?.status !== 'canceled') &&
      <div><dt>{confirming ? 'Renovação estimada' : 'Próxima cobrança estimada'}</dt><dd><CareerDate date={quote.nextBill}/> · {money(shopPrice(career, item, quote.nextBill))}</dd></div>}
    {confirming && <>
      <div><dt>Débito agora</dt><dd>{money(quote.debit)} em saldo virtual</dd></div>
      {quote.refund !== undefined && <div><dt>Revenda do imóvel atual</dt><dd>{quote.refund === null ? 'Sem crédito registrado' : '+' + money(quote.refund)}</dd></div>}
      {!quote.reason && <div><dt>Saldo após confirmação</dt><dd>{money(quote.balance)}</dd></div>}
    </>}
  </dl>;
}

function Listing({ career, item, busy, select }: { career: CareerState; item: ShopProduct; busy: boolean; select: (selection: Selection) => void }) {
  const quote = purchaseQuote(career, item);
  const effect = previewShopEffect(career, item.id);
  const canCancel = quote.subscription && quote.subscription.status !== 'canceled';
  return <article className="ore-product" data-product-id={item.id} data-price={quote.price}>
    <div className="ore-product-media">
      <span className="ore-product-fallback" aria-hidden="true">{item.icon || item.name.slice(0, 2).toUpperCase()}</span>
      <img src={'/shop/' + item.id + '.webp'} alt="" width={288} height={192} loading="lazy" decoding="async"
        onError={event => { event.currentTarget.hidden = true; }}/>
    </div>
    <div className="ore-product-info">
      <header><small>{item.category}</small><h3>{item.name}</h3><p className="ore-product-price">{money(quote.price)}{quote.recurring && ' / mês'}</p></header>
      <p className="ore-product-status" data-product-status={quote.status}>{quote.status}</p>
      <p>{item.description}</p>
      {effect && <p className="ore-effect">{effect}</p>}
      <ProductTerms career={career} item={item} quote={quote}/>
      {quote.reason && (!canCancel || quote.subscription?.status === "suspended") && <p className="ore-product-reason">{quote.reason}</p>}
      {canCancel ? <button type="button" disabled={busy} onClick={() => select({ item, action: 'cancel' })}>Cancelar renovação</button> :
        <button type="button" className="ore-action-primary" disabled={busy || Boolean(quote.reason)}
          aria-label={(quote.recurring ? 'Assinar ' : 'Comprar ') + item.name} onClick={() => select({ item, action: 'buy' })}>
          {quote.reason ? 'Indisponível' : quote.resumes ? 'Reativar renovação' : quote.recurring ? 'Assinar' : 'Comprar'}
        </button>}
    </div>
  </article>;
}

function ledgerOrigin(entry: WalletEntry, career: CareerState) {
  const purchase = career.shop.purchases?.find(item => item.id === entry.sourceId);
  const itemId = purchase?.itemId ?? (entry.kind === 'subscription' ? entry.sourceId.split(':')[1] : undefined);
  return shopProducts.find(item => item.id === itemId)?.name ?? kindLabels[entry.kind] ?? entry.kind;
}

function LedgerEntry({ entry, career }: { entry: WalletEntry; career: CareerState }) {
  return <article className="ore-record ore-ledger-entry" data-entry-id={entry.id} data-source-id={entry.sourceId} data-currency={entry.currency}>
    <header><div><h3>{ledgerOrigin(entry, career)}</h3><p>{kindLabels[entry.kind] ?? entry.kind}</p></div><CareerDate date={entry.date}/></header>
    <dl className="ore-product-details">
      <div><dt>Movimento</dt><dd className="ore-ledger-amount" data-direction={entry.amount > 0 ? 'credit' : entry.amount < 0 ? 'debit' : 'none'}>
        {entry.amount > 0 ? 'Crédito · +' : entry.amount < 0 ? 'Débito · −' : ''}{money(Math.abs(entry.amount))}
      </dd></div>
      <div><dt>Saldo após lançamento</dt><dd>{money(entry.balanceAfter)} · {entry.currency}</dd></div>
    </dl>
    <details className="ore-ledger-ids"><summary>Identificação do lançamento</summary>
      <dl className="ore-product-details"><div><dt>Origem</dt><dd>{entry.sourceId}</dd></div><div><dt>ID</dt><dd>{entry.id}</dd></div></dl>
    </details>
  </article>;
}

function storedView(key: string): { category: Category; top: number } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (saved && categories.includes(saved.category) && Number.isFinite(saved.top)) return saved;
  } catch { /* The catalogue also works without browser storage. */ }
  return { category: 'Equipe', top: 0 };
}

export function CareerShop({ career, onBack, onWalletAction, busy, inline = false }: {
  career: CareerState; onBack: () => void; onWalletAction: Transaction; busy: boolean; inline?: boolean;
}) {
  const viewKey = 'o-rei-shop-view:' + career.player.id;
  const [category, setCategory] = useState<Category>(() => storedView(viewKey).category);
  const [selection, setSelection] = useState<Selection>();
  const [message, setMessage] = useState<string>();
  const remembered = useRef(0);
  const categoryRef = useRef(category);
  const date = walletDate(career);
  const residence = currentResidence(career);
  const resale = residence && resaleValue(residence);
  const ledger = walletEntries(career);
  const migration = shopMigrationMatrix(career);
  const historical = career.history.reduce((sum, result) => sum + (result.annualEarnings ?? 0), 0);
  const upcoming = (career.shop.subscriptions ?? []).filter(item => item.status !== 'canceled')
    .flatMap(item => shopProducts.find(entry => entry.id === item.id) ?? []);

  useEffect(() => {
    if (!inline) return;
    remembered.current = storedView(viewKey).top;
    const frame = requestAnimationFrame(() => window.scrollTo({ top: remembered.current, behavior: 'instant' }));
    const onScroll = () => { remembered.current = window.scrollY; };
    const rememberView = () => {
      try { sessionStorage.setItem(viewKey, JSON.stringify({ category: categoryRef.current, top: remembered.current })); } catch { /* Optional UI state. */ }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', rememberView);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', rememberView);
      rememberView();
    };
  }, [viewKey, inline]);

  function chooseCategory(next: Category) {
    if (next === category) return;
    categoryRef.current = next;
    try { sessionStorage.setItem(viewKey, JSON.stringify({ category: next, top: remembered.current })); } catch { /* Optional UI state. */ }
    setCategory(next);
  }

  async function confirmSelection() {
    if (!selection) return;
    if (selection.action === 'resell') {
      await onWalletAction(current => sellResidence(current, selection.propertyId));
      setMessage('Revenda confirmada. Crédito registrado no extrato.');
      return;
    }
    const { item, action } = selection;
    await onWalletAction(current => {
      if (action === 'cancel') {
        if (!isSubscription(item.id) || !current.shop.subscriptions?.some(entry => entry.id === item.id && entry.status !== 'canceled')) {
          throw Error('A renovação já foi cancelada.');
        }
        return cancelSubscription(current, item.id);
      }
      const currentQuote = purchaseQuote(current, item);
      if (currentQuote.reason) throw Error(currentQuote.reason);
      const next = purchaseProduct(current, item.id);
      if (next === current) throw Error('O item já foi adquirido ou só estará disponível no próximo mês.');
      return next;
    });
    setMessage(action === 'cancel' ? 'Renovação cancelada. O período já pago mantém a validade.' : item.name + ' · Transação confirmada.');
  }

  const selected = selection && selection.action !== 'resell' ? purchaseQuote(career, selection.item) : undefined;
  const content = <section className="ore-panel ore-shop" aria-label="Loja">
    <header className="ore-panel-header">
      <div><h1>Loja</h1><p>Equipe, temporada e patrimônio.</p></div>
      <CareerDate date={date}/>
      {!inline && <button type="button" autoFocus disabled={busy} onClick={onBack}>Fechar</button>}
    </header>
    <dl className="ore-metrics ore-shop-wallet">
      <div><dt>Saldo disponível · {WALLET_CURRENCY}</dt><dd data-wallet-balance={walletRound(career.balance)}>{money(career.balance)}</dd></div>
      <div><dt>Receitas esportivas</dt><dd>{money(historical)}</dd></div>
      <div><dt>Valor de mercado</dt><dd>{money(career.player.marketValue)}</dd></div>
    </dl>
    {message && <p className="ore-shop-success" role="status">{message}</p>}
    <section className="ore-section" aria-label="Histórico financeiro">
      <details><summary>Extrato da carteira <span>{ledger.length}</span></summary>
        <CareerList label="Páginas do extrato" items={ledger.slice().reverse()} pageSize={8} empty="Sem movimentos."
          render={entry => <LedgerEntry key={entry.id} entry={entry} career={career}/>} />
      </details>
      {!!migration.length && <details><summary>Itens legados deste save</summary>
        <CareerList label="Páginas de itens legados" items={migration} empty="" render={item =>
          <article className="ore-record" key={item.id}>
            <h3>{item.old?.name ?? item.id}</h3>
            <p>{item.paid === null ? 'Preço pago desconhecido' : 'Pago: ' + money(item.paid)}
              {item.paid === null && item.old && ' · Preço do catálogo antigo ' + money(item.old.price)}
              {item.season && ' · Temporada ' + item.season}</p>
            <p>{item.old?.description}</p>
            <p>{item.archived?.soldOn ? 'Revenda em ' + item.archived.soldOn
              : item.archived?.replacedOn ? 'Residência original preservada no histórico a partir de ' + item.archived.replacedOn
                : item.active ? 'Efeito legado preservado' : 'Registro legado preservado'}
              {item.expirySeason && ' · Expiração original ' + item.expirySeason}</p>
            {item.changed && item.current && <p>{item.current.name}: {money(shopPrice(career, item.current))} · {item.current.description}</p>}
          </article>}/>
      </details>}
      {!!career.financialLedger?.length && <details><summary>Registros anuais anteriores à carteira</summary>
        <CareerList label="Páginas do histórico financeiro" empty="" items={career.financialLedger}
          render={entry => <p key={[entry.season, entry.label, entry.amount].join(':')}>{entry.season} · {entry.label} · {money(entry.amount)}</p>}/>
      </details>}
    </section>
    <section className="ore-section" aria-label="Despesas previstas">
      <h2>Próximas despesas</h2>
      <CareerList label="Páginas de despesas" items={upcoming} empty="Sem assinaturas com renovação prevista."
        render={item => <p key={item.id}>{item.name} · <CareerDate date={nextShopMonth(date)}/> · {money(shopPrice(career, item, nextShopMonth(date)))}</p>}/>
    </section>
    {residence && <section className="ore-section" aria-label="Residência atual">
      <h2>Residência atual</h2>
      <p>{shopProducts.find(item => item.id === residence.itemId)?.name} · Preço pago {residence.pricePaid === null ? 'desconhecido' : money(residence.pricePaid)}</p>
      <button type="button" disabled={busy || resale == null} onClick={() => setSelection({ action: 'resell', propertyId: residence.id })}>
        {resale == null ? 'Revenda indisponível' : 'Revender por ' + money(resale)}
      </button>
    </section>}
    <section className="ore-section" aria-label="Catálogo">
      <h2>Catálogo</h2>
      <div className="ore-segments" role="group" aria-label="Categoria do catálogo">
        {categories.map(item => <button type="button" key={item} disabled={busy} aria-pressed={item === category} onClick={() => chooseCategory(item)}>{item}</button>)}
      </div>
      <div className="ore-catalog">{shopProducts.filter(item => item.category === category).map(item =>
        <Listing key={item.id} item={item} career={career} busy={busy} select={setSelection}/>)}</div>
    </section>
    {selection?.action === 'buy' && selected && <DecisionConfirmation title={selection.item.name}
      confirmLabel={selected.recurring ? 'Confirmar assinatura' : 'Confirmar compra'} disabledReason={selected.reason}
      onConfirm={confirmSelection} onClose={() => setSelection(undefined)}>
      <p>{money(selected.price)} em saldo virtual{selected.recurring && ' por mês'}. {selected.resumes && 'O período atual já está pago.'}</p>
      <ProductTerms career={career} item={selection.item} quote={selected} confirming/>
    </DecisionConfirmation>}
    {selection?.action === 'cancel' && selected && <DecisionConfirmation title={'Cancelar renovação de ' + selection.item.name}
      confirmLabel="Confirmar cancelamento" onConfirm={confirmSelection} onClose={() => setSelection(undefined)}>
      <p>Nenhuma nova cobrança. {selected.expiry && <>O período pago encerra em <CareerDate date={selected.expiry}/>.</>}</p>
    </DecisionConfirmation>}
    {selection?.action === 'resell' && <DecisionConfirmation title="Revender residência" confirmLabel="Confirmar revenda"
      disabledReason={residence?.id !== selection.propertyId || resale == null ? 'Residência indisponível para revenda.' : undefined}
      onConfirm={confirmSelection} onClose={() => setSelection(undefined)}>
      {resale != null && <p>Crédito de {money(resale)} em saldo virtual após confirmar.</p>}
    </DecisionConfirmation>}
  </section>;
  return inline ? content : <CareerPanelDialog name="Loja da carreira" onClose={onBack} busy={busy}>{content}</CareerPanelDialog>;
}
