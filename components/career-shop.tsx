import { useState } from 'react';
import type { CareerState } from '@/game/types';
import {
  currentResidence, previewShopEffect, purchaseBlock, purchaseProduct, resaleValue, sellResidence,
  shopMigrationMatrix, shopPrice, shopProducts, shopSeasonExpiry, type ShopProduct,
} from '@/game/economy';
import { activePurchase, cancelSubscription, isResidence, isSubscription, nextShopMonth } from '@/game/shop-rules';
import { walletDate, walletEntries, walletMoney } from '@/game/wallet';
import type { WalletAction } from './career-leisure';
import { CareerDate, CareerList, CareerPanelDialog } from './career-panel-parts';

const kindLabels: Record<string, string> = {
  'opening-legacy': 'Saldo inicial legado', salary: 'Salário', trophy: 'Prêmio de troféu', purchase: 'Compra', resale: 'Revenda',
  subscription: 'Assinatura', recurring: 'Despesa recorrente', event: 'Evento', media: 'Compromisso publicitário', ceremony: 'Cerimônia',
  'roulette-stake': 'Atividade anterior · débito', 'roulette-payout': 'Atividade anterior · crédito', nightclub: 'Entrada da boate',
  'signing-bonus': 'Bônus de assinatura',
};
const categories = ['Equipe', 'Temporada', 'Patrimônio'] as const;

type RunAction = (update: (state: CareerState) => CareerState, message: string) => void;
function Listing({ career, item, busy, run, date, resale, hasResidence }: {
  career: CareerState; item: ShopProduct; busy: boolean; run: RunAction; date: string;
  resale?: number | null; hasResidence: boolean;
}) {
  const { id } = item;
  const subscription = isSubscription(id) ? career.shop.subscriptions?.find((entry) => entry.id === id) : undefined;
  const price = shopPrice(career, item);
  const block = purchaseBlock(career, id);
  const refund = isResidence(id) ? resale ?? 0 : 0;
  const resumes = subscription?.status === 'canceled' && Boolean(subscription.paidThrough && subscription.paidThrough > date);
  const after = career.balance - (resumes ? 0 : price - refund);
  const beforeAfter = previewShopEffect(career, id);
  const expiry = activePurchase(career, id)?.expiresOn ?? (item.duration || id === 'fisio' ? shopSeasonExpiry(career, item.duration) : undefined);
  const nextBill = nextShopMonth(date);
  return <article className="ore-product">
    <div className="ore-product-media">
      <img src={`/shop/${id}.png`} alt="" width={288} height={192} loading="lazy" decoding="async"
        onError={event => { event.currentTarget.hidden = true; }} />
    </div>
    <div className="ore-product-info">
      <header><h3>{item.name}</h3><p className="ore-product-price">{walletMoney(price)}{isSubscription(id) && ' / mês'}</p></header>
      <p>{item.description}</p>
      {beforeAfter && <p className="ore-effect">{beforeAfter}</p>}
      <dl className="ore-product-details">
        {refund > 0 && <div><dt>Revenda do imóvel atual</dt><dd>+{walletMoney(refund)}</dd></div>}
        {!block && after >= 0 && <div><dt>Saldo após a compra</dt><dd>{walletMoney(after)}</dd></div>}
        {expiry && <div><dt>Validade</dt><dd>Até <CareerDate date={expiry} /></dd></div>}
        {id === 'imprensa' && <div><dt>Validade</dt><dd>Próxima coletiva</dd></div>}
        {isSubscription(id) && subscription?.status !== 'canceled' &&
          <div><dt>{subscription ? 'Próxima cobrança' : 'Renovação estimada'}</dt><dd><CareerDate date={nextBill} /> · {walletMoney(shopPrice(career, item, nextBill))}</dd></div>}
      </dl>
      {isResidence(id) && hasResidence && resale === null && !block && <p>O imóvel atual vai para o histórico. Crédito de revenda: 0.</p>}
      {subscription?.status === 'suspended' && <p role="status">Suspensa por saldo insuficiente. Sem cobrança neste mês.</p>}
      {subscription?.status === 'canceled' && <p>Renovação cancelada.{subscription.paidThrough && subscription.paidThrough > date && ` Ativa até ${subscription.paidThrough}.`}</p>}
      {block && <p>{block}</p>}
      {isSubscription(id) && subscription && subscription.status !== 'canceled' ?
        <button type="button" disabled={busy} onClick={() => run((state) => cancelSubscription(state, id), 'Renovação cancelada.')}>Cancelar renovação</button>
        : <button type="button" className="ore-action-primary" disabled={busy || Boolean(block) || after < 0}
          aria-label={`${isSubscription(id) ? 'Assinar' : 'Comprar'} ${item.name}`}
          onClick={() => run((state) => purchaseProduct(state, id), `${item.name} adquirido.`)}>
          {resumes ? 'Reativar renovação' : block ? 'Indisponível' : after < 0 ? 'Saldo insuficiente' : isSubscription(id) ? 'Assinar' : 'Comprar'}
        </button>}
    </div>
  </article>;
}

export function CareerShop({ career, onBack, onWalletAction, busy, onToast, inline = false }: {
  career: CareerState; onBack: () => void; onWalletAction: WalletAction; busy: boolean; onToast: (message: string) => void; inline?: boolean;
}) {
  const [category, setCategory] = useState<(typeof categories)[number]>('Equipe');
  const date = walletDate(career);
  const residence = currentResidence(career);
  const resale = residence && resaleValue(residence);
  const ledger = walletEntries(career);
  const migration = shopMigrationMatrix(career);
  const historical = career.history.reduce((sum, result) => sum + (result.annualEarnings ?? 0), 0);
  const upcoming = (career.shop.subscriptions ?? []).filter((item) => item.status !== 'canceled')
    .flatMap((item) => {
      const product = shopProducts.find((entry) => entry.id === item.id);
      return product ? [product] : [];
    });
  const run: RunAction = (update, message) => {
    void onWalletAction(update).then((saved) => { if (saved) onToast(message); });
  };
  const content = <section className="ore-panel ore-shop" aria-label="Loja">
    <header className="ore-panel-header">
      <div><h1>Loja</h1><p>Equipe, temporada e patrimônio.</p></div>
      {!inline && <button type="button" autoFocus disabled={busy} onClick={onBack}>Fechar</button>}
    </header>
    <dl className="ore-metrics">
      <div><dt>Saldo virtual</dt><dd>{walletMoney(career.balance)}</dd></div>
      <div><dt>Receitas esportivas</dt><dd>{walletMoney(historical)}</dd></div>
      <div><dt>Valor de mercado</dt><dd>{walletMoney(career.player.marketValue)}</dd></div>
    </dl>
    <section className="ore-section" aria-label="Despesas previstas">
      <h2>Próximas despesas</h2>
      <CareerList label="Páginas de despesas" items={upcoming} empty="Sem assinaturas com renovação prevista."
        render={(item) => <p key={item.id}>{item.name} · <CareerDate date={nextShopMonth(date)} /> · {walletMoney(shopPrice(career, item, nextShopMonth(date)))}</p>} />
    </section>
    {residence && <section className="ore-section" aria-label="Residência atual">
      <h2>Residência atual</h2>
      <p>{shopProducts.find((item) => item.id === residence.itemId)?.name} · Preço pago {residence.pricePaid === null ? 'desconhecido' : walletMoney(residence.pricePaid)}</p>
      <button type="button" disabled={busy || resale == null} onClick={() => run((state) => sellResidence(state, residence.id), 'Residência revendida.')}>
        {resale == null ? 'Revenda indisponível' : `Revender por ${walletMoney(resale)}`}
      </button>
    </section>}
    <section className="ore-section" aria-label="Catálogo">
      <h2>Catálogo</h2>
      <div className="ore-segments" role="group" aria-label="Categoria do catálogo">
        {categories.map((item) => <button type="button" key={item} aria-pressed={item === category} onClick={() => setCategory(item)}>{item}</button>)}
      </div>
      <div className="ore-catalog">{shopProducts.filter((item) => item.category === category).map((item) =>
        <Listing key={item.id} item={item} career={career} busy={busy} run={run} date={date} resale={resale} hasResidence={Boolean(residence)} />)}</div>
    </section>
    <section className="ore-section" aria-label="Histórico financeiro">
      <details><summary>Extrato da carteira <span>{ledger.length}</span></summary>
        <CareerList label="Páginas do extrato" items={ledger.slice().reverse()} pageSize={8} empty="Sem movimentos."
          render={(entry) => <article className="ore-record ore-ledger-entry" key={entry.id}>
            <header><h3>{kindLabels[entry.kind] ?? entry.kind}</h3><CareerDate date={entry.date} /></header>
            <dl className="ore-product-details">
              <div><dt>Origem</dt><dd>{entry.sourceId}</dd></div>
              <div><dt>Movimento</dt><dd>{entry.amount > 0 ? '+' : ''}{walletMoney(entry.amount)}</dd></div>
              <div><dt>Saldo</dt><dd>{walletMoney(entry.balanceAfter)}</dd></div>
            </dl>
          </article>} />
      </details>
      {!!migration.length && <details><summary>Itens legados deste save</summary>
        <CareerList label="Páginas de itens legados" items={migration} empty="" render={(item) =>
          <article className="ore-record" key={item.id}>
            <h3>{item.old?.name ?? item.id}</h3>
            <p>{item.paid === null ? 'Preço pago desconhecido' : `Pago: ${walletMoney(item.paid)}`}
              {item.paid === null && item.old && ` · Preço do catálogo antigo ${walletMoney(item.old.price)}`}
              {item.season && ` · Temporada ${item.season}`}</p>
            <p>{item.old?.description}</p>
            <p>{item.archived?.soldOn ? `Revenda em ${item.archived.soldOn}`
              : item.archived?.replacedOn ? `Residência original preservada no histórico a partir de ${item.archived.replacedOn}`
              : item.active ? 'Efeito legado preservado' : 'Registro legado preservado'}
              {item.expirySeason && ` · Expiração original ${item.expirySeason}`}</p>
            {item.changed && item.current && <p>{item.current.name}: {walletMoney(shopPrice(career, item.current))} · {item.current.description}</p>}
          </article>} />
      </details>}
      {!!career.financialLedger?.length && <details><summary>Registros anuais anteriores à carteira</summary>
        <CareerList label="Páginas do histórico financeiro" empty="" items={career.financialLedger}
          render={(entry) => <p key={`${entry.season}:${entry.label}:${entry.amount}`}>{entry.season} · {entry.label} · {walletMoney(entry.amount)}</p>} />
      </details>}
    </section>
  </section>;
  return inline ? content : <CareerPanelDialog name="Loja da carreira" onClose={onBack} busy={busy}>{content}</CareerPanelDialog>;
}
