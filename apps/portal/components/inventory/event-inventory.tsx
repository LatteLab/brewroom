import Link from 'next/link';
import { demandRows, eventPlan, fmtMoney, fmtQty, stockMap, usageFromLogs } from '@/lib/inventory';
import type { getEventInventory } from '@/lib/db/inventory-queries';
import { CapacitySummary } from './capacity';
import { DrinkWarnings } from './drink-warnings';
import { NeedPill } from './pills';
import { PlannedServings } from './planned-servings';
import posStyles from '../pos/pos.module.css';
import styles from './inventory.module.css';

type View = NonNullable<Awaited<ReturnType<typeof getEventInventory>>>;

/**
 * The inventory side of a POS event: what stock can make of each drink, the shopping list for the planned servings
 * still to serve, and what the logged orders have used. Recipes are chosen in each drink's Ingredients in the menu.
 */
export function EventInventory({ view }: { view: View }) {
  const { event, menu, items, refs, logs, links, warnings } = view;
  const stock = stockMap(items);
  const current = menu.filter(drink => !drink.archivedAt);
  const plan = eventPlan(current.map(drink => ({ menuItemId: drink.id, name: drink.name, defaults: drink.options.defaults, plannedServings: drink.plannedServings, logged: drink.logged })), links, refs, stock);
  const plannedTotal = current.reduce((sum, drink) => sum + drink.plannedServings, 0);
  // Only a published recipe is really in use; a chosen recipe that was unpublished deducts nothing.
  const inUse = (recipeId: string | null) => { const recipe = recipeId ? refs.get(recipeId) : undefined; return recipe?.published ? recipe.published.name : null; };
  const usage = usageFromLogs(logs, links, refs);
  const used = demandRows(usage.byItem, stock);
  const totalLogged = logs.reduce((sum, log) => sum + log.quantity, 0);
  const untracked = usage.drinksUnlinked + usage.drinksUnpublished;
  const recipeText = (drink: View['menu'][number]) => inUse(drink.recipeInUse)
    ?? (drink.source === 'off' ? 'Not tracked' : drink.source === 'pinned' ? 'Chosen recipe is not published' : drink.source === 'ambiguous' ? 'Two recipes share this name' : 'No recipe yet');

  return <section className={posStyles.section} aria-labelledby="inventory-heading">
    <div className={posStyles.sectionTop}>
      <div><h2 id="inventory-heading">Inventory</h2><p className={posStyles.muted}>Logged drinks come off stock as they are recorded. Set each drink’s ingredients in the menu below.</p></div>
      <Link href="/admin/inventory" className={`${posStyles.secondary} ${styles.noWrap}`}>Stock and recipes</Link>
    </div>
    <DrinkWarnings warnings={warnings} />

    {menu.length ? <div className={styles.tableWrap}><table className={`${styles.table} ${styles.stack}`}>
      <thead><tr><th>Drink</th><th>Recipe</th><th>Can make now</th><th className={styles.r}>Logged</th><th className={styles.r}>Planned</th></tr></thead>
      <tbody>{menu.map(drink => <tr key={drink.id}>
        <td>{drink.name}{(drink.archivedAt || !drink.available) && <span className={styles.sub}>{drink.archivedAt ? 'Removed from the menu' : 'Unavailable'}</span>}</td>
        <td data-label="Recipe">{recipeText(drink)}</td>
        <td data-label="Can make now"><CapacitySummary capacity={drink.archivedAt ? null : drink.capacity} stacked /></td>
        <td data-label="Logged" className={styles.r}><strong>{drink.logged}</strong></td>
        <td data-label="Planned" className={styles.r}>{drink.archivedAt ? '—' : <PlannedServings key={`${drink.id}-${drink.plannedServings}`} eventId={event.id} drink={drink} />}</td>
      </tr>)}</tbody>
    </table></div> : <p className={posStyles.empty}>Add drinks to the menu below to see what stock can make.</p>}

    <h3 className={styles.subheading}>Shopping list</h3>
    {!plannedTotal ? <p className={posStyles.muted}>Enter planned servings above to see what this event needs and what to buy. Plans use each drink’s default choices.</p> : <>
      <p className={posStyles.muted}>For the drinks still to serve, at each drink’s default choices. Drinks already logged have come off on hand.</p>
      {(plan.unlinked.length > 0 || plan.unpublished.length > 0) && <div className={styles.banner}>Not counted because they have no published recipe: {[...plan.unlinked, ...plan.unpublished].join(', ')}.</div>}
      <p className={styles.summary}>
        <span><strong>{plannedTotal}</strong> planned</span>
        <span><strong>{plan.drinks}</strong> still to serve</span>
        <span><strong>{plan.short.length}</strong> {plan.short.length === 1 ? 'ingredient' : 'ingredients'} short</span>
        <span><strong>{fmtMoney(plan.cost)}</strong> ingredients{plan.drinks > 0 ? ` (${fmtMoney(plan.cost / plan.drinks)} a drink)` : ''}</span>
      </p>
      {plan.rows.length > 0 && <div className={styles.tableWrap}><table className={`${styles.table} ${styles.stack}`}>
        <thead><tr><th>Item</th><th className={styles.r}>Needed</th><th className={styles.r}>On hand</th><th>Stock</th><th>Buy</th></tr></thead>
        <tbody>{plan.rows.map(row => <tr key={row.item} className={row.known && !row.enough ? styles.short : undefined}>
          <td>{row.item}</td>
          <td data-label="Needed" className={styles.r}><span><strong>{fmtQty(row.needed)}</strong> {row.unit}</span></td>
          <td data-label="On hand" className={styles.r}>{row.onHand === null ? '—' : fmtQty(row.onHand)}</td>
          <td data-label="Stock"><NeedPill {...row} /></td>
          <td data-label="Buy">{!row.known ? 'Add to inventory' : row.enough ? '' : row.buyBags ? `${row.buyBags} × ${row.buyLabel}` : `${fmtQty(row.short)} ${row.unit}`}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}

    <h3 className={styles.subheading}>Used so far</h3>
    {!totalLogged ? <p className={posStyles.muted}>No orders logged for this event yet.</p> : <>
      <p className={styles.summary}>
        <span><strong>{totalLogged}</strong> {totalLogged === 1 ? 'drink' : 'drinks'} logged</span>
        <span><strong>{fmtMoney(used.reduce((sum, row) => sum + row.cost, 0))}</strong> in ingredients</span>
        {untracked > 0 && <span><strong>{untracked}</strong> not counted against stock</span>}
      </p>
      {used.length > 0 && <details className={posStyles.dataTable}><summary>Ingredients used ({used.length})</summary>
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Item</th><th className={styles.r}>Used</th><th className={styles.r}>Cost</th></tr></thead>
          <tbody>{used.map(row => <tr key={row.item}><td>{row.item}{!row.known && <span className={styles.sub}>Not in inventory</span>}</td><td className={styles.r}>{fmtQty(row.needed)} {row.unit}</td><td className={styles.r}>{fmtMoney(row.cost)}</td></tr>)}</tbody>
        </table></div>
      </details>}
    </>}
  </section>;
}
