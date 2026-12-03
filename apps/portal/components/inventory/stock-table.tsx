'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { countInventoryItemAction } from '@/app/actions/inventory';
import { countedQuantity, fmtQty, packageLabel, stockStatus, unitCost } from '@/lib/inventory';
import { POS_TIMEZONE, formatPosDate } from '@/lib/pos';
import { itemCategories } from '@/lib/validations/inventory';
import type { StockRow } from '@/lib/db/inventory-queries';
import { ItemDialog } from './item-dialog';
import { StockPill } from './pills';
import posStyles from '../pos/pos.module.css';
import styles from './inventory.module.css';
import { NumberInput } from './number-input';

const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: POS_TIMEZONE, month: 'short', day: 'numeric' });

function CountRow({ item }: { item: StockRow }) {
  const router = useRouter();
  const [sealed, setSealed] = useState<Record<string, number>>(Object.fromEntries(item.packages.map(option => [option.id, option.sealedBags])));
  const [openAmount, setOpenAmount] = useState(item.openAmount);
  // A saved count (or anyone's edit) brings a new version: reset the fields in place, not by remounting the row, so
  // keyboard focus stays on Save count.
  const [seenVersion, setSeenVersion] = useState(item.version);
  if (seenVersion !== item.version) { setSeenVersion(item.version); setSealed(Object.fromEntries(item.packages.map(option => [option.id, option.sealedBags]))); setOpenAmount(item.openAmount); }
  const [message, setMessage] = useState(''); const [pending, startTransition] = useTransition();
  const draft = { openAmount, packages: item.packages.map(option => ({ bagSize: option.bagSize, sealedBags: sealed[option.id] ?? option.sealedBags })) };
  const changed = openAmount !== item.openAmount || item.packages.some(option => sealed[option.id] !== option.sealedBags);
  const save = () => {
    if (pending) return;
    // Unchanged numbers after drinks were logged would wipe that usage. Allow it, because a recount can match, but ask.
    if (!changed && item.usedSinceCount > 0 && !window.confirm(`These are the numbers from the last count, and ${fmtQty(item.usedSinceCount)} ${item.unit} has been used since. Save them as a new count anyway? On hand would go back to ${fmtQty(item.counted)} ${item.unit}.`)) return;
    startTransition(async () => {
    setMessage('');
    try {
      const result = await countInventoryItemAction({ id: item.id, expectedVersion: item.version, openAmount, packages: item.packages.map(option => ({ id: option.id, sealedBags: sealed[option.id] ?? option.sealedBags })) });
      if (!result.ok) { setMessage(result.error); return; }
      router.refresh();
    } catch { setMessage('Could not confirm the count. Refresh and try again.'); }
    });
  };
  const number = (label: string, value: number, change: (value: number) => void) => <NumberInput min={0} step="any" inputMode="decimal" aria-label={label} value={value} readOnly={pending} onValue={value => change(value)} />;
  return <tr className={stockStatus(item.onHand, item.par) === 'ok' ? undefined : styles.short}>
    <td>{item.name}<span className={styles.sub}>{item.category} · ${unitCost(item.packages).toLocaleString('en-US', { maximumFractionDigits: 4 })} per {item.unit}{item.notes ? ` · ${item.notes}` : ''}</span></td>
    <td data-label="Count"><div className={styles.countGroup}>
      {item.packages.map(option => <label key={option.id}>Sealed, {packageLabel(option, item.unit)}{number(`Sealed bags of ${item.name}, ${packageLabel(option, item.unit)}`, sealed[option.id] ?? 0, value => setSealed(current => ({ ...current, [option.id]: value })))}</label>)}
      <label>Open ({item.unit}){number(`Open amount of ${item.name}`, openAmount, setOpenAmount)}</label>
    </div></td>
    <td data-label="On hand" className={styles.r}><strong>{fmtQty(changed ? countedQuantity(draft) : item.onHand)} {item.unit}</strong>
      <span className={`${styles.sub} ${item.usedSinceCount || changed ? '' : styles.noWrap}`} title={`Counted ${fmtQty(item.counted)} ${item.unit} on ${formatPosDate(item.countedAt)}`}>{changed ? 'New count, not saved' : item.usedSinceCount ? `${fmtQty(item.usedSinceCount)} used since the ${shortDate.format(item.countedAt)} count` : `Counted ${shortDate.format(item.countedAt)}`}</span>
      {!changed && item.onHand < 0 && <span className={styles.sub}>Usage exceeds the count: recount</span>}</td>
    <td data-label="Status"><StockPill quantity={item.onHand} par={item.par} />{item.par > 0 && <span className={styles.sub} style={{ whiteSpace: 'nowrap' }}>par {fmtQty(item.par)}</span>}</td>
    <td data-label=""><div className={posStyles.actions}>
      <button type="button" className={`${changed ? posStyles.primary : posStyles.secondary} ${styles.noWrap}`} aria-disabled={pending} onClick={save} aria-label={`Save count for ${item.name}`} title="Records what you counted as the new starting point">{pending ? 'Saving…' : 'Save count'}</button>
      <ItemDialog item={item} confirmOpen={changed ? `You typed a count for ${item.name} that is not saved. Saving an edit to the item discards it. Press Cancel and use Save count first, or OK to edit anyway.` : undefined} />
    </div>{message && <p role="alert" className={posStyles.error}>{message}</p>}</td>
  </tr>;
}

export function StockTable({ items }: { items: StockRow[] }) {
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('all'); const [lowOnly, setLowOnly] = useState(false);
  const q = search.trim().toLowerCase();
  // What needs buying comes first (out, then low), as in the POS stock list; the rest keep category order.
  const rank = { out: 0, low: 1, ok: 2 } as const;
  const shown = items.filter(item => (!q || item.name.toLowerCase().includes(q) || item.packages.some(option => option.supplier.toLowerCase().includes(q))) && (category === 'all' || item.category === category) && (!lowOnly || stockStatus(item.onHand, item.par) !== 'ok'))
    .sort((a, b) => rank[stockStatus(a.onHand, a.par)] - rank[stockStatus(b.onHand, b.par)]);
  return <>
    <div className={styles.toolbar}>
      <label>Search<input type="search" value={search} placeholder="Item or supplier" onChange={e => setSearch(e.target.value)} /></label>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value)}><option value="all">All</option>{itemCategories.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className={styles.toggle}><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} />At or below par only</label>
      <div style={{ marginLeft: 'auto' }}><ItemDialog /></div>
    </div>
    {!shown.length ? <p className={posStyles.empty}>{items.length ? 'No items match those filters.' : 'No items yet. Add one, or import the prototype’s data file under Import / export.'}</p> :
      <div className={styles.tableWrap}><table className={`${styles.table} ${styles.stack}`}>
        <thead><tr><th>Item</th><th>Count</th><th className={styles.r}>On hand</th><th>Status</th><th></th></tr></thead>
        <tbody>{shown.map(item => <CountRow key={item.id} item={item} />)}</tbody>
      </table></div>}
  </>;
}
