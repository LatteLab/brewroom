'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { InventoryConflict, csvToInventory } from '@/lib/inventory';
import { PosError } from '@/lib/pos';
import { requirePosActor } from '@/lib/pos-access';
import {
  countInventoryItem, createRecipe, deleteEquipment, deleteInventoryItem, deleteRecipe, discardRecipeDraft, importBundle, importInventoryItems,
  publishRecipe, saveDrinkIngredients, saveEquipment, saveInventoryItem, saveMenuLink, saveRecipeDraft, unpublishRecipe,
} from '@/lib/db/inventory-queries';
import { importBundleSchema, importCsvSchema } from '@/lib/validations/inventory';

function failure(error: unknown) {
  if (error instanceof z.ZodError) return { ok: false as const, error: error.issues.map(issue => issue.message).join(' ') };
  if (error instanceof InventoryConflict) return { ok: false as const, error: error.message, conflict: true as const };
  // Inventory errors are POS errors: both are messages a person can act on.
  if (error instanceof PosError) return { ok: false as const, error: error.message };
  console.error('Inventory operation failed', error);
  return { ok: false as const, error: 'Could not confirm the change. Refresh and try again.' };
}
// Stock estimates depend on recipes, links and counts together, and POS event pages show them beside the menu, so
// every write refreshes the inventory tab and the POS pages.
function refresh() { revalidatePath('/admin/inventory', 'layout'); revalidatePath('/admin/pos', 'layout'); }

export async function saveInventoryItemAction(input: unknown) {
  try { const item = await saveInventoryItem(await requirePosActor(), input); refresh(); return { ok: true as const, item }; } catch (error) { return failure(error); }
}
export async function countInventoryItemAction(input: unknown) {
  try { const item = await countInventoryItem(await requirePosActor(), input); refresh(); return { ok: true as const, item }; } catch (error) { return failure(error); }
}
export async function deleteInventoryItemAction(input: unknown) {
  try { await deleteInventoryItem(await requirePosActor(), input); refresh(); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function importInventoryCsvAction(input: unknown) {
  try {
    const actor = await requirePosActor(); const { text } = importCsvSchema.parse(input);
    const parsed = csvToInventory(text);
    if (!parsed.items.length) return { ok: false as const, error: parsed.errors.join(' ') || 'No rows found.' };
    const result = await importInventoryItems(actor, parsed.items); refresh();
    return { ok: true as const, ...result, skipped: parsed.errors };
  } catch (error) { return failure(error); }
}
export async function saveEquipmentAction(input: unknown) {
  try { const item = await saveEquipment(await requirePosActor(), input); refresh(); return { ok: true as const, item }; } catch (error) { return failure(error); }
}
export async function deleteEquipmentAction(input: unknown) {
  try { await deleteEquipment(await requirePosActor(), input); refresh(); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function createRecipeAction(input: unknown) {
  try { const recipe = await createRecipe(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function saveRecipeDraftAction(input: unknown) {
  try { const recipe = await saveRecipeDraft(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function publishRecipeAction(input: unknown) {
  try { const recipe = await publishRecipe(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function discardRecipeDraftAction(input: unknown) {
  try { const recipe = await discardRecipeDraft(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function unpublishRecipeAction(input: unknown) {
  try { const recipe = await unpublishRecipe(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function deleteRecipeAction(input: unknown) {
  try { await deleteRecipe(await requirePosActor(), input); refresh(); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function saveMenuLinkAction(input: unknown) {
  try { const link = await saveMenuLink(await requirePosActor(), input); refresh(); return { ok: true as const, link }; } catch (error) { return failure(error); }
}
export async function saveDrinkIngredientsAction(input: unknown) {
  try { const recipe = await saveDrinkIngredients(await requirePosActor(), input); refresh(); return { ok: true as const, recipe }; } catch (error) { return failure(error); }
}
export async function importBundleAction(input: unknown) {
  try {
    const actor = await requirePosActor(); const { text } = importBundleSchema.parse(input);
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (error) { return { ok: false as const, error: `That is not valid JSON: ${(error as Error).message}` }; }
    const result = await importBundle(actor, parsed); refresh();
    return { ok: true as const, ...result };
  } catch (error) { return failure(error); }
}
