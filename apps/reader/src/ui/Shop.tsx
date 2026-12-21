import { useTranslation } from 'react-i18next';
import type { BookDef, GameState } from '@litrpg-cyoa/engine';
import { useFormatters } from '../i18n/formatters';

/**
 * Lets the user buy and sell items at the current scene's merchant. Shows nothing when the
 * scene has no shop or a fight is in progress.
 *
 * `onTrade` is called with `buy` or `sell` and the item's id.
 */
export function Shop({
  book,
  state,
  onTrade,
}: {
  book: BookDef;
  state: GameState;
  onTrade: (kind: 'buy' | 'sell', item: string) => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatters();
  const merchant = book.merchants?.find((entry) => entry.id === state.scene.shop);
  if (!merchant || state.combat) return null;
  const currency = book.items.find((item) => item.id === merchant.currency)!;
  const balance = state.inventory[currency.id] ?? 0;
  return (
    <section className="shop" aria-label={t('character.shop.label', { merchant: merchant.name })}>
      <h2 lang="en" translate="no">
        {merchant.name}
      </h2>
      <p role="status">
        {t('character.shop.balance', { currency: currency.name, balance: number(balance) })}
      </p>
      <ul className="shop-offers">
        {merchant.inventory.map((offer) => {
          const item = book.items.find((entry) => entry.id === offer.item)!;
          const owned = state.inventory[item.id] ?? 0;
          const stock = state.shopStock?.[merchant.id]?.[item.id] ?? offer.stock;
          const price = number(offer.price);
          return (
            <li key={item.id}>
              <div>
                <strong lang="en" translate="no">
                  {item.name}
                </strong>
                {state.equipment === item.id && <span> {t('character.shop.equipped')}</span>}
                {item.description && (
                  <p className="muted" lang="en" translate="no">
                    {item.description}
                  </p>
                )}
                <p className="muted">
                  {t('character.shop.holdings', {
                    owned: number(owned),
                    stock: stock === undefined ? t('character.shop.unlimited') : number(stock),
                  })}
                </p>
              </div>
              <div className="toolbar-actions">
                <button
                  aria-label={t('character.shop.buyLabel', {
                    item: item.name,
                    price,
                    currency: currency.name,
                  })}
                  disabled={
                    stock === 0 || balance < offer.price || owned >= Number.MAX_SAFE_INTEGER
                  }
                  onClick={() => onTrade('buy', item.id)}
                >
                  {stock === 0
                    ? t('character.shop.soldOut')
                    : t('character.shop.buy', { price, currency: currency.name })}
                </button>
                {offer.buyBack !== undefined && (
                  <button
                    className="ghost"
                    aria-label={t('character.shop.sellLabel', {
                      item: item.name,
                      price: number(offer.buyBack),
                      currency: currency.name,
                    })}
                    disabled={
                      owned < 1 ||
                      !Number.isSafeInteger(balance + offer.buyBack) ||
                      (stock !== undefined && stock >= Number.MAX_SAFE_INTEGER)
                    }
                    onClick={() => onTrade('sell', item.id)}
                  >
                    {t('character.shop.sell', {
                      price: number(offer.buyBack),
                      currency: currency.name,
                    })}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
