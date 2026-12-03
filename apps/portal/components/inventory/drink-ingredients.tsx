'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveDrinkIngredientsAction, saveMenuLinkAction } from '@/app/actions/inventory';
import { conditionLabels, fmtQty, scaleLabels } from '@/lib/inventory';
import type { RecipeBody } from '@/lib/validations/inventory';
import type { MenuRecipes } from '@/lib/db/inventory-queries';
import { IngredientEditor } from './recipe-editor';
import { useLeaveGuard } from './use-leave-guard';
import posStyles from '../pos/pos.module.css';
import styles from './inventory.module.css';

type DrinkRecipe = MenuRecipes['drinks'][string];
const choiceFor = (drink: DrinkRecipe) => drink.source === 'off' ? 'none' : drink.source === 'pinned' && drink.pinnedRecipeId ? drink.pinnedRecipeId : 'auto';

/**
 * A POS drink's ingredients, inside its menu card. They live in the recipe book so the next event's drink of the same
 * name reuses them; this panel picks the recipe and edits its lines without leaving the menu.
 */
export function DrinkIngredients({ eventId, drink, data, inventory }: { eventId: string; drink: { id: string; name: string }; data: DrinkRecipe; inventory: Pick<MenuRecipes, 'items' | 'recipes'> }) {
  const router = useRouter();
  const [editing, setEditing] = useState<RecipeBody | null>(null);
  // The recipe version the edit started from. The event page refreshes while this is open (other drinks, plans), and
  // sending the latest version instead would quietly overwrite a change someone else made in the meantime.
  const [baseVersion, setBaseVersion] = useState<number | undefined>(undefined);
  // After a conflict the panel reloads under the open edit, and the next save replaces the version now shown.
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [pending, startTransition] = useTransition();
  const recipe = data.recipe;
  const units = new Map(inventory.items.map(item => [item.name, { unit: item.unit }]));
  const names = inventory.items.map(item => item.name);
  const run = (work: () => Promise<{ ok: boolean; error?: string; conflict?: boolean }>, done: string) => startTransition(async () => {
    setError(''); setMessage('');
    try {
      const result = await work();
      if (!result.ok) { setError(result.error ?? 'That did not save.'); if (result.conflict) { setReplace(true); router.refresh(); } return; }
      setEditing(null); setReplace(false); setMessage(done); router.refresh();
    } catch { setError('Could not confirm the change. Refresh and try again.'); }
  });
  // A drink without a published recipe starts from an unpublished one of its name, if the book has it.
  const base = recipe ?? data.draft;
  const dirty = editing !== null && JSON.stringify(editing.ingredients) !== JSON.stringify(base?.ingredients ?? []);
  useLeaveGuard(dirty && !pending, `Leave without saving? Your ingredient edits for ${drink.name} will be lost.`);
  const start = () => { setBaseVersion(base?.version); setReplace(false); setEditing({ name: drink.name, category: 'Other', steps: [], notes: '', ingredients: base ? structuredClone(base.ingredients) : names.length ? [{ item: names[0], qty: 0, unit: units.get(names[0])?.unit ?? '', note: '', when: 'always', scale: 'fixed' }] : [] }); };
  const edit = (change: (draft: RecipeBody) => void) => setEditing(current => { if (!current) return current; const next = structuredClone(current); change(next); return next; });
  const save = () => editing && run(() => saveDrinkIngredientsAction({ eventId, menuItemId: drink.id, recipeId: base?.id ?? null, expectedVersion: replace ? base?.version : baseVersion, ingredients: editing.ingredients }),
    recipe ? 'Ingredients saved.' : data.draft ? `Published “${data.draft.name}” to the recipe book.` : `Saved to the recipe book as “${drink.name}”.`);
  const pinnedMissing = data.source === 'pinned' && !!data.pinnedRecipeId && !inventory.recipes.some(option => option.id === data.pinnedRecipeId);

  const status = data.source === 'off' ? 'Not tracked: orders of this drink do not change stock.'
    : recipe ? `Uses “${recipe.name}” from the recipe book${data.source === 'auto' ? ' because it has the same name' : ''}. Editing here changes that recipe for every drink that uses it.`
      : data.source === 'pinned' ? `The chosen recipe${data.pinnedName ? ` “${data.pinnedName}”` : ''} is not in the book, so nothing is deducted. Publish it or choose another.`
        : data.source === 'ambiguous' ? 'Two published recipes have this drink’s name. Choose the one it uses.'
          : data.draft ? `“${data.draft.name}” is an unpublished recipe in the book. Check its ingredients and save to publish it for this drink.`
            : 'No recipe yet. Add what one drink uses; it is saved to the recipe book under this drink’s name, so later events reuse it.';

  return <div className={styles.drinkIngredients}>
    <div className={styles.drinkIngredientsTop}>
      <h4>Ingredients<span className={styles.sub}>Saved on their own, not with Save drink</span></h4>
      <label>Recipe<select aria-label={`Recipe for ${drink.name}`} value={choiceFor(data)} disabled={!!editing} aria-busy={pending} onChange={e => run(() => saveMenuLinkAction({ eventId, menuItemId: drink.id, recipe: e.target.value }), 'Recipe choice saved.')}>
        <option value="auto">{data.source === 'auto' && recipe ? `${recipe.name} (same name)` : 'Recipe with the same name'}</option>
        {pinnedMissing && <option value={data.pinnedRecipeId!}>{data.pinnedName ?? 'Chosen recipe'} (not published)</option>}
        {inventory.recipes.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        <option value="none">Don’t track this drink</option>
      </select></label>
    </div>
    <p className={posStyles.muted}>{status}</p>

    {editing ? <>
      <IngredientEditor body={editing} names={names} stock={units} edit={edit} />
      <div className={posStyles.actions} style={{ marginTop: 8 }}>
        <button type="button" className={posStyles.secondary} disabled={pending} onClick={() => { if (dirty && !window.confirm(`Discard your ingredient edits for ${drink.name}?`)) return; setEditing(null); setError(''); }}>Cancel</button>
        <button type="button" className={posStyles.primary} disabled={pending || !editing.ingredients.length} onClick={save}>{pending ? 'Saving…' : 'Save ingredients'}</button>
      </div>
    </> : data.source === 'off' || data.source === 'ambiguous' || (data.source === 'pinned' && !recipe) ? null : recipe ? <>
      <ul className={styles.lineList}>{recipe.ingredients.map((line, index) => <li key={index}>
        <strong>{fmtQty(line.qty)} {units.get(line.item)?.unit ?? line.unit}</strong> {line.item}
        {(line.when !== 'always' || line.scale !== 'fixed') && <span className={styles.sub}>{[line.when !== 'always' ? conditionLabels[line.when] : '', line.scale !== 'fixed' ? scaleLabels[line.scale] : ''].filter(Boolean).join(' · ')}</span>}
        {!units.has(line.item) && <span className={`${styles.pill} ${styles.warn}`}>Not in inventory</span>}
      </li>)}</ul>
      {recipe.hasDraft ? <div className={styles.banner}>“{recipe.name}” has unpublished edits. <Link className={posStyles.textLink} href={`/admin/inventory/recipes/${recipe.id}`}>Finish them in the recipe book</Link> before changing its ingredients here.</div>
        : <div className={posStyles.actions}>
          <button type="button" className={posStyles.secondary} disabled={pending || !names.length} onClick={start}>Edit ingredients</button>
          <Link className={posStyles.textLink} href={`/admin/inventory/recipes/${recipe.id}`}>Method and notes in the recipe book</Link>
        </div>}
    </> : names.length ? <div className={posStyles.actions}><button type="button" className={posStyles.secondary} disabled={pending} onClick={start}>{data.draft ? 'Review and publish' : 'Add ingredients'}</button>
      {data.draft && <Link className={posStyles.textLink} href={`/admin/inventory/recipes/${data.draft.id}`}>Open the draft</Link>}</div>
      : <p className={posStyles.muted}>Add items on the <Link className={posStyles.textLink} href="/admin/inventory">Inventory</Link> page first; ingredients are picked from stock.</p>}

    {error && <p role="alert" className={posStyles.error}>{error}</p>}
    {message && !error && <p role="status" className={posStyles.muted}>{pending ? 'Saving…' : message}</p>}
  </div>;
}
