import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './index';
import { inventoryEquipment, inventoryItemPackages, inventoryItems, inventoryMenuLinks, inventoryRecipes, posDrinkLogs, posEvents, posMenuItems, type InventoryItem, type InventoryItemPackage, type InventoryRecipe } from './schema';
import {
  InventoryConflict, InventoryError, countedQuantity, drinkCapacities, fmtQty, drinkWarnings, nameKey, readBundle, recipeRefs, resolveDrinkRecipes, slugify, stockMap, usageFromLogs, workingBody,
  type ImportItem, type LinkRow, type UsageLog,
} from '../inventory';
import { assertPosAdmin, type PosActor } from '../pos';
import {
  countItemSchema, createRecipeSchema, deleteByIdSchema, drinkIngredientsSchema, itemFieldsSchema, itemKey, menuLinkSchema, packageKey, recipeBodySchema, recipeTransitionSchema, saveDraftSchema, saveEquipmentSchema, saveItemSchema,
  type Ingredient, type ItemFields, type RecipeBody,
} from '../validations/inventory';
import { configurationSchema } from '../validations/pos';

// Inventory is an admin tool, like POS, and uses the same check. Every exported function checks again.
const admin = assertPosAdmin;
const uuid = (value: unknown) => z.uuid().parse(value);
const readOnly = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function uniqueConstraint(error: unknown) {
  for (let e: unknown = error; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    const value = e as { code?: string; constraint_name?: string };
    if (value.code === '23505') return value.constraint_name ?? 'unknown';
  }
  return null;
}
/** Turn a unique-constraint race into a readable error. `messages` maps constraint names to text. */
async function unique<T>(work: Promise<T>, messages: Record<string, string>, fallback: string) {
  try { return await work; } catch (error) { const name = uniqueConstraint(error); if (name) throw new InventoryError(messages[name] ?? fallback); throw error; }
}
const itemUniqueMessages = { inventory_item_name: 'Another item already has that name.', inventory_package_option: 'Two purchase options have the same supplier and bag size.', inventory_package_preferred: 'Only one purchase option can be preferred.' };

// ----------------------------------------------------------------- reads

/**
 * Valid logs recorded after the earliest item count, aggregated in SQL. Rows are grouped by drink, configuration and
 * the count interval they fall in (the latest `counted_at` before them). Every log in a group is on the same side of
 * every item's count, so the group's earliest time is an exact stand-in for `usageFromLogs`, and the result grows with
 * counts × drinks × configurations rather than with every drink ever logged.
 */
async function usageGroups(tx: Tx): Promise<UsageLog[]> {
  const rows = await tx.execute(sql`
    select ${posDrinkLogs.menuItemId} as "menuItemId", ${posDrinkLogs.configuration} as "configuration",
      sum(${posDrinkLogs.quantity})::int as "quantity", min(${posDrinkLogs.recordedAt}) as "recordedAt"
    from ${posDrinkLogs}
    cross join lateral (select max(${inventoryItems.countedAt}) as after_count from ${inventoryItems} where ${inventoryItems.countedAt} < ${posDrinkLogs.recordedAt}) as count_window
    where ${posDrinkLogs.voidedAt} is null and count_window.after_count is not null
    group by ${posDrinkLogs.menuItemId}, ${posDrinkLogs.configuration}, count_window.after_count`);
  return rows.map(row => usageGroupSchema.parse(row));
}
const usageGroupSchema = z.object({ menuItemId: z.uuid(), configuration: configurationSchema, quantity: z.number().int().positive(), recordedAt: z.coerce.date() });

/** Recipe overrides for these POS drinks, keyed by menu item. Drinks without a row follow their name. */
async function linkRows(tx: Tx, menuItemIds: string[]) {
  if (!menuItemIds.length) return new Map<string, LinkRow>();
  const rows = await tx.select({ menuItemId: inventoryMenuLinks.menuItemId, recipeId: inventoryMenuLinks.recipeId, track: inventoryMenuLinks.track }).from(inventoryMenuLinks).where(inArray(inventoryMenuLinks.menuItemId, menuItemIds));
  return new Map(rows.map(row => [row.menuItemId, row]));
}

function withPackages<T extends InventoryItem>(items: T[], packages: InventoryItemPackage[]) {
  const byItem = new Map<string, InventoryItemPackage[]>();
  for (const option of packages) byItem.set(option.itemId, [...(byItem.get(option.itemId) ?? []), option]);
  return items.map(item => ({ ...item, packages: byItem.get(item.id) ?? [] }));
}
async function itemsWithPackages(tx: Tx) {
  const items = await tx.select().from(inventoryItems).orderBy(asc(inventoryItems.category), asc(inventoryItems.name));
  // A stable, readable order: options added together share a creation time, so sort by what people recognise.
  const packages = await tx.select().from(inventoryItemPackages).orderBy(asc(inventoryItemPackages.supplier), asc(inventoryItemPackages.bagSize), asc(inventoryItemPackages.id));
  return withPackages(items, packages);
}

/** Items with their counted quantity, POS usage since that count, and what is on hand now. */
async function stockWithUsage(tx: Tx) {
  const items = await itemsWithPackages(tx);
  const recipes = await tx.select().from(inventoryRecipes);
  const refs = recipeRefs(recipes);
  const groups = await usageGroups(tx);
  const drinkIds = [...new Set(groups.map(group => group.menuItemId))];
  const drinks = drinkIds.length ? await tx.select({ id: posMenuItems.id, name: posMenuItems.name }).from(posMenuItems).where(inArray(posMenuItems.id, drinkIds)) : [];
  const { links } = resolveDrinkRecipes(drinks, await linkRows(tx, drinkIds), refs);
  const usage = usageFromLogs(groups, links, refs, new Map(items.map(item => [item.name, item.countedAt])));
  return {
    recipes, refs,
    items: items.map(item => {
      const counted = countedQuantity(item); const usedSinceCount = usage.byItem.get(item.name) ?? 0;
      return { ...item, counted, usedSinceCount, onHand: counted - usedSinceCount };
    }),
  };
}
export type StockRow = Awaited<ReturnType<typeof stockWithUsage>>['items'][number];

/**
 * What stock can make of the drinks on these POS events' menus, and which are running low (20 or fewer left).
 * Removed drinks are skipped; temporarily unavailable drinks get a figure but no warning, since nobody can order them.
 */
async function menuCapacity(tx: Tx, eventIds: string[], stock: Awaited<ReturnType<typeof stockWithUsage>>) {
  if (!eventIds.length) return { drinks: [], warnings: [] };
  const menu = await tx.select({ id: posMenuItems.id, eventId: posMenuItems.eventId, name: posMenuItems.name, options: posMenuItems.options, available: posMenuItems.available })
    .from(posMenuItems).where(and(inArray(posMenuItems.eventId, eventIds), isNull(posMenuItems.archivedAt))).orderBy(asc(posMenuItems.sortOrder), asc(posMenuItems.name));
  const { links } = resolveDrinkRecipes(menu, await linkRows(tx, menu.map(drink => drink.id)), stock.refs);
  const lines = stockMap(stock.items);
  const capacities = drinkCapacities(menu, links, stock.refs, lines);
  const eventOf = new Map(menu.map(drink => [drink.id, drink.eventId]));
  return {
    drinks: menu.flatMap(drink => { const capacity = capacities.get(drink.id); return capacity ? [{ id: drink.id, eventId: drink.eventId, name: drink.name, available: drink.available, capacity }] : []; }),
    warnings: drinkWarnings(menu.filter(drink => drink.available), links, stock.refs, lines).map(warning => ({ ...warning, eventId: eventOf.get(warning.menuItemId)! })),
  };
}

export async function getInventoryStock(actor: PosActor) {
  admin(actor);
  return db.transaction(async tx => {
    const stock = await stockWithUsage(tx);
    // Warn for every event that has not ended yet, so a shortage shows before service as well as during it.
    const live = await tx.select({ id: posEvents.id, name: posEvents.name, startsAt: posEvents.startsAt }).from(posEvents).where(sql`${posEvents.endsAt} > now()`).orderBy(asc(posEvents.startsAt));
    const names = new Map(live.map(event => [event.id, event.name]));
    const { drinks, warnings } = await menuCapacity(tx, live.map(event => event.id), stock);
    // The current or next event is the one whose drinks the stock page summarises.
    const orderable = drinks.filter(drink => drink.available);
    const next = live.find(event => orderable.some(drink => drink.eventId === event.id)) ?? null;
    return {
      items: stock.items,
      warnings: warnings.map(warning => ({ ...warning, eventName: names.get(warning.eventId) ?? '' })),
      nextEvent: next ? { ...next, drinks: orderable.filter(drink => drink.eventId === next.id) } : null,
    };
  }, readOnly);
}
/** Drink warnings for one POS event, for the kiosk. */
export async function getDrinkWarnings(actor: PosActor, eventId: string) {
  admin(actor); const id = uuid(eventId);
  return db.transaction(async tx => (await menuCapacity(tx, [id], await stockWithUsage(tx))).warnings, readOnly);
}
export async function listRecipes(actor: PosActor) {
  admin(actor);
  return db.select().from(inventoryRecipes).orderBy(asc(inventoryRecipes.slug));
}
export async function getRecipeWithStock(actor: PosActor, recipeId: string) {
  admin(actor); const id = uuid(recipeId);
  return db.transaction(async tx => {
    const [recipe] = await tx.select().from(inventoryRecipes).where(eq(inventoryRecipes.id, id));
    if (!recipe) return null;
    const { items, refs } = await stockWithUsage(tx);
    // Drinks pour this recipe by a pin or by matching its name, so resolve every current menu drink the same way usage does.
    const drinks = await tx.select({ menuItemId: posMenuItems.id, eventId: posEvents.id, eventName: posEvents.name, startsAt: posEvents.startsAt, drinkName: posMenuItems.name })
      .from(posMenuItems).innerJoin(posEvents, eq(posEvents.id, posMenuItems.eventId)).where(isNull(posMenuItems.archivedAt)).orderBy(desc(posEvents.startsAt));
    const { links } = resolveDrinkRecipes(drinks.map(drink => ({ id: drink.menuItemId, name: drink.drinkName })), await linkRows(tx, drinks.map(drink => drink.menuItemId)), refs);
    return { recipe, items, linked: drinks.filter(drink => links.get(drink.menuItemId) === id) };
  }, readOnly);
}
export async function listEquipment(actor: PosActor) {
  admin(actor);
  return db.select().from(inventoryEquipment).orderBy(asc(inventoryEquipment.category), asc(inventoryEquipment.name));
}

/**
 * Everything the inventory section of a POS event page needs, read in one snapshot: the menu with each drink's
 * recipe and plan, current stock, the event's valid drink logs for actual usage, and drinks running low.
 */
export async function getEventInventory(actor: PosActor, eventId: string) {
  admin(actor); const id = uuid(eventId);
  return db.transaction(async tx => {
    const [event] = await tx.select().from(posEvents).where(eq(posEvents.id, id));
    if (!event) return null;
    const menu = await tx.select({ id: posMenuItems.id, name: posMenuItems.name, options: posMenuItems.options, available: posMenuItems.available, archivedAt: posMenuItems.archivedAt, sortOrder: posMenuItems.sortOrder, recipeId: inventoryMenuLinks.recipeId, track: inventoryMenuLinks.track, plannedServings: inventoryMenuLinks.plannedServings })
      .from(posMenuItems).leftJoin(inventoryMenuLinks, eq(inventoryMenuLinks.menuItemId, posMenuItems.id)).where(eq(posMenuItems.eventId, id)).orderBy(asc(posMenuItems.sortOrder), asc(posMenuItems.name));
    const stock = await stockWithUsage(tx);
    const logs = (await tx.select({ menuItemId: posDrinkLogs.menuItemId, configuration: posDrinkLogs.configuration, quantity: posDrinkLogs.quantity, recordedAt: posDrinkLogs.recordedAt })
      .from(posDrinkLogs).where(and(eq(posDrinkLogs.eventId, id), isNull(posDrinkLogs.voidedAt)))).map(row => ({ ...row, configuration: configurationSchema.parse(row.configuration) }));
    const loggedBy = new Map<string, number>();
    for (const log of logs) loggedBy.set(log.menuItemId, (loggedBy.get(log.menuItemId) ?? 0) + log.quantity);
    const rows = new Map(menu.filter(drink => drink.track !== null).map(drink => [drink.id, { menuItemId: drink.id, recipeId: drink.recipeId, track: drink.track! }]));
    const { links, source } = resolveDrinkRecipes(menu, rows, stock.refs);
    const capacity = await menuCapacity(tx, [id], stock);
    const capacityOf = new Map(capacity.drinks.map(drink => [drink.id, drink.capacity]));
    return {
      event, items: stock.items, recipes: stock.recipes, refs: stock.refs, logs, links,
      warnings: capacity.warnings,
      // Removed drinks stay listed only while they have valid orders, so their usage can still be attributed.
      menu: menu.filter(drink => !drink.archivedAt || loggedBy.has(drink.id)).map(drink => ({
        ...drink, plannedServings: drink.plannedServings ?? 0, logged: loggedBy.get(drink.id) ?? 0,
        source: source.get(drink.id)!, recipeInUse: links.get(drink.id) ?? null, capacity: capacityOf.get(drink.id) ?? null,
      })),
    };
  }, readOnly);
}

/**
 * For the POS menu editor: the recipe each current drink uses, with the lines that drink deducts, plus the stock items
 * and published recipes to choose from. A recipe with unpublished edits is flagged, since editing it from the menu
 * would bypass them.
 */
export async function getMenuRecipes(actor: PosActor, eventId: string) {
  admin(actor); const id = uuid(eventId);
  return db.transaction(async tx => {
    const menu = await tx.select({ id: posMenuItems.id, name: posMenuItems.name }).from(posMenuItems).where(and(eq(posMenuItems.eventId, id), isNull(posMenuItems.archivedAt)));
    const recipes = await tx.select().from(inventoryRecipes);
    const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
    const rows = await linkRows(tx, menu.map(drink => drink.id));
    const { links, source } = resolveDrinkRecipes(menu, rows, recipeRefs(recipes));
    const items = await tx.select({ name: inventoryItems.name, unit: inventoryItems.unit }).from(inventoryItems).orderBy(asc(inventoryItems.name));
    const drafts = draftsByName(recipes);
    return {
      items,
      recipes: recipes.flatMap(recipe => recipe.published ? [{ id: recipe.id, name: recipe.published.name }] : []).sort((a, b) => a.name.localeCompare(b.name)),
      drinks: Object.fromEntries(menu.map(drink => {
        const recipe = byId.get(links.get(drink.id) ?? '');
        const pinnedRecipeId = rows.get(drink.id)?.recipeId ?? null; const pinned = pinnedRecipeId ? byId.get(pinnedRecipeId) : undefined;
        return [drink.id, {
          source: source.get(drink.id)!, pinnedRecipeId, pinnedName: pinned ? workingBody(pinned).name : null,
          recipe: recipe?.published ? { id: recipe.id, name: recipe.published.name, version: recipe.version, ingredients: recipe.published.ingredients, hasDraft: !!recipe.draft } : null,
          // A drink with no published recipe may still have an unpublished one of its name; the menu offers to publish that.
          draft: source.get(drink.id) === 'unmatched' ? draftOf(drafts, drink.name) : null,
        }];
      })),
    };
  }, readOnly);
}
export type MenuRecipes = Awaited<ReturnType<typeof getMenuRecipes>>;

/** Never-published recipes by name key; a name two of them share maps to null, like published name matching. */
function draftsByName(recipes: InventoryRecipe[]) {
  const byName = new Map<string, InventoryRecipe | null>();
  for (const recipe of recipes) {
    if (recipe.published) continue;
    const key = nameKey(workingBody(recipe).name);
    if (key) byName.set(key, byName.has(key) ? null : recipe);
  }
  return byName;
}
function draftOf(drafts: Map<string, InventoryRecipe | null>, drinkName: string) {
  const recipe = drafts.get(nameKey(drinkName));
  return recipe ? { id: recipe.id, name: workingBody(recipe).name, version: recipe.version, ingredients: workingBody(recipe).ingredients } : null;
}

export async function getExportData(actor: PosActor) {
  admin(actor);
  return db.transaction(async tx => ({
    // With usage, so the CSV's "Qty on hand" matches the Stock page rather than the last count.
    items: (await stockWithUsage(tx)).items,
    equipment: await tx.select().from(inventoryEquipment).orderBy(asc(inventoryEquipment.category), asc(inventoryEquipment.name)),
    recipes: await tx.select().from(inventoryRecipes).orderBy(asc(inventoryRecipes.slug)),
  }), readOnly);
}

// ------------------------------------------------------------- inventory

function itemValues(value: ItemFields) {
  const { name, category, unit, openAmount, par, notes } = value;
  return { name, category, unit, openAmount, par, notes };
}
function optionValues({ supplier, bagSize, costPerBag, sealedBags, preferred }: ItemFields['packages'][number]) {
  return { supplier, bagSize, costPerBag, sealedBags, preferred };
}
async function packagesOf(tx: Tx, itemId: string) {
  return tx.select().from(inventoryItemPackages).where(eq(inventoryItemPackages.itemId, itemId)).for('update');
}
/** Make an item's purchase options exactly `next`: update those with an id, add the rest, remove what is missing. */
async function replacePackages(tx: Tx, itemId: string, next: ItemFields['packages']) {
  const current = await packagesOf(tx, itemId);
  const byId = new Map(current.map(option => [option.id, option]));
  const foreign = next.find(option => option.id && !byId.has(option.id));
  if (foreign) throw new InventoryError('A purchase option changed. Refresh before saving again.');
  const keep = next.flatMap(option => option.id ? [option.id] : []);
  await tx.delete(inventoryItemPackages).where(and(eq(inventoryItemPackages.itemId, itemId), keep.length ? notInArray(inventoryItemPackages.id, keep) : undefined));
  // The supplier/size index is checked row by row, so swapping two options' keys would collide mid-update. Park every
  // changing key on a unique placeholder first (a private-use character, since text cannot hold NUL), and clear `preferred` so moving it never trips the one-preferred index.
  for (const option of next) {
    const before = option.id ? byId.get(option.id) : undefined;
    if (before && packageKey(before.supplier, before.bagSize) !== packageKey(option.supplier, option.bagSize)) {
      await tx.update(inventoryItemPackages).set({ supplier: `\uE000${before.id}` }).where(eq(inventoryItemPackages.id, before.id));
    }
  }
  await tx.update(inventoryItemPackages).set({ preferred: false }).where(eq(inventoryItemPackages.itemId, itemId));
  for (const option of next) {
    if (option.id) await tx.update(inventoryItemPackages).set(optionValues(option)).where(eq(inventoryItemPackages.id, option.id));
    else await tx.insert(inventoryItemPackages).values({ ...optionValues(option), itemId });
  }
}

/** Recipes refer to items by name, so a rename rewrites those references in the same transaction. */
async function renameInRecipes(tx: Tx, from: string, to: string, actorId: string) {
  const recipes = await tx.select().from(inventoryRecipes).for('update');
  // Matched like item names, so a line stored before lines followed the item's exact name is renamed too.
  const old = itemKey(from); const uses = (line: Ingredient) => itemKey(line.item) === old;
  const rename = (body: RecipeBody | null) => body && body.ingredients.some(uses) ? { ...body, ingredients: body.ingredients.map(i => uses(i) ? { ...i, item: to } : i) } : body;
  for (const recipe of recipes) {
    const published = rename(recipe.published); const draft = rename(recipe.draft);
    if (published === recipe.published && draft === recipe.draft) continue;
    await tx.update(inventoryRecipes).set({ published, draft, version: recipe.version + 1, updatedAt: new Date(), updatedBy: actorId }).where(eq(inventoryRecipes.id, recipe.id));
  }
}

/**
 * Recipe lines name their item, and stock matches lines to items by exact name. Lines are stored under the item's own
 * name (matched without case or invisible characters), so "whole milk" in a file or request pours from "Whole milk".
 */
async function itemNames(tx: Tx) {
  return new Map((await tx.select({ name: inventoryItems.name }).from(inventoryItems)).map(row => [itemKey(row.name), row.name]));
}
function withItemNames<T extends { ingredients: Ingredient[] }>(body: T, names: Map<string, string>): T {
  return { ...body, ingredients: body.ingredients.map(line => ({ ...line, item: names.get(itemKey(line.item)) ?? line.item })) };
}

// Count times use the database clock, the same clock that stamps POS orders, so an order is never put on the wrong
// side of a count by a skewed app server.
const countedNow = sql`now()`;

/**
 * Create an item, or edit one. Editing never moves the count time: an edit is an adjustment (a new supplier, a price,
 * removing a purchase option), and drinks logged since the last count still come off. Only Save count and an import
 * that changes the counted total record a new count.
 */
export async function saveInventoryItem(actor: PosActor, input: unknown) {
  admin(actor); const value = saveItemSchema.parse(input);
  return unique(db.transaction(async tx => {
    if (!value.id) {
      const [created] = await tx.insert(inventoryItems).values({ ...itemValues(value), updatedBy: actor.id }).returning();
      if (value.packages.length) await tx.insert(inventoryItemPackages).values(value.packages.map(option => ({ ...optionValues(option), itemId: created.id })));
      return created;
    }
    if (!value.expectedVersion) throw new InventoryError('Refresh the inventory before editing.');
    const [current] = await tx.select().from(inventoryItems).where(eq(inventoryItems.id, value.id)).for('update');
    if (!current) throw new InventoryError('That item is no longer in the inventory.');
    if (current.version !== value.expectedVersion) throw new InventoryConflict('Someone else changed this item since you opened it. Your edits are still here: Save again to replace that version, or Cancel to see it.');
    if (current.name !== value.name) await renameInRecipes(tx, current.name, value.name, actor.id);
    await replacePackages(tx, current.id, value.packages);
    const [item] = await tx.update(inventoryItems).set({ ...itemValues(value), version: current.version + 1, updatedAt: new Date(), updatedBy: actor.id }).where(eq(inventoryItems.id, current.id)).returning();
    return item;
  }), itemUniqueMessages, 'Another item already has that name.');
}

/** Record a physical count. The count time moves to now, so only drinks logged after this come off. */
export async function countInventoryItem(actor: PosActor, input: unknown) {
  admin(actor); const value = countItemSchema.parse(input);
  return db.transaction(async tx => {
    const [item] = await tx.update(inventoryItems).set({ openAmount: value.openAmount, countedAt: countedNow, version: value.expectedVersion + 1, updatedAt: new Date(), updatedBy: actor.id })
      .where(and(eq(inventoryItems.id, value.id), eq(inventoryItems.version, value.expectedVersion))).returning();
    if (!item) throw new InventoryError('This item changed. Refresh before recording the count.');
    const known = new Set((await packagesOf(tx, item.id)).map(option => option.id));
    for (const option of value.packages) {
      if (!known.has(option.id)) throw new InventoryError('A purchase option changed. Refresh before recording the count.');
      await tx.update(inventoryItemPackages).set({ sealedBags: option.sealedBags }).where(eq(inventoryItemPackages.id, option.id));
    }
    return item;
  });
}

/**
 * Delete an item no recipe uses. Recipes name their items, so deleting one in use would quietly stop those drinks
 * deducting it; the recipes are locked so a concurrent edit cannot add the item back mid-delete.
 */
export async function deleteInventoryItem(actor: PosActor, input: unknown) {
  admin(actor); const { id, expectedVersion } = deleteByIdSchema.parse(input);
  return db.transaction(async tx => {
    const [item] = await tx.select({ name: inventoryItems.name, version: inventoryItems.version }).from(inventoryItems).where(eq(inventoryItems.id, id)).for('update');
    if (!item) return id;
    if (expectedVersion && item.version !== expectedVersion) throw new InventoryConflict('This item changed since you opened it. Check it now, then delete again if you still want to.');
    // A table lock, not row locks: a recipe created or imported meanwhile must not start using the item mid-check.
    await tx.execute(sql`LOCK TABLE ${inventoryRecipes} IN SHARE MODE`);
    const recipes = await tx.select().from(inventoryRecipes);
    const users = recipes.filter(recipe => [recipe.published, recipe.draft].some(body => body?.ingredients.some(line => itemKey(line.item) === itemKey(item.name))))
      .map(recipe => workingBody(recipe).name || recipe.slug).sort((a, b) => a.localeCompare(b));
    if (users.length) throw new InventoryError(`Used by ${users.map(name => `“${name}”`).join(', ')}. Remove it from ${users.length === 1 ? 'that recipe' : 'those recipes'} first.`);
    await tx.delete(inventoryItems).where(eq(inventoryItems.id, id));
    return id;
  });
}

/**
 * Merge items by name and their purchase options by supplier and bag size: a match updates it, anything new is added,
 * and nothing is ever deleted. Only fields the file provides are written, so a count sheet with just Item, Supplier,
 * Bag size and Sealed bags changes the counts and nothing else. A changed counted total is a new count.
 */
async function mergeItems(tx: Tx, actor: PosActor, rows: ImportItem[]) {
  // Names match regardless of case, as they are unique regardless of case: "whole milk" in a sheet is "Whole milk".
  const existing = rows.length ? await tx.select().from(inventoryItems).for('update') : [];
  const byName = new Map(existing.map(item => [item.name.toLowerCase(), item]));
  let added = 0, updated = 0, unchanged = 0;
  const optionState = (list: InventoryItemPackage[]) => JSON.stringify(list.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags, preferred })).sort((a, b) => a.id.localeCompare(b.id)));
  for (const row of rows) {
    const current = byName.get(row.name.toLowerCase()); const has = row.provided;
    // Units are never converted, so a file that counts an item in another unit would silently rescale every recipe.
    if (current && has.unit && row.unit !== current.unit) throw new InventoryError(`“${current.name}” is counted in ${current.unit} here but the file says ${row.unit}. Nothing was imported. Fix the file, or change the unit in the item’s Edit dialog if it is really wrong.`);
    if (!current) {
      const [created] = await tx.insert(inventoryItems).values({ ...itemValues(row), updatedBy: actor.id }).returning();
      if (row.packages.length) await tx.insert(inventoryItemPackages).values(row.packages.map(option => ({ ...optionValues(option), itemId: created.id })));
      added++; continue;
    }
    const options = await packagesOf(tx, current.id);
    const before = countedQuantity({ openAmount: current.openAmount, packages: options });
    const byKey = new Map(options.map(option => [packageKey(option.supplier, option.bagSize), option]));
    if (has.preferred && row.packages.some(option => option.preferred)) await tx.update(inventoryItemPackages).set({ preferred: false }).where(eq(inventoryItemPackages.itemId, current.id));
    const keepPreferred = !has.preferred && options.some(option => option.preferred);
    for (const option of row.packages) {
      const match = byKey.get(packageKey(option.supplier, option.bagSize));
      const preferred = has.preferred ? option.preferred : option.preferred && !keepPreferred;
      if (match) {
        const changes = { ...(has.costPerBag ? { costPerBag: option.costPerBag } : {}), ...(has.sealedBags ? { sealedBags: option.sealedBags } : {}), ...(has.preferred ? { preferred } : {}) };
        // A row that names an option but leaves its cells blank changes nothing about it.
        if (Object.keys(changes).length) await tx.update(inventoryItemPackages).set(changes).where(eq(inventoryItemPackages.id, match.id));
      } else await tx.insert(inventoryItemPackages).values({ ...optionValues(option), preferred, itemId: current.id });
    }
    const openAmount = has.openAmount ? row.openAmount : current.openAmount;
    const optionsAfter = await packagesOf(tx, current.id);
    const after = countedQuantity({ openAmount, packages: optionsAfter });
    // A changed total is a new count and restarts usage from now, so it must cover the whole item. Otherwise the parts
    // the file leaves out keep their old numbers, which would count as fresh and drop the drinks logged since.
    if (after !== before) {
      const named = new Set(has.sealedBags ? row.packages.map(option => packageKey(option.supplier, option.bagSize)) : []);
      const missing = [
        ...options.filter(option => option.sealedBags > 0 && !named.has(packageKey(option.supplier, option.bagSize)))
          .map(option => `${fmtQty(option.sealedBags)} sealed × ${fmtQty(option.bagSize)} ${current.unit}${option.supplier ? ` (${option.supplier})` : ''}`),
        ...(!has.openAmount && current.openAmount > 0 ? [`the open amount (${fmtQty(current.openAmount)} ${current.unit})`] : []),
      ];
      if (missing.length) throw new InventoryError(`The file counts “${current.name}” but leaves out ${missing.join(' and ')}. A count must cover the whole item. Add the missing rows or cells, or leave its counts blank. Nothing was imported.`);
    }
    const fields = { ...(has.category ? { category: row.category } : {}), ...(has.par ? { par: row.par } : {}), ...(has.notes ? { notes: row.notes } : {}), openAmount };
    // Re-importing the same sheet changes nothing, so it keeps the version (no false conflicts for anyone editing) and
    // is reported as unchanged rather than updated.
    if (optionState(optionsAfter) === optionState(options) && Object.entries(fields).every(([key, value]) => current[key as keyof typeof fields] === value)) { unchanged++; continue; }
    await tx.update(inventoryItems).set({
      ...fields, version: current.version + 1, updatedAt: new Date(), updatedBy: actor.id, ...(after !== before ? { countedAt: countedNow } : {}),
    }).where(eq(inventoryItems.id, current.id));
    updated++;
  }
  return { added, updated, unchanged };
}
export async function importInventoryItems(actor: PosActor, rows: ImportItem[]) {
  admin(actor);
  const items = rows.map(({ provided, ...row }) => ({ ...itemFieldsSchema.parse(row), provided }));
  return unique(db.transaction(tx => mergeItems(tx, actor, items)), itemUniqueMessages, 'Two rows resolve to the same item. Refresh and try again.');
}

// ------------------------------------------------------------- equipment

export async function saveEquipment(actor: PosActor, input: unknown) {
  admin(actor); const { id, expectedVersion, ...fields } = saveEquipmentSchema.parse(input);
  return unique((async () => {
    if (!id) { const [created] = await db.insert(inventoryEquipment).values({ ...fields, updatedBy: actor.id }).returning(); return created; }
    if (!expectedVersion) throw new InventoryError('Refresh the equipment register before editing.');
    const [item] = await db.update(inventoryEquipment).set({ ...fields, version: expectedVersion + 1, updatedAt: new Date(), updatedBy: actor.id })
      .where(and(eq(inventoryEquipment.id, id), eq(inventoryEquipment.version, expectedVersion))).returning();
    if (!item) throw new InventoryConflict('Someone else changed this equipment since you opened it. Your edits are still here: Save again to replace that version, or Cancel to see it.');
    return item;
  })(), {}, 'Other equipment already has that name.');
}
export async function deleteEquipment(actor: PosActor, input: unknown) {
  admin(actor); const { id, expectedVersion } = deleteByIdSchema.parse(input);
  const deleted = await db.delete(inventoryEquipment).where(and(eq(inventoryEquipment.id, id), expectedVersion ? eq(inventoryEquipment.version, expectedVersion) : undefined)).returning({ id: inventoryEquipment.id });
  if (!deleted.length && expectedVersion && (await db.select({ id: inventoryEquipment.id }).from(inventoryEquipment).where(eq(inventoryEquipment.id, id))).length)
    throw new InventoryConflict('This equipment changed since you opened it. Check it now, then delete again if you still want to.');
  return id;
}

// --------------------------------------------------------------- recipes
// Two bodies per recipe: `published` is what POS drinks pour, `draft` collects edits. Only publishing changes usage.

async function freeSlug(tx: Tx, name: string) {
  const base = slugify(name);
  const taken = new Set((await tx.select({ slug: inventoryRecipes.slug }).from(inventoryRecipes).where(sql`${inventoryRecipes.slug} = ${base} OR ${inventoryRecipes.slug} LIKE ${base + '-%'}`)).map(row => row.slug));
  for (let n = 1; ; n++) { const slug = n === 1 ? base : `${base}-${n}`; if (!taken.has(slug)) return slug; }
}
/**
 * Refuse a recipe name another recipe already uses (by name key: case, accents and punctuation ignored). Two recipes
 * with one name make same-named POS drinks ambiguous, and a double-clicked Create would otherwise make copies.
 * Serialised with an advisory lock so two simultaneous creates cannot both pass the check.
 */
async function recipeNameClash(tx: Tx, name: string, exceptId?: string) {
  const key = nameKey(name);
  if (!key) return undefined;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'inventory-recipe-name:' + key}))`);
  return (await tx.select().from(inventoryRecipes)).find(recipe => recipe.id !== exceptId
    && [recipe.published?.name, recipe.draft?.name].some(other => other !== undefined && nameKey(other) === key));
}
async function assertRecipeNameFree(tx: Tx, name: string, exceptId?: string) {
  const clash = await recipeNameClash(tx, name, exceptId);
  if (clash) throw new InventoryError(`A recipe named “${workingBody(clash).name}” is already in the book. Open that one, or choose another name.`);
}
export async function createRecipe(actor: PosActor, input: unknown) {
  admin(actor); const { name } = createRecipeSchema.parse(input);
  return unique(db.transaction(async tx => {
    await assertRecipeNameFree(tx, name);
    const [recipe] = await tx.insert(inventoryRecipes).values({ slug: await freeSlug(tx, name), draft: { name, category: 'Espresso', ingredients: [], steps: [], notes: '' }, updatedBy: actor.id }).returning();
    return recipe;
  }), {}, 'Another recipe was created with that name at the same moment. Try again.');
}
async function transition(actor: PosActor, input: unknown, change: (recipe: InventoryRecipe, tx: Tx) => Partial<typeof inventoryRecipes.$inferInsert> | Promise<Partial<typeof inventoryRecipes.$inferInsert>>) {
  const value = recipeTransitionSchema.parse(input);
  return db.transaction(async tx => {
    const [recipe] = await tx.select().from(inventoryRecipes).where(eq(inventoryRecipes.id, value.id)).for('update');
    if (!recipe) throw new InventoryError('That recipe is no longer in the book.');
    if (recipe.version !== value.expectedVersion) throw new InventoryConflict('Someone else changed this recipe since you opened it. Your edits are still here: try again to replace that version, or Cancel to see it.');
    const [updated] = await tx.update(inventoryRecipes).set({ ...(await change(recipe, tx)), version: recipe.version + 1, updatedAt: new Date(), updatedBy: actor.id }).where(eq(inventoryRecipes.id, recipe.id)).returning();
    return updated;
  });
}
export async function saveRecipeDraft(actor: PosActor, input: unknown) {
  admin(actor); const value = saveDraftSchema.parse(input);
  return transition(actor, { id: value.id, expectedVersion: value.expectedVersion }, async (recipe, tx) => {
    // Only a rename is checked, so a recipe that already shares its name (say, from an import) can still be edited.
    if (nameKey(value.body.name) !== nameKey(workingBody(recipe).name)) await assertRecipeNameFree(tx, value.body.name, recipe.id);
    return { draft: withItemNames(value.body, await itemNames(tx)) };
  });
}
export async function publishRecipe(actor: PosActor, input: unknown) {
  admin(actor);
  return transition(actor, input, async (recipe, tx) => {
    const body = withItemNames(recipeBodySchema.parse(workingBody(recipe)), await itemNames(tx));
    if (!body.name.trim()) throw new InventoryError('Give the recipe a name before publishing.');
    if (!body.ingredients.length) throw new InventoryError('Add at least one ingredient before publishing.');
    const empty = body.ingredients.find(line => !(line.qty > 0));
    if (empty) throw new InventoryError(`${empty.item || 'A line'} has no amount. Enter how much one drink uses, or remove the line.`);
    // Two published recipes with one name make same-named POS drinks ambiguous, so they would stop counting stock.
    await assertRecipeNameFree(tx, body.name, recipe.id);
    return { published: body, draft: null, publishedVersion: recipe.publishedVersion + 1, publishedAt: new Date(), publishedBy: actor.id };
  });
}
export async function discardRecipeDraft(actor: PosActor, input: unknown) {
  admin(actor);
  return transition(actor, input, recipe => {
    if (!recipe.published) throw new InventoryError('This recipe has never been published, so there is nothing to go back to. Delete it instead.');
    return { draft: null };
  });
}
/** Pull a recipe out of the book. Its content becomes a draft again, and linked POS drinks stop counting usage. */
export async function unpublishRecipe(actor: PosActor, input: unknown) {
  admin(actor);
  return transition(actor, input, recipe => {
    // Unpublishing over unpublished edits would leave only the edits, and the published version could not be restored.
    if (recipe.draft && recipe.published) throw new InventoryError('This recipe has unpublished edits. Publish or discard them before removing it from the book.');
    return { draft: workingBody(recipe), published: null };
  });
}
export async function deleteRecipe(actor: PosActor, input: unknown) {
  admin(actor); const { id, expectedVersion } = deleteByIdSchema.parse(input);
  const deleted = await db.delete(inventoryRecipes).where(and(eq(inventoryRecipes.id, id), expectedVersion ? eq(inventoryRecipes.version, expectedVersion) : undefined)).returning({ id: inventoryRecipes.id });
  if (!deleted.length && expectedVersion && (await db.select({ id: inventoryRecipes.id }).from(inventoryRecipes).where(eq(inventoryRecipes.id, id))).length)
    throw new InventoryConflict('This recipe changed since you opened it. Check it now, then delete again if you still want to.');
  return id;
}

// ------------------------------------------------------- POS menu links

/**
 * Choose which recipe a POS drink pours (`auto` follows its name, `none` stops tracking), set its planned servings,
 * or both. Never writes to POS tables.
 */
export async function saveMenuLink(actor: PosActor, input: unknown) {
  admin(actor); const value = menuLinkSchema.parse(input);
  return db.transaction(async tx => {
    const pinned = value.recipe !== undefined && value.recipe !== 'auto' && value.recipe !== 'none' ? value.recipe : null;
    // The recipe is locked before the event: an import can hold every recipe for a while, and waiting for it while
    // holding the event would stall the kiosk, which locks the event to log a drink.
    if (pinned) {
      const [recipe] = await tx.select({ published: inventoryRecipes.published }).from(inventoryRecipes).where(eq(inventoryRecipes.id, pinned)).for('key share');
      if (!recipe) throw new InventoryError('That recipe is no longer in the book.');
      if (!recipe.published) throw new InventoryError('Only published recipes can be linked to a POS drink.');
    }
    // Same event-first lock order as POS writes, so a concurrent POS event deletion cannot interleave.
    const [event] = await tx.select({ id: posEvents.id }).from(posEvents).where(eq(posEvents.id, value.eventId)).for('share');
    if (!event) throw new InventoryError('Event not found.');
    const [drink] = await tx.select({ id: posMenuItems.id }).from(posMenuItems).where(and(eq(posMenuItems.eventId, value.eventId), eq(posMenuItems.id, value.menuItemId)));
    if (!drink) throw new InventoryError('That drink is not on this event’s menu.');
    // Only what was sent changes; a new row takes the defaults (follow the name, nothing planned) for the rest.
    const values = {
      ...(value.recipe !== undefined ? { recipeId: pinned, track: value.recipe !== 'none' } : {}),
      ...(value.plannedServings !== undefined ? { plannedServings: value.plannedServings } : {}),
      updatedAt: new Date(), updatedBy: actor.id,
    };
    const [link] = await tx.insert(inventoryMenuLinks).values({ menuItemId: value.menuItemId, eventId: value.eventId, ...values })
      .onConflictDoUpdate({ target: inventoryMenuLinks.menuItemId, set: values }).returning();
    return link;
  });
}

/**
 * Save the ingredients of a POS drink from the menu editor. They belong to the recipe book, not the event: editing a
 * drink's recipe publishes a new version that every drink using it follows, and a drink with no recipe gets one named
 * after it (publishing an unpublished recipe of that name if the book has one), which the next event's drink of the
 * same name picks up too. Never writes to POS tables.
 */
export async function saveDrinkIngredients(actor: PosActor, input: unknown) {
  admin(actor); const value = drinkIngredientsSchema.parse(input);
  return unique(db.transaction(async tx => {
    // Only the recipe book is written, so the event is read without a lock: an import can hold the recipes for a while,
    // and holding the event meanwhile would stall the kiosk, which locks the event to log a drink.
    const [recipe] = value.recipeId ? await tx.select().from(inventoryRecipes).where(eq(inventoryRecipes.id, value.recipeId)).for('update') : [];
    const [drink] = await tx.select({ id: posMenuItems.id, name: posMenuItems.name, archivedAt: posMenuItems.archivedAt }).from(posMenuItems).where(and(eq(posMenuItems.eventId, value.eventId), eq(posMenuItems.id, value.menuItemId)));
    if (!drink || drink.archivedAt) throw new InventoryError('That drink is not on this event’s menu.');
    const published = { publishedAt: new Date(), publishedBy: actor.id, updatedAt: new Date(), updatedBy: actor.id };
    const ingredients = withItemNames({ ingredients: value.ingredients }, await itemNames(tx)).ingredients;
    if (value.recipeId) {
      if (!recipe) throw new InventoryError('That recipe is no longer in the book. Refresh and try again.');
      if (recipe.version !== value.expectedVersion) throw new InventoryConflict('Someone else changed this recipe since you started. Your edits are still here: Save again to replace that version, or Cancel to see it.');
      if (!recipe.published) {
        // A never-published recipe of the drink's own name is published with these ingredients, keeping its method and notes.
        const { source } = resolveDrinkRecipes([drink], await linkRows(tx, [drink.id]), recipeRefs(await tx.select().from(inventoryRecipes)));
        if (source.get(drink.id) !== 'unmatched' || nameKey(workingBody(recipe).name) !== nameKey(drink.name)) throw new InventoryError('That recipe is not in the book. Publish it from the recipe book first.');
        const [updated] = await tx.update(inventoryRecipes).set({ ...published, published: recipeBodySchema.parse({ ...workingBody(recipe), ingredients }), draft: null, publishedVersion: recipe.publishedVersion + 1, version: recipe.version + 1 })
          .where(eq(inventoryRecipes.id, recipe.id)).returning();
        return updated;
      }
      if (recipe.draft) throw new InventoryError('This recipe has unpublished edits in the recipe book. Publish or discard them there first.');
      const [updated] = await tx.update(inventoryRecipes).set({ ...published, published: recipeBodySchema.parse({ ...recipe.published, ingredients }), publishedVersion: recipe.publishedVersion + 1, version: recipe.version + 1 })
        .where(eq(inventoryRecipes.id, recipe.id)).returning();
      return updated;
    }
    const key = nameKey(drink.name);
    if (!key) throw new InventoryError('Give the drink a name with letters or numbers first.');
    // One recipe per name: serialise creators of this name, then make sure no recipe has claimed the drink meanwhile.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'inventory-recipe-name:' + key}))`);
    const book = await tx.select().from(inventoryRecipes);
    const { source } = resolveDrinkRecipes([drink], await linkRows(tx, [drink.id]), recipeRefs(book));
    if (source.get(drink.id) !== 'unmatched') throw new InventoryError('This drink already has a recipe. Refresh to see it.');
    // A recipe of this name created since the panel loaded is unpublished; publishing a second one beside it would make
    // the drink ambiguous the moment that one is published too.
    const pending = book.find(other => [other.published?.name, other.draft?.name].some(name => name !== undefined && nameKey(name) === key));
    if (pending) throw new InventoryError(`“${workingBody(pending).name}” is an unpublished recipe in the book. Refresh to review and publish it for this drink.`);
    const body = recipeBodySchema.parse({ name: drink.name, category: 'Other', ingredients, steps: [], notes: '' });
    const [created] = await tx.insert(inventoryRecipes).values({ ...published, slug: await freeSlug(tx, drink.name), published: body, publishedVersion: 1 }).returning();
    return created;
  }), {}, 'Another recipe was saved at the same moment. Refresh and try again.');
}

// ---------------------------------------------------------------- bundle

export async function importBundle(actor: PosActor, parsed: unknown) {
  admin(actor);
  const read = readBundle(parsed);
  if (!read.ok) throw new InventoryError(read.error);
  if (!read.inventory.length && !read.equipment.length && !read.recipes.length) throw new InventoryError(`Nothing importable in that file.${read.skipped.length ? ` ${read.skipped.length} row(s) were not usable.` : ''}`);
  const result = await unique(db.transaction(async tx => {
    const items = await mergeItems(tx, actor, read.inventory);

    let equipmentAdded = 0, equipmentUpdated = 0, equipmentUnchanged = 0;
    const currentEquipment = new Map((await tx.select().from(inventoryEquipment).for('update')).map(row => [row.name, row]));
    for (const { provided, ...row } of read.equipment) {
      const current = currentEquipment.get(row.name);
      // Only keys present in the file are written, so a short row does not blank out location or custodian.
      const changes = Object.fromEntries(Object.entries(row).filter(([key]) => provided.has(key as keyof typeof row)));
      if (current && Object.entries(changes).every(([key, value]) => JSON.stringify(current[key as keyof typeof current]) === JSON.stringify(value))) equipmentUnchanged++;
      else if (current) { await tx.update(inventoryEquipment).set({ ...changes, version: current.version + 1, updatedAt: new Date(), updatedBy: actor.id }).where(eq(inventoryEquipment.id, current.id)); equipmentUpdated++; }
      else { await tx.insert(inventoryEquipment).values({ ...row, updatedBy: actor.id }); equipmentAdded++; }
    }

    let recipesAdded = 0, recipesUpdated = 0, recipesUnchanged = 0;
    const sameBody = (stored: RecipeBody | null | undefined, given: RecipeBody) => !!stored && JSON.stringify(recipeBodySchema.parse(stored)) === JSON.stringify(recipeBodySchema.parse(given));
    const allRecipes = await tx.select().from(inventoryRecipes).for('update');
    const currentRecipes = new Map(allRecipes.map(row => [row.slug, row]));
    const recipesByName = new Map<string, InventoryRecipe | null>();
    for (const recipe of allRecipes) { const key = nameKey(workingBody(recipe).name); if (key) recipesByName.set(key, recipesByName.has(key) ? null : recipe); }
    const names = await itemNames(tx);
    for (const raw of read.recipes) {
      // Lines are stored under the items' own names, so a file's "whole milk" pours from "Whole milk".
      const row = { ...raw, body: withItemNames(raw.body, names), draft: raw.draft && withItemNames(raw.draft, names) };
      const empty = row.status === 'published' ? row.body.ingredients.find(line => !(line.qty > 0)) : undefined;
      if (empty) throw new InventoryError(`“${row.body.name}” is published in the file, but ${empty.item} has no amount. Enter how much one drink uses, or mark the recipe as a draft. Nothing was imported.`);
      // An exported row names its slug. A hand-written row without one matches the one recipe of the same name, never
      // a slug guessed from the name: names without Latin letters would otherwise all guess the same slug.
      const current = row.slugGiven ? currentRecipes.get(row.slug) : recipesByName.get(nameKey(row.body.name)) ?? undefined;
      // A published row lands in the published slot and a draft row in the draft slot, so the split survives a round
      // trip. Unpublished edits already here are kept, and re-importing the same published body is not a new version.
      // jsonb reorders keys, so both sides go through the schema for a stable key order before comparing.
      const unchanged = !!current?.published && JSON.stringify(recipeBodySchema.parse(current.published)) === JSON.stringify(recipeBodySchema.parse(row.body));
      // A published row that carries its unpublished edits restores them into the draft slot.
      const slots = row.status === 'draft' ? { draft: row.body }
        : { ...(unchanged ? {} : { published: row.body, publishedVersion: (current?.publishedVersion ?? 0) + 1, publishedAt: new Date(), publishedBy: actor.id }), ...(row.draft ? { draft: row.draft } : {}) };
      const nothingNew = row.status === 'draft' ? sameBody(current?.draft, row.body) : unchanged && (!row.draft || sameBody(current?.draft, row.draft));
      if (current && nothingNew) { recipesUnchanged++; continue; }
      // Recipe names are unique: a second recipe of one name makes same-named POS drinks ambiguous, so they would stop
      // counting stock. Only names this row gives the recipe are checked; the check sees rows added earlier in this file.
      const had = new Set([current?.published?.name, current?.draft?.name].flatMap(name => name === undefined ? [] : [nameKey(name)]));
      for (const name of [('published' in slots ? slots.published : current?.published)?.name, ('draft' in slots ? slots.draft : current?.draft)?.name]) {
        if (name === undefined || had.has(nameKey(name))) continue;
        const clash = await recipeNameClash(tx, name, current?.id);
        if (clash) throw new InventoryError(`The file’s recipe “${name}” has the same name as “${workingBody(clash).name}”, already in the book. Two recipes of one name stop that drink counting stock. Rename one of them, or give the row that recipe’s slug. Nothing was imported.`);
      }
      if (current) { await tx.update(inventoryRecipes).set({ ...slots, version: current.version + 1, updatedAt: new Date(), updatedBy: actor.id }).where(eq(inventoryRecipes.id, current.id)); recipesUpdated++; }
      else {
        const [created] = await tx.insert(inventoryRecipes).values({ slug: row.slugGiven ? row.slug : await freeSlug(tx, row.body.name), ...slots, updatedBy: actor.id }).returning();
        currentRecipes.set(created.slug, created); recipesAdded++;
      }
    }
    return { itemsAdded: items.added, itemsUpdated: items.updated, itemsUnchanged: items.unchanged, equipmentAdded, equipmentUpdated, equipmentUnchanged, recipesAdded, recipesUpdated, recipesUnchanged };
  }), itemUniqueMessages, 'A record changed name during the import. Try again.');
  return { ...result, skipped: read.skipped, guidelinesIgnored: read.guidelines };
}
