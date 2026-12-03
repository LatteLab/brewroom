'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { deleteInventoryItemAction, saveInventoryItemAction } from '@/app/actions/inventory';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { countedQuantity, fmtQty, unitCost } from '@/lib/inventory';
import { itemCategories, units, type ItemFields, type PackageFields } from '@/lib/validations/inventory';
import type { InventoryItem, InventoryItemPackage } from '@/lib/db/schema';
import posStyles from '../pos/pos.module.css';
import styles from './inventory.module.css';
import { NumberInput } from './number-input';

type Item = InventoryItem & { packages: InventoryItemPackage[]; usedSinceCount: number };
const blankOption: PackageFields = { supplier: '', bagSize: 0, costPerBag: 0, sealedBags: 0, preferred: true };
const blank: ItemFields = { name: '', category: 'Other', unit: 'ml', openAmount: 0, par: 0, notes: '', packages: [blankOption] };
function toFields(item: Item): ItemFields {
  const { name, category, unit, openAmount, par, notes } = item;
  return { name, category, unit, openAmount, par, notes, packages: item.packages.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags, preferred })) };
}
const money = (value: number) => `$${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;

/** `confirmOpen` asks before opening, for a row whose unsaved count an item save would discard. */
export function ItemDialog({ item, confirmOpen }: { item?: Item; confirmOpen?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<ItemFields>(item ? toFields(item) : blank);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ItemFields>(key: K, value: ItemFields[K]) => setFields(current => ({ ...current, [key]: value }));
  const setOption = (index: number, change: Partial<PackageFields>) => setFields(current => ({
    ...current, packages: current.packages.map((option, i) => i === index ? { ...option, ...change } : change.preferred ? { ...option, preferred: false } : option),
  }));
  const run = (work: () => Promise<{ ok: boolean; error?: string; conflict?: boolean }>) => startTransition(async () => {
    setError('');
    try { const result = await work(); if (!result.ok) { setError(result.error ?? 'That did not save.'); if (result.conflict) router.refresh(); return; } setOpen(false); router.refresh(); }
    catch { setError('Could not confirm the change. Refresh and try again.'); }
  });
  const perUnit = unitCost(fields.packages.filter(option => option.bagSize > 0));
  // A stray click outside or Escape must not throw away a half-typed item with several purchase options.
  const dirty = open && JSON.stringify(fields) !== JSON.stringify(item ? toFields(item) : blank);
  const save = () => {
    if (item && fields.unit !== item.unit && !window.confirm(`Change ${item.name} from ${item.unit} to ${fields.unit}? Nothing is converted: recipes that use it will read their amounts in ${fields.unit}, and the counts keep their numbers.`)) return;
    run(() => saveInventoryItemAction(item ? { ...fields, id: item.id, expectedVersion: item.version } : fields));
  };

  return <Dialog open={open} onOpenChange={value => {
    if (pending) return;
    if (value && confirmOpen && !window.confirm(confirmOpen)) return;
    if (!value && dirty && !window.confirm(item ? `Discard your changes to ${item.name}?` : 'Discard this new item?')) return;
    setOpen(value); setError(''); if (value) setFields(item ? toFields(item) : blank);
  }}>
    <DialogTrigger asChild><button type="button" className={item ? posStyles.secondary : posStyles.primary} aria-label={item ? `Edit ${item.name}` : undefined}>{item ? 'Edit' : 'Add item'}</button></DialogTrigger>
    <DialogContent className={`${posStyles.deleteDialog} sm:max-w-3xl`} showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{item ? 'Edit item' : 'Add item'}</DialogTitle>
        <DialogDescription>One item per ingredient. Buy it in several sizes or from several suppliers? Add each as a purchase option.{item ? ' Got a delivery? Add its bags to Sealed bags here. For a fresh stock count, use Save count in the stock table.' : ''}</DialogDescription>
      </DialogHeader>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <div className={styles.dialogGrid}>
          <label>Item name<input required maxLength={160} value={fields.name} placeholder="Whole milk" onChange={e => set('name', e.target.value)} />{item && <span className={styles.sub}>Renaming updates every recipe that uses it.</span>}</label>
          <label>Category<select value={fields.category} onChange={e => set('category', e.target.value as ItemFields['category'])}>{itemCategories.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Unit used in recipes<select value={fields.unit} onChange={e => set('unit', e.target.value as ItemFields['unit'])}>{units.map(u => <option key={u}>{u}</option>)}</select></label>
          <label>Par level, {fields.unit} (reorder at)<NumberInput inputMode="decimal" min={0} step="any" required value={fields.par} onValue={value => set('par', value)} /></label>
          <label>{item ? 'Open amount at last count' : 'Open amount'}, {fields.unit}<NumberInput inputMode="decimal" min={0} step="any" required value={fields.openAmount} onValue={value => set('openAmount', value)} /></label>
          <label>Notes<input maxLength={1000} value={fields.notes} placeholder="1 pump ≈ 10 ml" onChange={e => set('notes', e.target.value)} /></label>
        </div>
        <fieldset style={{ marginTop: 16 }}>
          <legend className="text-sm font-semibold">Purchase options</legend>
          <p className={posStyles.muted}>Enter what one bag costs; the cost per {fields.unit} is worked out for you.{fields.packages.length > 1 ? ` Shopping lists buy the preferred option${fields.packages.some(option => option.preferred) ? '' : ', or the cheapest per ' + fields.unit + ' while none is marked'}.` : ''}</p>
          {fields.packages.map((option, index) => <div className={styles.optionRow} key={option.id ?? `new-${index}`}>
            <label>Supplier<input maxLength={160} value={option.supplier} placeholder="Costco" onChange={e => setOption(index, { supplier: e.target.value })} /></label>
            <label>Bag size, {fields.unit}<NumberInput inputMode="decimal" min={0} step="any" required value={option.bagSize} onValue={value => setOption(index, { bagSize: value })} /></label>
            <label>Cost per bag ($)<NumberInput inputMode="decimal" min={0} step="any" required value={option.costPerBag} onValue={value => setOption(index, { costPerBag: value })} />
              <span className={styles.sub}>{option.bagSize > 0 ? `${money(option.costPerBag / option.bagSize)} per ${fields.unit}` : 'Enter a bag size'}</span></label>
            <label>Sealed bags<NumberInput inputMode="decimal" min={0} step="any" required value={option.sealedBags} onValue={value => setOption(index, { sealedBags: value })} /></label>
            {fields.packages.length > 1 ? <label className={styles.radio}><input type="radio" name="preferred" checked={option.preferred} onChange={() => setOption(index, { preferred: true })} />Preferred</label> : <span />}
            <button type="button" className={styles.iconButton} aria-label={`Remove purchase option ${index + 1}`} onClick={() => { if (option.id && option.sealedBags > 0 && !window.confirm(`Remove this purchase option? Its ${fmtQty(option.sealedBags)} sealed bag(s) come off the count when you save.`)) return; setFields(current => ({ ...current, packages: current.packages.filter((_, i) => i !== index) })); }}><X size={16} aria-hidden="true" /></button>
          </div>)}
          <button type="button" className={posStyles.secondary} onClick={() => setFields(current => ({ ...current, packages: [...current.packages, { ...blankOption, preferred: !current.packages.length }] }))}>Add purchase option</button>
          <p className={posStyles.muted} style={{ marginTop: 8 }}>{(() => {
            const counted = countedQuantity({ openAmount: fields.openAmount, packages: fields.packages });
            const used = item?.usedSinceCount ?? 0;
            return used > 0 ? `${fmtQty(counted - used)} ${fields.unit} on hand (${fmtQty(counted)} at last count, ${fmtQty(used)} used since)`
              : `${fmtQty(counted)} ${fields.unit} on hand`;
          })()} · average {money(perUnit)} per {fields.unit}</p>
        </fieldset>
        {error && <p role="alert" className={posStyles.error}>{error}</p>}
        <DialogFooter className="mt-4">
          {item && <button type="button" className={posStyles.danger} disabled={pending} onClick={() => {
            if (!window.confirm(`Delete “${item.name}” and its purchase options? This cannot be undone.`)) return;
            run(() => deleteInventoryItemAction({ id: item.id, expectedVersion: item.version }));
          }}>Delete item</button>}
          <button type="button" className={posStyles.secondary} disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
          <button type="submit" className={posStyles.primary} disabled={pending}>{pending ? 'Saving…' : item ? 'Save' : 'Add item'}</button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
