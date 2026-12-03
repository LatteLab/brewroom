'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveMenuLinkAction } from '@/app/actions/inventory';
import posStyles from '../pos/pos.module.css';
import styles from './inventory.module.css';
import { NumberInput } from './number-input';

/** How many of a drink the event expects to serve; the shopping list plans for the ones not yet logged.
 * Saves on Enter, on Save, or when focus leaves the field, so a typed plan is never silently dropped. */
export function PlannedServings({ eventId, drink }: { eventId: string; drink: { id: string; name: string; plannedServings: number; logged: number } }) {
  const router = useRouter();
  const [planned, setPlanned] = useState(drink.plannedServings);
  // A saved plan comes back as a new prop: take it in place, not by remounting, so keyboard focus stays in the field.
  const [seen, setSeen] = useState(drink.plannedServings);
  if (seen !== drink.plannedServings) { setSeen(drink.plannedServings); setPlanned(drink.plannedServings); }
  const [error, setError] = useState(''); const [pending, startTransition] = useTransition();
  const dirty = planned !== drink.plannedServings;
  const save = () => startTransition(async () => {
    setError('');
    try {
      const result = await saveMenuLinkAction({ eventId, menuItemId: drink.id, plannedServings: planned });
      if (!result.ok) { setError(result.error); return; }
      router.refresh();
    } catch { setError('Could not confirm the change. Refresh and try again.'); }
  });
  return <div className={styles.planned}>
    <form className={styles.plannedForm} onSubmit={e => { e.preventDefault(); if (dirty) save(); }}
      onBlur={e => { if (dirty && !pending && !e.currentTarget.contains(e.relatedTarget)) save(); }}>
      <NumberInput min={0} step={1} inputMode="numeric" aria-label={`Planned servings of ${drink.name}`} value={planned} readOnly={pending} onValue={value => setPlanned(Math.max(0, Math.floor(value)))} />
      {dirty && <button type="submit" className={posStyles.primary} disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>}
    </form>
    {planned > 0 && !dirty && <span className={styles.sub}>{Math.round(drink.logged / planned * 100)}% logged</span>}
    {error && <p role="alert" className={posStyles.error}>{error}</p>}
  </div>;
}
