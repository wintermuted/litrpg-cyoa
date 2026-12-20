import type { BookDef, GameState } from '@litrpg-cyoa/engine';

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
  const merchant = book.merchants?.find((entry) => entry.id === state.scene.shop);
  if (!merchant || state.combat) return null;
  const currency = book.items.find((item) => item.id === merchant.currency)!;
  const balance = state.inventory[currency.id] ?? 0;
  return (
    <section className="shop" aria-label={`Shop: ${merchant.name}`}>
      <h2>{merchant.name}</h2>
      <p role="status">
        {currency.name}: {balance}
      </p>
      <ul className="shop-offers">
        {merchant.inventory.map((offer) => {
          const item = book.items.find((entry) => entry.id === offer.item)!;
          const owned = state.inventory[item.id] ?? 0;
          const stock = state.shopStock?.[merchant.id]?.[item.id] ?? offer.stock;
          return (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                {state.equipment === item.id && <span> (equipped)</span>}
                {item.description && <p className="muted">{item.description}</p>}
                <p className="muted">
                  Owned: {owned} · Stock: {stock ?? 'Unlimited'}
                </p>
              </div>
              <div className="toolbar-actions">
                <button
                  aria-label={`Buy ${item.name} for ${offer.price} ${currency.name}`}
                  disabled={
                    stock === 0 || balance < offer.price || owned >= Number.MAX_SAFE_INTEGER
                  }
                  onClick={() => onTrade('buy', item.id)}
                >
                  {stock === 0 ? 'Sold out' : `Buy · ${offer.price} ${currency.name}`}
                </button>
                {offer.buyBack !== undefined && (
                  <button
                    className="ghost"
                    aria-label={`Sell ${item.name} for ${offer.buyBack} ${currency.name}`}
                    disabled={
                      owned < 1 ||
                      !Number.isSafeInteger(balance + offer.buyBack) ||
                      (stock !== undefined && stock >= Number.MAX_SAFE_INTEGER)
                    }
                    onClick={() => onTrade('sell', item.id)}
                  >
                    Sell · {offer.buyBack} {currency.name}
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
