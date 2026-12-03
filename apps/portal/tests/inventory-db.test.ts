import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { buildBundle, csvToInventory, inventoryToCsv } from '../lib/inventory';
import { defaultMenuOptions } from '../lib/validations/pos';
import type { RecipeBody } from '../lib/validations/inventory';

// Same safety rules as the POS suite: a disposable loopback database with an exact name, reset by this file.
const testUrl = process.env.POS_TEST_DATABASE_URL;
if (!testUrl) throw new Error('Set POS_TEST_DATABASE_URL to the disposable loopback lattelab_pos_integration database.');
const target = new URL(testUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || target.pathname !== '/lattelab_pos_integration') throw new Error('Integration tests refuse any database except loopback lattelab_pos_integration.');
process.env.DATABASE_URL = testUrl; process.env.DATABASE_SSL = 'disable';
const client = postgres(testUrl, { ssl: false, max: 5 });
let inventory: typeof import('../lib/db/inventory-queries');
let pos: typeof import('../lib/db/pos-queries');
let database: typeof import('../lib/db/index');
const admin = { id: 'pos-test-admin', email: 'pos-admin@example.invalid', isAdmin: true };
// POS and inventory are both admin-only; a signed-in member is refused by both.
const member = { id: 'pos-test-member', email: 'pos-member@example.invalid', isAdmin: false };

before(async () => {
  await client.unsafe('DROP TABLE IF EXISTS inventory_menu_links; DROP TABLE IF EXISTS inventory_item_packages; DROP TABLE IF EXISTS inventory_items; DROP TABLE IF EXISTS inventory_recipes; DROP TABLE IF EXISTS inventory_equipment; DROP TABLE IF EXISTS pos_drink_logs; DROP TABLE IF EXISTS pos_event_menu_items; DROP TABLE IF EXISTS pos_events; DROP TABLE IF EXISTS registration_audit_log; DROP TABLE IF EXISTS event_edit_log; DROP TABLE IF EXISTS users;');
  await client.unsafe(`CREATE TABLE users (id text PRIMARY KEY, email text UNIQUE); INSERT INTO users VALUES ('pos-test-admin','pos-admin@example.invalid'),('pos-test-member','pos-member@example.invalid'); CREATE TABLE registration_audit_log (id uuid PRIMARY KEY); CREATE TABLE event_edit_log (id uuid PRIMARY KEY);`);
  const migrations = (await readdir(new URL('../lib/db/migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
  for (const migration of migrations) await client.unsafe(await readFile(new URL(`../lib/db/migrations/${migration}`, import.meta.url), 'utf8'));
  inventory = await import('../lib/db/inventory-queries'); pos = await import('../lib/db/pos-queries'); database = await import('../lib/db/index');
});
after(async () => { await database?.db.$client.end(); await client.end(); });

const suffix = () => randomUUID().slice(0, 8);
const ingredient = (name: string, unit: 'g' | 'ml' | 'each', bagSize: number, sealedBags: number, costPerBag: number, extra: Partial<{ par: number; openAmount: number; supplier: string }> = {}) =>
  ({ name, category: 'Other' as const, unit, openAmount: extra.openAmount ?? 0, par: extra.par ?? 0, notes: '', packages: [{ supplier: extra.supplier ?? 'Supplier', bagSize, costPerBag, sealedBags, preferred: true }] });
async function setup(drinkName = 'Pumpkin Spice Latte') {
  const s = suffix();
  const beans = await inventory.saveInventoryItem(admin, ingredient(`Beans ${s}`, 'g', 1000, 2, 20, { par: 500 }));
  const oat = await inventory.saveInventoryItem(admin, ingredient(`Oat ${s}`, 'ml', 946, 4, 3.97));
  const whole = await inventory.saveInventoryItem(admin, ingredient(`Whole ${s}`, 'ml', 3785, 1, 4.5));
  const body: RecipeBody = { name: `PSL ${s}`, category: 'Espresso', steps: ['Pull', 'Pour'], notes: '', ingredients: [
    { item: beans.name, qty: 18, unit: 'g', note: '', when: 'always', scale: 'fixed' },
    { item: oat.name, qty: 200, unit: 'ml', note: '', when: 'oat', scale: 'fixed' },
    { item: whole.name, qty: 200, unit: 'ml', note: '', when: 'whole', scale: 'fixed' },
  ] };
  let recipe = await inventory.createRecipe(admin, { name: body.name });
  recipe = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: recipe.version, body });
  recipe = await inventory.publishRecipe(admin, { id: recipe.id, expectedVersion: recipe.version });
  const event = await pos.createPosEvent(admin, { name: `Event ${s}`, startsAt: '2026-10-01T10:00', endsAt: '2026-10-01T15:00' });
  const drink = await pos.savePosMenuItem(admin, { eventId: event.id, name: drinkName === 'recipe' ? body.name : drinkName, options: defaultMenuOptions, available: true });
  return { s, beans, oat, whole, recipe, event, drink, body };
}
const log = (eventId: string, drink: { id: string; version: number }, milk: 'Whole' | 'Oat', quantity = 1) =>
  pos.logPosDrinks(admin, { eventId, submissionId: randomUUID(), outsideWindowConfirmed: true, lines: [{ menuItemId: drink.id, menuVersion: drink.version, configuration: { temperature: 'Hot', milk, syrup: 100 }, quantity }] });
const stockOf = async (name: string) => (await inventory.getInventoryStock(admin)).items.find(item => item.name === name)!;
const countAs = async (name: string, sealed: number, openAmount: number) => {
  const item = await stockOf(name);
  return inventory.countInventoryItem(admin, { id: item.id, expectedVersion: item.version, openAmount, packages: item.packages.map(option => ({ id: option.id, sealedBags: sealed })) });
};

test('inventory is admin-only and links accept only published recipes on that event’s menu', async () => {
  const { recipe, event, drink } = await setup(); const other = await setup();
  await assert.rejects(inventory.getInventoryStock(member), /Administrator/);
  await assert.rejects(inventory.getDrinkWarnings(member, event.id), /Administrator/);
  await assert.rejects(inventory.saveMenuLink(member, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 1 }), /Administrator/);
  await assert.rejects(inventory.saveMenuLink(admin, { eventId: other.event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 1 }), /not on this event/);
  const draft = await inventory.createRecipe(admin, { name: 'Unpublished idea' });
  await assert.rejects(inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: draft.id, plannedServings: 1 }), /Only published/);
  const link = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 40 });
  const off = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: 'none', plannedServings: 50 });
  assert.equal(link.menuItemId, off.menuItemId); assert.deepEqual([off.recipeId, off.track, off.plannedServings], [null, false, 50]);
  const auto = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: 'auto', plannedServings: 50 });
  assert.deepEqual([auto.recipeId, auto.track], [null, true]);
});

test('a POS drink named like a published recipe deducts stock with no setup; “don’t track” and pins override it', async () => {
  const { beans, oat, recipe, event, drink, body } = await setup('recipe');
  await log(event.id, drink, 'Oat', 2);
  assert.deepEqual([(await stockOf(beans.name)).usedSinceCount, (await stockOf(oat.name)).usedSinceCount], [36, 400], 'no link row was ever written');
  const view = await inventory.getEventInventory(admin, event.id);
  assert.deepEqual([view?.menu[0].source, view?.menu[0].recipeInUse], ['auto', recipe.id]);
  assert.deepEqual([(await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id].source, (await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id].recipe?.id], ['auto', recipe.id], 'the POS menu editor shows the matched recipe');

  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: 'none', plannedServings: 0 });
  assert.equal((await stockOf(beans.name)).usedSinceCount, 0);
  // Renaming the POS drink away from the recipe breaks the name match, and a pin restores it.
  const [current] = await pos.getPosMenu(admin, event.id);
  const renamed = await pos.savePosMenuItem(admin, { eventId: event.id, id: current.id, expectedVersion: current.version, name: `${body.name} (special)`, options: defaultMenuOptions, available: true });
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: 'auto', plannedServings: 0 });
  assert.equal((await stockOf(beans.name)).usedSinceCount, 0);
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: renamed.id, recipe: recipe.id, plannedServings: 0 });
  assert.equal((await stockOf(beans.name)).usedSinceCount, 36);
});

test('POS logs, voids and corrections flow into stock; a recount resets the baseline', async () => {
  const { beans, oat, whole, recipe, event, drink } = await setup();
  await log(event.id, drink, 'Oat');
  assert.equal((await stockOf(beans.name)).usedSinceCount, 0, 'a drink with no matching or pinned recipe uses nothing');
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 0 });
  // Linking after service still attributes the drinks recorded since the last count.
  assert.equal((await stockOf(beans.name)).usedSinceCount, 18);
  const [second] = await log(event.id, drink, 'Whole', 2);
  assert.deepEqual([(await stockOf(beans.name)).onHand, (await stockOf(oat.name)).usedSinceCount, (await stockOf(whole.name)).usedSinceCount], [2000 - 54, 200, 400]);

  await pos.correctPosDrinkLog(admin, { logId: second.id, mutationId: randomUUID(), configuration: { temperature: 'Hot', milk: 'Oat', syrup: 100 }, quantity: 1, kerb: null, reason: 'Wrong milk' });
  assert.deepEqual([(await stockOf(beans.name)).usedSinceCount, (await stockOf(oat.name)).usedSinceCount, (await stockOf(whole.name)).usedSinceCount], [36, 400, 0]);
  const [current] = (await pos.getPosLogs(admin, event.id)).filter(entry => entry.replacesLogId === second.id);
  await pos.voidPosDrinkLog(admin, { logId: current.id, reason: 'Accidental entry removed' });
  assert.equal((await stockOf(beans.name)).usedSinceCount, 18);

  const counted = await stockOf(beans.name);
  await assert.rejects(inventory.countInventoryItem(admin, { id: beans.id, expectedVersion: counted.version + 1, openAmount: 400, packages: [] }), /changed/);
  await assert.rejects(inventory.countInventoryItem(admin, { id: beans.id, expectedVersion: counted.version, openAmount: 400, packages: [{ id: (await stockOf(oat.name)).packages[0].id, sealedBags: 1 }] }), /purchase option changed/);
  await countAs(beans.name, 1, 400);
  assert.deepEqual([(await stockOf(beans.name)).counted, (await stockOf(beans.name)).usedSinceCount], [1400, 0]);
  assert.equal((await stockOf(oat.name)).usedSinceCount, 200, 'other items keep their own count time');
  await log(event.id, drink, 'Oat');
  assert.equal((await stockOf(beans.name)).onHand, 1400 - 18);

  // Pulling the recipe from the book stops it counting, exactly like a draft on a prototype event menu.
  const published = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  await inventory.unpublishRecipe(admin, { id: recipe.id, expectedVersion: published.version });
  assert.equal((await stockOf(beans.name)).usedSinceCount, 0);
  const pinned = (await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id];
  assert.deepEqual([pinned.source, pinned.recipe, pinned.pinnedRecipeId], ['pinned', null, recipe.id], 'a pinned but unpublished recipe is shown as chosen, with nothing in use');
  const view = await inventory.getEventInventory(admin, event.id);
  assert(view); assert.equal(view.menu[0].logged, 2);
});

test('drinks that stock can make 20 or fewer more of are flagged with their limiting ingredients', async () => {
  const { beans, oat, whole, event, drink, recipe } = await setup('recipe');
  // 21 oat drinks' worth (4,200 ml) and plenty of beans and whole milk.
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 0 });
  await countAs(oat.name, 0, 4200); await countAs(beans.name, 10, 0); await countAs(whole.name, 5, 0);
  assert.deepEqual(await inventory.getDrinkWarnings(admin, event.id), []);
  await log(event.id, drink, 'Oat');
  const [warning] = await inventory.getDrinkWarnings(admin, event.id);
  assert.deepEqual([warning.name, warning.drinksLeft, warning.groups.map(g => [g.label, g.drinksLeft, g.limits.map(l => l.item)])], [drink.name, 20, [['oat milk', 20, [oat.name]]]], 'it warns at 20 for the drink type that is limited, before running out');
  const view = await inventory.getEventInventory(admin, event.id);
  assert.equal(view?.warnings.length, 1);
  assert.deepEqual(view?.menu[0].capacity?.groups.map(g => [g.label, g.drinksLeft]), [['oat milk', 20], ['whole milk', 94]], 'the event page shows what stock can make of each type');
  // Events that have ended are not warned about on the stock page; this test event's window is in the past.
  assert.equal((await inventory.getInventoryStock(admin)).warnings.some(w => w.eventId === event.id), false);
  const [current] = await pos.getPosMenu(admin, event.id);
  await pos.savePosMenuItem(admin, { eventId: event.id, id: current.id, expectedVersion: current.version, name: current.name, options: current.options, available: false });
  assert.deepEqual(await inventory.getDrinkWarnings(admin, event.id), [], 'unavailable drinks are not warned about');
});

test('event plans read the live POS menu, keep removed drinks that sold, and never block POS event deletion', async () => {
  const { recipe, event, drink, beans } = await setup();
  const spare = await pos.savePosMenuItem(admin, { eventId: event.id, name: 'Apple Cider', options: defaultMenuOptions, available: true });
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 100 });
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: spare.id, recipe: recipe.id, plannedServings: 5 });
  await log(event.id, drink, 'Oat', 3);
  const [latest] = await pos.getPosMenu(admin, event.id);
  await pos.removePosMenuItem(admin, { eventId: event.id, id: latest.id, expectedVersion: latest.version });
  await pos.removePosMenuItem(admin, { eventId: event.id, id: spare.id, expectedVersion: spare.version });
  const view = await inventory.getEventInventory(admin, event.id);
  assert(view);
  assert.deepEqual(view.menu.map(d => [d.name, d.plannedServings, d.logged, !!d.archivedAt]), [['Pumpkin Spice Latte', 100, 3, true]], 'a removed drink with no orders drops out');
  assert.deepEqual((await inventory.getMenuRecipes(admin, event.id)).drinks, {}, 'the menu editor lists only drinks still on the menu');
  assert.equal((await stockOf(beans.name)).usedSinceCount, 54);

  await pos.deletePosEvent(admin, { eventId: event.id, nameConfirmation: event.name });
  assert.equal(await inventory.getEventInventory(admin, event.id), null);
  const [{ count }] = await client`select count(*)::int as count from inventory_menu_links where event_id = ${event.id}`;
  assert.equal(count, 0);
  assert.equal((await stockOf(beans.name)).usedSinceCount, 0, 'deleting an event removes its orders from usage, as it does from analytics');
});

test('purchase options group one ingredient: edits keep ids, move the preferred flag, swap keys, and never move the count time', async () => {
  const s = suffix();
  const milk = await inventory.saveInventoryItem(admin, { name: `Milk ${s}`, category: 'Milk', unit: 'ml', openAmount: 500, par: 0, notes: '', packages: [
    { supplier: 'Costco', bagSize: 3785, costPerBag: 4.5, sealedBags: 2, preferred: true }, { supplier: 'Star Market', bagSize: 1893, costPerBag: 3.2, sealedBags: 1, preferred: false },
  ] });
  const first = await stockOf(milk.name);
  assert.deepEqual([first.counted, first.packages.length], [3785 * 2 + 1893 + 500, 2]);
  const [costco, star] = ['Costco', 'Star Market'].map(supplier => first.packages.find(o => o.supplier === supplier)!);
  assert.deepEqual(first.packages.map(o => o.supplier), ['Costco', 'Star Market'], 'options are listed by supplier, then size');
  // Edits are adjustments: a price change, moving "preferred", and adding an option with stock all keep the count time.
  const repriced = await inventory.saveInventoryItem(admin, { id: milk.id, expectedVersion: first.version, name: milk.name, category: 'Milk', unit: 'ml', openAmount: 500, par: 0, notes: '', packages: [
    { id: costco.id, supplier: 'Costco', bagSize: 3785, costPerBag: 4.99, sealedBags: 2, preferred: false }, { id: star.id, supplier: 'Star Market', bagSize: 1893, costPerBag: 3.2, sealedBags: 1, preferred: true },
  ] });
  const second = await stockOf(milk.name);
  assert.equal(second.countedAt.getTime(), first.countedAt.getTime());
  assert.deepEqual(second.packages.map(o => [o.id, o.costPerBag, o.preferred]), [[costco.id, 4.99, false], [star.id, 3.2, true]]);
  await inventory.saveInventoryItem(admin, { id: milk.id, expectedVersion: repriced.version, name: milk.name, category: 'Milk', unit: 'ml', openAmount: 500, par: 0, notes: '', packages: [
    { id: star.id, supplier: 'Star Market', bagSize: 1893, costPerBag: 3.2, sealedBags: 1, preferred: true }, { supplier: 'Trader Joe’s', bagSize: 946, costPerBag: 2.5, sealedBags: 3, preferred: false },
  ] });
  const third = await stockOf(milk.name);
  assert.deepEqual(third.packages.map(o => o.supplier), ['Star Market', 'Trader Joe’s'], 'a removed option is deleted, a new one added');
  assert.equal(third.counted, 1893 + 946 * 3 + 500);
  assert.equal(third.countedAt.getTime(), first.countedAt.getTime(), 'an edit never moves the count time');
  // Swapping two options' supplier and size in one save must not trip the supplier/size index mid-update.
  const [starOption, tjOption] = ['Star Market', 'Trader Joe’s'].map(supplier => third.packages.find(o => o.supplier === supplier)!);
  await inventory.saveInventoryItem(admin, { id: milk.id, expectedVersion: third.version, name: milk.name, category: 'Milk', unit: 'ml', openAmount: 500, par: 0, notes: '', packages: [
    { id: starOption.id, supplier: 'Trader Joe’s', bagSize: 946, costPerBag: 2.5, sealedBags: 3, preferred: false }, { id: tjOption.id, supplier: 'Star Market', bagSize: 1893, costPerBag: 3.2, sealedBags: 1, preferred: true },
  ] });
  const swapped = await stockOf(milk.name);
  assert.deepEqual(swapped.packages.map(o => [o.id, o.supplier]).sort(), [[starOption.id, 'Trader Joe’s'], [tjOption.id, 'Star Market']].sort());
  assert.equal(swapped.counted, third.counted);
  await assert.rejects(inventory.saveInventoryItem(admin, { id: milk.id, expectedVersion: swapped.version, name: milk.name, category: 'Milk', unit: 'ml', openAmount: 0, par: 0, notes: '', packages: [{ id: costco.id, supplier: 'Costco', bagSize: 3785, costPerBag: 4.5, sealedBags: 1, preferred: false }] }), /purchase option changed/);
});

test('renaming an item rewrites recipe references, names stay unique, and items a recipe uses cannot be deleted', async () => {
  const { beans, recipe, event, drink } = await setup();
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 0 });
  await log(event.id, drink, 'Oat');
  const current = await stockOf(beans.name);
  const fields = (name: string) => ({ name, category: 'Coffee' as const, unit: 'g' as const, openAmount: 0, par: 500, notes: '', packages: current.packages.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags, preferred })) });
  const renamed = await inventory.saveInventoryItem(admin, { id: beans.id, expectedVersion: current.version, ...fields(`${beans.name} (house)`) });
  const [after] = (await inventory.listRecipes(admin)).filter(r => r.id === recipe.id);
  assert.equal(after.published?.ingredients[0].item, renamed.name);
  assert.equal(after.version, recipe.version + 1, 'open recipe editors see the change as a newer version');
  assert.equal((await stockOf(renamed.name)).usedSinceCount, 18, 'usage survives the rename and the count is unchanged');
  await assert.rejects(inventory.saveInventoryItem(admin, { name: renamed.name, category: 'Coffee', unit: 'g', openAmount: 0, par: 0, notes: '', packages: [] }), /already has that name/);
  await assert.rejects(inventory.saveInventoryItem(admin, { id: beans.id, expectedVersion: current.version, ...fields('Stale') }), /changed/);
  await assert.rejects(inventory.deleteInventoryItem(admin, { id: beans.id }), new RegExp(`Used by “PSL`), 'a recipe still uses it');
  assert(await stockOf(renamed.name), 'the refused delete changed nothing');
  // A draft line counts too, so removing it only from the published version is not enough.
  const latest = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  const without = { ...latest.published!, ingredients: latest.published!.ingredients.filter(line => line.item !== renamed.name) };
  const drafted = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: latest.version, body: without });
  await assert.rejects(inventory.deleteInventoryItem(admin, { id: beans.id }), /Used by/);
  await inventory.publishRecipe(admin, { id: recipe.id, expectedVersion: drafted.version });
  await inventory.deleteInventoryItem(admin, { id: beans.id });
  const [{ count }] = await client`select count(*)::int as count from inventory_item_packages where item_id = ${beans.id}`;
  assert.equal(count, 0, 'purchase options go with their item');
  await inventory.deleteInventoryItem(admin, { id: beans.id });
});

test('bundle import merges by name, supplier/size and slug, keeps the draft/published split and never deletes', async () => {
  const s = suffix();
  const keep = await inventory.saveInventoryItem(admin, { name: `Keep me ${s}`, category: 'Other', unit: 'each', openAmount: 3, par: 0, notes: '', packages: [] });
  const body: RecipeBody = { name: `Mocha ${s}`, category: 'Espresso', steps: [], notes: '', ingredients: [{ item: `Cocoa ${s}`, qty: 15, unit: 'g', note: '', when: 'always', scale: 'fixed' }] };
  // A prototype-shaped row: one bag size and a per-unit cost.
  const file = {
    format: 'lattelab-data', version: 1,
    inventory: [{ name: `Cocoa ${s}`, category: 'Powder', unit: 'g', bagSize: 500, sealedBags: 1, openBag: 20, par: 0, costPerUnit: 0.03, supplier: 'Costco', notes: '' }],
    equipment: [{ name: `Cart ${s}`, category: 'Furniture', quantity: 1, status: 'ok', location: 'Basement', custodian: '', serial: '', notes: '', lastCheckedAt: '2026-09-14' }],
    recipes: buildBundle([], [], [{ slug: `mocha-${s}`, published: body, draft: null }, { slug: `idea-${s}`, published: null, draft: { ...body, name: `Idea ${s}` } }]).recipes,
  };
  const first = await inventory.importBundle(admin, structuredClone(file));
  assert.deepEqual([first.itemsAdded, first.equipmentAdded, first.recipesAdded, first.recipesUpdated], [1, 1, 2, 0]);
  assert.deepEqual((await stockOf(`Cocoa ${s}`)).packages.map(o => [o.supplier, o.bagSize, o.costPerBag]), [['Costco', 500, 15]], 'cost per unit becomes cost per bag');

  // Re-import: the same option updates, a new supplier is added to the same ingredient, the mocha stays published.
  const edited = { ...file, inventory: [{ ...file.inventory[0], packages: [{ supplier: 'costco', bagSize: 500, costPerBag: 16, sealedBags: 4 }, { supplier: 'Star', bagSize: 250, costPerBag: 9, sealedBags: 2 }] }], recipes: [{ ...file.recipes[0], status: 'draft', name: `Mocha ${s} v2` }] };
  const second = await inventory.importBundle(admin, edited);
  assert.deepEqual([second.itemsAdded, second.itemsUpdated, second.recipesAdded, second.recipesUpdated, second.equipmentUpdated, second.equipmentUnchanged], [0, 1, 0, 1, 0, 1], 'the cart row is identical, so it is unchanged');
  const cocoa = await stockOf(`Cocoa ${s}`);
  assert.deepEqual(cocoa.packages.map(o => [o.supplier, o.bagSize, o.costPerBag, o.sealedBags]), [['Costco', 500, 16, 4], ['Star', 250, 9, 2]]);
  assert.equal(cocoa.counted, 500 * 4 + 250 * 2 + 20);
  const mocha = (await inventory.listRecipes(admin)).find(r => r.slug === `mocha-${s}`)!;
  assert.equal(mocha.published?.name, `Mocha ${s}`); assert.equal(mocha.draft?.name, `Mocha ${s} v2`);
  assert(await stockOf(keep.name), 'records absent from the file are left alone');
  await inventory.importBundle(admin, { ...file, inventory: [{ ...file.inventory[0], packages: [] }] });
  assert.equal((await stockOf(`Cocoa ${s}`)).packages.length, 2, 'an import never deletes purchase options');
  await assert.rejects(inventory.importBundle(admin, { format: 'lattelab-data', version: 1, inventory: [{ name: 'x', unit: 'pump' }] }), /Nothing importable/);
  await assert.rejects(inventory.importBundle(member, file), /Administrator/);
});

test('an edit records a delivery without losing usage; Save count is what resets the baseline', async () => {
  const { beans, recipe, event, drink } = await setup();
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: recipe.id, plannedServings: 0 });
  await log(event.id, drink, 'Oat', 3);
  const before = await stockOf(beans.name);
  assert.deepEqual([before.counted, before.usedSinceCount, before.onHand], [2000, 54, 1946]);
  // A delivery of two more bags, entered in Edit: on hand rises by 2,000 g and the 54 g already used still counts.
  const fields = { name: beans.name, category: 'Coffee' as const, unit: 'g' as const, openAmount: 0, par: 500, notes: '', packages: before.packages.map(({ id, supplier, bagSize, costPerBag, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags: 4, preferred })) };
  await inventory.saveInventoryItem(admin, { id: beans.id, expectedVersion: before.version, ...fields });
  const delivered = await stockOf(beans.name);
  assert.deepEqual([delivered.counted, delivered.usedSinceCount, delivered.onHand], [4000, 54, 3946]);
  await countAs(beans.name, 3, 500);
  assert.deepEqual([(await stockOf(beans.name)).counted, (await stockOf(beans.name)).usedSinceCount], [3500, 0]);
});

test('partial imports only touch what the file provides; re-imports keep drafts and versions', async () => {
  const s = suffix();
  await inventory.saveInventoryItem(admin, { name: `Milk ${s}`, category: 'Milk', unit: 'ml', openAmount: 500, par: 2000, notes: 'jugs', packages: [{ supplier: 'Costco', bagSize: 3785, costPerBag: 4.5, sealedBags: 1, preferred: true }] });
  // A count must cover the whole item: sealed bags alone would treat the old open amount as freshly counted.
  await assert.rejects(inventory.importInventoryItems(admin, csvToInventory(`Item,Supplier,Bag size,Sealed bags\nMilk ${s},Costco,3785,3`).items), /leaves out the open amount \(500 ml\)/);
  // A count sheet with just the count columns changes the count and nothing else.
  const sheet = csvToInventory(`Item,Supplier,Bag size,Sealed bags,Open bag\nMilk ${s},Costco,3785,3,500`);
  assert.deepEqual(await inventory.importInventoryItems(admin, sheet.items), { added: 0, updated: 1, unchanged: 0 });
  const milk = await stockOf(`Milk ${s}`);
  assert.deepEqual([milk.unit, milk.category, milk.par, milk.notes, milk.openAmount, milk.packages[0].costPerBag, milk.packages[0].sealedBags, milk.packages[0].preferred], ['ml', 'Milk', 2000, 'jugs', 500, 4.5, 3, true]);
  assert.equal(milk.counted, 3785 * 3 + 500, 'a changed total is a new count');

  // Equipment: a row with only a quantity keeps its location and custodian.
  await inventory.saveEquipment(admin, { name: `Cart ${s}`, category: 'Furniture', quantity: 1, status: 'ok', location: 'Basement', custodian: 'Head barista', serial: '', notes: '', lastCheckedAt: '' });
  await inventory.importBundle(admin, { format: 'lattelab-data', version: 1, equipment: [{ name: `Cart ${s}`, quantity: 2 }] });
  const cart = (await inventory.listEquipment(admin)).find(e => e.name === `Cart ${s}`)!;
  assert.deepEqual([cart.quantity, cart.location, cart.custodian, cart.category], [2, 'Basement', 'Head barista', 'Furniture']);

  // A published recipe with unpublished edits survives a re-import of its own export, without a new version.
  const body: RecipeBody = { name: `Mocha ${s}`, category: 'Espresso', steps: [], notes: '', ingredients: [{ item: `Milk ${s}`, qty: 150, unit: 'ml', note: '', when: 'always', scale: 'fixed' }] };
  let recipe = await inventory.createRecipe(admin, { name: body.name });
  recipe = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: recipe.version, body });
  recipe = await inventory.publishRecipe(admin, { id: recipe.id, expectedVersion: recipe.version });
  recipe = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: recipe.version, body: { ...body, notes: 'work in progress' } });
  await inventory.importBundle(admin, JSON.parse(JSON.stringify(buildBundle([], [], [recipe]))));
  const after = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  assert.deepEqual([after.publishedVersion, after.draft?.notes, after.published?.notes], [1, 'work in progress', '']);
});

test('the recipe page lists drinks that pour it by name, and unavailable drinks still get a figure', async () => {
  const { recipe, event, drink } = await setup('recipe');
  const view = await inventory.getRecipeWithStock(admin, recipe.id);
  assert.deepEqual(view?.linked.map(l => l.menuItemId), [drink.id], 'a name match counts as using the recipe');
  const [current] = await pos.getPosMenu(admin, event.id);
  await pos.savePosMenuItem(admin, { eventId: event.id, id: current.id, expectedVersion: current.version, name: current.name, options: current.options, available: false });
  const plan = await inventory.getEventInventory(admin, event.id);
  assert.notEqual(plan?.menu[0].capacity, null);
  assert.deepEqual(plan?.warnings, []);
});

test('a POS drink’s ingredients are set from the menu: a new drink gets a recipe by its name that later events reuse', async () => {
  const { s, beans, oat, event } = await setup();
  const drink = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Maple Latte ${s}`, options: defaultMenuOptions, available: true });
  const line = (item: string, qty: number, when: 'always' | 'oat' = 'always') => ({ item, qty, unit: '', note: '', when, scale: 'fixed' as const });
  const before = (await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id];
  assert.deepEqual([before.source, before.recipe], ['unmatched', null]);
  await assert.rejects(inventory.getMenuRecipes(member, event.id), /Administrator/);
  await assert.rejects(inventory.saveDrinkIngredients(member, { eventId: event.id, menuItemId: drink.id, recipeId: null, ingredients: [line(beans.name, 18)] }), /Administrator/);
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: null, ingredients: [] }), /at least one ingredient/);

  const created = await inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: null, ingredients: [line(beans.name, 18), line(oat.name, 200, 'oat')] });
  assert.deepEqual([created.published?.name, created.publishedVersion, created.draft], [drink.name, 1, null], 'it is published straight to the book under the drink’s name');
  const after = (await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id];
  assert.deepEqual([after.source, after.recipe?.id, after.recipe?.ingredients.length], ['auto', created.id, 2], 'the drink now matches it by name, with no link row');
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: null, ingredients: [line(beans.name, 18)] }), /already has a recipe/);
  await log(event.id, drink, 'Oat', 2);
  assert.deepEqual([(await stockOf(beans.name)).usedSinceCount, (await stockOf(oat.name)).usedSinceCount], [36, 400]);

  // The next event's drink of the same name (spelled differently) picks the recipe up with no setup.
  const next = await pos.createPosEvent(admin, { name: `Next ${s}`, startsAt: '2026-10-08T10:00', endsAt: '2026-10-08T15:00' });
  const again = await pos.savePosMenuItem(admin, { eventId: next.id, name: `maple latte ${s}!`, options: defaultMenuOptions, available: true });
  assert.equal((await inventory.getMenuRecipes(admin, next.id)).drinks[again.id].recipe?.id, created.id);

  // Editing from either event publishes a new version that every drink using it follows; POS rows are untouched.
  const edited = await inventory.saveDrinkIngredients(admin, { eventId: next.id, menuItemId: again.id, recipeId: created.id, expectedVersion: created.version, ingredients: [line(beans.name, 20)] });
  assert.deepEqual([edited.publishedVersion, edited.published?.ingredients.length], [2, 1]);
  assert.deepEqual([(await stockOf(beans.name)).usedSinceCount, (await stockOf(oat.name)).usedSinceCount], [40, 0], 'usage since the count follows the published recipe');
  const [menuDrink] = (await pos.getPosMenu(admin, event.id)).filter(row => row.id === drink.id);
  assert.equal(menuDrink.version, drink.version, 'an open kiosk keeps its menu version');
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: created.id, expectedVersion: created.version, ingredients: [line(beans.name, 1)] }), /changed/);
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: next.id, menuItemId: drink.id, recipeId: created.id, expectedVersion: edited.version, ingredients: [line(beans.name, 1)] }), /not on this event/);

  // Unpublished edits in the book are never overwritten from the menu.
  const drafted = await inventory.saveRecipeDraft(admin, { id: created.id, expectedVersion: edited.version, body: { ...edited.published!, notes: 'testing a new ratio' } });
  assert.equal((await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id].recipe?.hasDraft, true);
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: created.id, expectedVersion: drafted.version, ingredients: [line(beans.name, 1)] }), /unpublished edits/);
  await assert.rejects(inventory.deleteInventoryItem(admin, { id: beans.id }), new RegExp(`Used by “Maple Latte ${s}”`));

  // A removed drink cannot be edited.
  const [current] = (await pos.getPosMenu(admin, next.id)).filter(row => row.id === again.id);
  await pos.removePosMenuItem(admin, { eventId: next.id, id: current.id, expectedVersion: current.version });
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: next.id, menuItemId: again.id, recipeId: created.id, expectedVersion: drafted.version, ingredients: [line(beans.name, 1)] }), /not on this event/);
});

test('a drink’s recipe choice and planned servings save separately and keep each other', async () => {
  const { event, drink } = await setup();
  await assert.rejects(inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id }), /Nothing to save/);
  const planned = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, plannedServings: 30 });
  assert.deepEqual([planned.recipeId, planned.track, planned.plannedServings], [null, true, 30], 'a new row follows the name by default');
  const off = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, recipe: 'none' });
  assert.deepEqual([off.track, off.plannedServings], [false, 30]);
  const replanned = await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: drink.id, plannedServings: 12 });
  assert.deepEqual([replanned.track, replanned.plannedServings], [false, 12]);
  assert.equal((await inventory.getEventInventory(admin, event.id))?.menu[0].plannedServings, 12);
});

test('a drink whose name matches only an unpublished recipe publishes that recipe from the menu instead of a duplicate', async () => {
  const { s, beans, event } = await setup();
  const body: RecipeBody = { name: `Hojicha Latte ${s}`, category: 'Tea', steps: ['Whisk', 'Pour'], notes: 'Sift the powder', ingredients: [{ item: beans.name, qty: 5, unit: 'g', note: '', when: 'always', scale: 'fixed' }] };
  let draft = await inventory.createRecipe(admin, { name: body.name });
  draft = await inventory.saveRecipeDraft(admin, { id: draft.id, expectedVersion: draft.version, body });
  const drink = await pos.savePosMenuItem(admin, { eventId: event.id, name: body.name, options: defaultMenuOptions, available: true });
  const shown = (await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id];
  assert.deepEqual([shown.source, shown.recipe, shown.draft?.id, shown.draft?.ingredients.length], ['unmatched', null, draft.id, 1], 'the menu offers the draft');
  const published = await inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: draft.id, expectedVersion: draft.version, ingredients: [{ item: beans.name, qty: 6, unit: 'g', note: '', when: 'always', scale: 'fixed' }] });
  assert.deepEqual([published.id, published.publishedVersion, published.draft, published.published?.steps, published.published?.notes, published.published?.ingredients[0].qty], [draft.id, 1, null, ['Whisk', 'Pour'], 'Sift the powder', 6], 'method and notes are kept, ingredients come from the menu');
  assert.equal((await inventory.listRecipes(admin)).filter(r => r.slug.startsWith(draft.slug)).length, 1, 'no duplicate recipe');
  assert.equal((await inventory.getMenuRecipes(admin, event.id)).drinks[drink.id].recipe?.id, draft.id);
  // Any other unpublished recipe is still refused from the menu.
  const other = await inventory.createRecipe(admin, { name: `Something else ${s}` });
  const second = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Plain ${s}`, options: defaultMenuOptions, available: true });
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: second.id, recipeId: other.id, expectedVersion: other.version, ingredients: [{ item: beans.name, qty: 1, unit: 'g', note: '', when: 'always', scale: 'fixed' }] }), /not in the book/);
});

test('randomized: stock always equals an independent model across orders, voids, corrections, counts, deliveries and recipe edits', async () => {
  // A seeded run, so a failure reproduces: set INVENTORY_STRESS_SEED to replay it, INVENTORY_STRESS_STEPS to lengthen it.
  const seed = Number(process.env.INVENTORY_STRESS_SEED ?? 20261202); const steps = Number(process.env.INVENTORY_STRESS_STEPS ?? 250);
  let state = seed >>> 0;
  const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)];

  const s = suffix();
  const spec = { beans: ['g', 1000], whole: ['ml', 3785], oat: ['ml', 946], syrup: ['ml', 750], ice: ['g', 2270], hotCup: ['each', 50], coldCup: ['each', 50] } as const;
  type Key = keyof typeof spec;
  const keys = Object.keys(spec) as Key[];
  const names = Object.fromEntries(keys.map(key => [key, `${key} ${s}`])) as Record<Key, string>;
  for (const key of keys) await inventory.saveInventoryItem(admin, ingredient(names[key], spec[key][0], spec[key][1], 20, 10));
  let syrupPerDrink = 20;
  const lines = (syrupQty: number) => [
    { item: names.beans, qty: 18, unit: 'g', note: '', when: 'always', scale: 'fixed' },
    { item: names.whole, qty: 200, unit: 'ml', note: '', when: 'whole', scale: 'fixed' },
    { item: names.oat, qty: 200, unit: 'ml', note: '', when: 'oat', scale: 'fixed' },
    { item: names.syrup, qty: syrupQty, unit: 'ml', note: '', when: 'always', scale: 'syrup' },
    { item: names.ice, qty: 150, unit: 'g', note: '', when: 'iced', scale: 'ice' },
    { item: names.hotCup, qty: 1, unit: 'each', note: '', when: 'hot', scale: 'fixed' },
    { item: names.coldCup, qty: 1, unit: 'each', note: '', when: 'iced', scale: 'fixed' },
  ] as RecipeBody['ingredients'];
  const event = await pos.createPosEvent(admin, { name: `Stress ${s}`, startsAt: '2026-10-01T10:00', endsAt: '2026-10-01T15:00' });
  const tracked = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Stress latte ${s}`, options: defaultMenuOptions, available: true });
  const ignored = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Untracked ${s}`, options: defaultMenuOptions, available: true });
  await inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: ignored.id, recipe: 'none' });
  // The tracked drink's recipe is created from the menu, the way a volunteer would.
  await inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: tracked.id, recipeId: null, ingredients: lines(syrupPerDrink) });

  // The model: every item's baseline and count time, and every order with its choices. Usage is recomputed from the
  // current recipe on each check, because stock always uses the recipe as published now.
  type Config = { temperature: 'Hot'; milk: 'Whole' | 'Oat'; syrup: 50 | 75 | 100 } | { temperature: 'Iced'; milk: 'Whole' | 'Oat'; syrup: 50 | 75 | 100; ice: 'None' | 'Light' | 'Full' };
  type Order = { id: string; at: number; drink: 'tracked' | 'ignored'; config: Config; quantity: number; valid: boolean };
  let clock = 0;
  const baseline = Object.fromEntries(keys.map(key => [key, spec[key][1] * 20])) as Record<Key, number>;
  const countedAt = Object.fromEntries(keys.map(key => [key, clock])) as Record<Key, number>;
  const orders: Order[] = [];
  const perDrink = (key: Key, c: Config) => {
    const iceFactor = c.temperature === 'Hot' ? 0 : { None: 0, Light: 0.5, Full: 1 }[c.ice];
    return { beans: 18, whole: c.milk === 'Whole' ? 200 : 0, oat: c.milk === 'Oat' ? 200 : 0, syrup: syrupPerDrink * c.syrup / 100,
      ice: c.temperature === 'Iced' ? 150 * iceFactor : 0, hotCup: c.temperature === 'Hot' ? 1 : 0, coldCup: c.temperature === 'Iced' ? 1 : 0 }[key];
  };
  const expectedUsed = (key: Key) => orders.filter(o => o.valid && o.drink === 'tracked' && o.at > countedAt[key]).reduce((sum, o) => sum + o.quantity * perDrink(key, o.config), 0);
  const randomConfig = (): Config => pick(['Hot', 'Iced'] as const) === 'Hot'
    ? { temperature: 'Hot', milk: pick(['Whole', 'Oat'] as const), syrup: pick([50, 75, 100] as const) }
    : { temperature: 'Iced', milk: pick(['Whole', 'Oat'] as const), syrup: pick([50, 75, 100] as const), ice: pick(['None', 'Light', 'Full'] as const) };

  const tally: Record<string, number> = {};
  for (let step = 0; step < steps; step++) {
    const roll = random(); const valid = orders.filter(o => o.valid);
    let action: string;
    if (roll < 0.42 || !valid.length) {
      action = 'order'; const drink = random() < 0.85 ? 'tracked' : 'ignored'; const config = randomConfig(); const quantity = 1 + Math.floor(random() * 3);
      const [row] = await pos.logPosDrinks(admin, { eventId: event.id, submissionId: randomUUID(), outsideWindowConfirmed: true, lines: [{ menuItemId: drink === 'tracked' ? tracked.id : ignored.id, menuVersion: 1, configuration: config, quantity }] });
      orders.push({ id: row.id, at: ++clock, drink, config, quantity, valid: true });
    } else if (roll < 0.54) {
      action = 'void'; const order = pick(valid);
      await pos.voidPosDrinkLog(admin, { logId: order.id, reason: 'Stress void' }); order.valid = false;
    } else if (roll < 0.68) {
      action = 'correct'; const order = pick(valid); const config = randomConfig(); const quantity = 1 + Math.floor(random() * 3);
      const row = await pos.correctPosDrinkLog(admin, { logId: order.id, mutationId: randomUUID(), configuration: config, quantity, reason: 'Stress correction' });
      order.valid = false;
      orders.push({ id: row.id, at: order.at, drink: order.drink, config, quantity, valid: true }); // keeps the original order time
    } else if (roll < 0.8) {
      action = 'count'; const key = pick(keys); const sealed = Math.floor(random() * 25); const open = Math.floor(random() * spec[key][1]);
      await countAs(names[key], sealed, open);
      baseline[key] = sealed * spec[key][1] + open; countedAt[key] = ++clock;
    } else if (roll < 0.92) {
      action = 'delivery'; const key = pick(keys); const bags = 1 + Math.floor(random() * 4);
      const item = await stockOf(names[key]);
      await inventory.saveInventoryItem(admin, { id: item.id, expectedVersion: item.version, name: item.name, category: item.category, unit: item.unit, openAmount: item.openAmount, par: item.par, notes: item.notes,
        packages: item.packages.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags: sealedBags + bags, preferred })) });
      baseline[key] += bags * spec[key][1]; // an edit adds stock and never moves the count time
    } else {
      action = 'recipe'; syrupPerDrink = syrupPerDrink === 20 ? 25 : 20;
      const current = (await inventory.getMenuRecipes(admin, event.id)).drinks[tracked.id].recipe!;
      await inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: tracked.id, recipeId: current.id, expectedVersion: current.version, ingredients: lines(syrupPerDrink) });
    }
    tally[action] = (tally[action] ?? 0) + 1;
    const stock = (await inventory.getInventoryStock(admin)).items;
    for (const key of keys) {
      const item = stock.find(row => row.name === names[key])!;
      const used = expectedUsed(key);
      assert.ok(Math.abs(item.usedSinceCount - used) < 1e-6 && Math.abs(item.onHand - (baseline[key] - used)) < 1e-6,
        `seed ${seed}, step ${step} (${action}), ${key}: app says ${item.onHand} on hand / ${item.usedSinceCount} used; model says ${baseline[key] - used} / ${used}`);
    }
  }
  // Every kind of operation happened, and the untracked drink was ordered but never counted.
  for (const action of ['order', 'void', 'correct', 'count', 'delivery', 'recipe']) assert.ok((tally[action] ?? 0) > 0, `no ${action} in ${steps} steps`);
  assert.ok(orders.some(o => o.drink === 'ignored' && o.valid));
});

test('adversarial review: imports never blank, rescale or overwrite data they were not clearly given', async () => {
  const s = suffix();
  const milk = await inventory.saveInventoryItem(admin, { ...ingredient(`Milk ${s}`, 'ml', 1000, 5, 4, { par: 2000, openAmount: 300 }), category: 'Milk', notes: 'Keep cold' });
  const before = await stockOf(milk.name);
  const unchanged = async () => {
    const after = await stockOf(milk.name);
    assert.deepEqual([after.openAmount, after.par, after.category, after.notes, after.unit, after.packages[0].sealedBags, after.countedAt.getTime()],
      [before.openAmount, before.par, before.category, before.notes, before.unit, before.packages[0].sealedBags, before.countedAt.getTime()]);
  };
  // A later invalid duplicate of a row never decides which fields the first, valid row writes.
  const dup = await inventory.importBundle(admin, { format: 'lattelab-data', version: 1, inventory: [{ name: milk.name, unit: 'ml' }, { name: milk.name, unit: 'litre', openBag: 1, par: 1, category: 'X', notes: 'n' }] });
  assert.equal(dup.skipped.length, 1); await unchanged();
  // Values the portal cannot use skip the row with a reason instead of becoming "" or Other.
  await assert.rejects(inventory.importBundle(admin, { format: 'lattelab-data', version: 1, inventory: [{ name: milk.name, unit: 'ml', notes: 'x'.repeat(1001) }, { name: milk.name, unit: 'ml', category: 'Dairy' }] }), /Nothing importable in that file. 2 row/);
  await unchanged();
  // Blank CSV cells leave the field alone; a lower-case name is the same item.
  const sheet = csvToInventory(`Item,Category,Unit,Supplier,Bag size,Sealed bags,Open bag,Par level,Notes\nmilk ${s},,,Supplier,1000,,,,`);
  assert.deepEqual(sheet.errors, []);
  assert.deepEqual(await inventory.importInventoryItems(admin, sheet.items), { added: 0, updated: 0, unchanged: 1 }, 'nothing given, nothing changed'); await unchanged();
  // A sheet in another unit is refused whole: units are never converted.
  await assert.rejects(inventory.importInventoryItems(admin, csvToInventory(`Item,Unit,Supplier,Bag size,Sealed bags\n${milk.name},g,Supplier,1000,3`).items), /counted in ml here/); await unchanged();
  // Sealed bags without a bag size cannot be placed, so the row is refused rather than reported as an update.
  assert.match(csvToInventory(`Item,Supplier,Sealed bags\n${milk.name},Supplier,1`).errors[0], /bag size is needed/);
  assert.match(csvToInventory(`Item,Supplier,Bag size,Sealed bags\n${milk.name},Supplier,0x10,1`).errors[0], /not a number/);
});

test('adversarial review: recipe names stay unique, non-Latin names never collide, unpublish keeps the published body', async () => {
  const s = suffix();
  const first = await inventory.createRecipe(admin, { name: `Café Mocha ${s}` });
  // A double-clicked Create, or the same name typed with other case or accents, is refused instead of copied.
  await assert.rejects(inventory.createRecipe(admin, { name: `cafe mocha ${s}` }), /already in the book/);
  const results = await Promise.allSettled([1, 2, 3].map(() => inventory.createRecipe(admin, { name: `Race ${s}` })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1, 'three simultaneous creates make one recipe');
  // Renaming a draft onto another recipe's name is refused; saving it under its own name is not.
  const other = await inventory.createRecipe(admin, { name: `Other ${s}` });
  const body = (name: string): RecipeBody => ({ name, category: 'Espresso', steps: [], notes: '', ingredients: [{ item: 'x', qty: 1, unit: 'g', note: '', when: 'always', scale: 'fixed' }] });
  await assert.rejects(inventory.saveRecipeDraft(admin, { id: other.id, expectedVersion: other.version, body: body(`CAFÉ MOCHA ${s}`) }), /already in the book/);
  await inventory.saveRecipeDraft(admin, { id: first.id, expectedVersion: first.version, body: body(`Café Mocha ${s}`) });

  // Names without Latin letters get distinct slugs, and a hand-written bundle row without a slug never overwrites another.
  const matcha = await inventory.createRecipe(admin, { name: `抹茶ラテ${s}` });
  const hoji = await inventory.createRecipe(admin, { name: `ほうじ茶ラテ${s}` });
  assert.notEqual(matcha.slug, hoji.slug);
  const row = (name: string) => ({ name, status: 'published', ingredients: [{ item: 'x', qty: 1, unit: 'g' }] });
  const imported = await inventory.importBundle(admin, { format: 'lattelab-data', version: 1, recipes: [row(`チャイ${s}`), row(`ほうじ茶ラテ${s}`)] });
  assert.deepEqual([imported.recipesAdded, imported.recipesUpdated, imported.skipped], [1, 1, []], 'the new name is added and the same name updates its own recipe');
  const all = await inventory.listRecipes(admin);
  assert.equal(all.find(r => r.id === matcha.id)!.published, null, 'the unrelated non-Latin recipe is untouched');

  // Unpublishing over unpublished edits would lose the published version, so it is refused.
  let recipe = await inventory.saveRecipeDraft(admin, { id: other.id, expectedVersion: other.version, body: body(`Other ${s}`) });
  recipe = await inventory.publishRecipe(admin, { id: recipe.id, expectedVersion: recipe.version });
  recipe = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: recipe.version, body: { ...body(`Other ${s}`), notes: 'edit' } });
  await assert.rejects(inventory.unpublishRecipe(admin, { id: recipe.id, expectedVersion: recipe.version }), /unpublished edits/);
});

test('adversarial review: item names are unique regardless of case and invisible characters; the CSV shows what is on hand now', async () => {
  const { beans, event, drink } = await setup('recipe');
  await assert.rejects(inventory.saveInventoryItem(admin, ingredient(beans.name.toUpperCase(), 'g', 1000, 1, 1)), /already has that name/);
  await assert.rejects(inventory.saveInventoryItem(admin, ingredient(`${beans.name}\u200b`, 'g', 1000, 1, 1)), /already has that name/);
  await log(event.id, drink, 'Oat', 2);
  const stock = await stockOf(beans.name);
  const csv = inventoryToCsv((await inventory.getExportData(admin)).items);
  const line = csv.split('\r\n').find(l => l.startsWith(beans.name))!.split(',');
  assert.equal(Number(line[7]), stock.onHand, 'Qty on hand is counted minus usage, as on the Stock page');
  assert.equal(stock.onHand, stock.counted - 36);
});

test('adversarial review 2: backups keep drafts, counts are whole, deletes and saves never act on a stale view', async () => {
  const { s, beans, oat, whole, recipe, event, drink, body } = await setup('recipe');
  // A published recipe's unpublished edits travel in the bundle and come back after they are lost here.
  const edited = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: recipe.version, body: { ...body, notes: 'half-finished idea' } });
  const exported = JSON.parse(JSON.stringify(buildBundle([], [], [edited])));
  assert.equal(exported.recipes[0].status, 'published'); assert.equal(exported.recipes[0].draft.notes, 'half-finished idea');
  const discarded = await inventory.discardRecipeDraft(admin, { id: recipe.id, expectedVersion: edited.version });
  const restored = await inventory.importBundle(admin, exported);
  assert.deepEqual([restored.recipesUpdated, restored.recipesUnchanged], [1, 0]);
  let current = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  assert.deepEqual([current.draft?.notes, current.published?.notes, current.publishedVersion], ['half-finished idea', '', discarded.publishedVersion], 'draft restored, published body and version untouched');
  // Re-importing the same backup changes nothing and keeps every version, so open editors see no false conflict.
  const again = await inventory.importBundle(admin, exported);
  assert.deepEqual([again.recipesUpdated, again.recipesUnchanged], [0, 1]);
  assert.equal((await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!.version, current.version);

  // A count that leaves out one purchase option is refused: its old bags would count as fresh and drop logged usage.
  const second = await stockOf(oat.name);
  await inventory.saveInventoryItem(admin, { name: second.name, category: second.category, unit: second.unit, openAmount: 0, par: 0, notes: '', expectedVersion: second.version, id: second.id,
    packages: [...second.packages.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags, preferred })), { supplier: 'Jug', bagSize: 1890, costPerBag: 6, sealedBags: 2, preferred: false }] });
  await log(event.id, drink, 'Oat', 3);
  const beforeCount = await stockOf(oat.name);
  assert.equal(beforeCount.usedSinceCount, 600);
  await assert.rejects(inventory.importInventoryItems(admin, csvToInventory(`Item,Supplier,Bag size,Sealed bags,Open bag\n${oat.name},Supplier,946,1,0`).items), /leaves out 2 sealed × 1,890 ml \(Jug\)/);
  const prototypeRow = { format: 'lattelab-data', version: 1, inventory: [{ name: oat.name, unit: 'ml', bagSize: 946, sealedBags: 8, openBag: 0, supplier: 'Supplier' }] };
  await assert.rejects(inventory.importBundle(admin, prototypeRow), /leaves out 2 sealed × 1,890 ml/, 'a prototype row holding the whole count in one size is not added on top of the jugs');
  assert.deepEqual([(await stockOf(oat.name)).usedSinceCount, (await stockOf(oat.name)).countedAt.getTime()], [600, beforeCount.countedAt.getTime()]);
  await inventory.importInventoryItems(admin, csvToInventory(`Item,Supplier,Bag size,Sealed bags,Open bag\n${oat.name},Supplier,946,1,0\n${oat.name},Jug,1890,1,`).items);
  assert.deepEqual([(await stockOf(oat.name)).counted, (await stockOf(oat.name)).usedSinceCount], [946 + 1890, 0], 'a whole count is accepted and restarts usage');

  // Deletes carry the version the person saw: a stale page cannot delete what someone else just changed.
  const beansNow = await stockOf(beans.name);
  await assert.rejects(inventory.deleteInventoryItem(admin, { id: beansNow.id, expectedVersion: beansNow.version + 1 }), /changed since you opened it/);
  const cart = await inventory.saveEquipment(admin, { name: `Cart ${s}`, category: 'Furniture', quantity: 1, status: 'ok', location: '', custodian: '', serial: '', notes: '', lastCheckedAt: '' });
  const moved = await inventory.saveEquipment(admin, { id: cart.id, expectedVersion: cart.version, name: cart.name, category: 'Furniture', quantity: 1, status: 'ok', location: 'Basement', custodian: '', serial: '', notes: '', lastCheckedAt: '' });
  await assert.rejects(inventory.deleteEquipment(admin, { id: cart.id, expectedVersion: cart.version }), /changed since you opened it/);
  assert((await inventory.listEquipment(admin)).some(e => e.id === cart.id), 'the moved cart is still there');
  await inventory.deleteEquipment(admin, { id: cart.id, expectedVersion: moved.version });
  assert(!(await inventory.listEquipment(admin)).some(e => e.id === cart.id));
  current = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  await assert.rejects(inventory.deleteRecipe(admin, { id: recipe.id, expectedVersion: current.version + 1 }), /changed since you opened it/);
  assert((await inventory.listRecipes(admin)).some(r => r.id === recipe.id));

  // Conflicts are their own error, so the editor keeps the typed edit and a second save is a deliberate replace.
  const { InventoryConflict } = await import('../lib/inventory');
  await assert.rejects(inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: current.version + 1, body }), (error: unknown) => error instanceof InventoryConflict);
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: recipe.id, expectedVersion: current.version + 1, ingredients: body.ingredients }), (error: unknown) => error instanceof InventoryConflict);

  // A line with no amount cannot be published: the drink would silently use none of it.
  await inventory.discardRecipeDraft(admin, { id: recipe.id, expectedVersion: current.version });
  current = (await inventory.listRecipes(admin)).find(r => r.id === recipe.id)!;
  const zero = { ...body, ingredients: [...body.ingredients, { item: whole.name, qty: 0, unit: 'ml' as const, note: '', when: 'always' as const, scale: 'fixed' as const }] };
  const zeroDraft = await inventory.saveRecipeDraft(admin, { id: recipe.id, expectedVersion: current.version, body: zero });
  await assert.rejects(inventory.publishRecipe(admin, { id: recipe.id, expectedVersion: zeroDraft.version }), new RegExp(`${whole.name} has no amount`));
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: recipe.id, expectedVersion: zeroDraft.version, ingredients: zero.ingredients }), /has no amount/);
});

test('adversarial review 3: recipe names stay unique through imports and stale panels, lines follow item names, inventory never stalls the kiosk', async () => {
  const s = suffix();
  const line = (item: string, qty = 200) => ({ item, qty, unit: 'ml' as const, note: '', when: 'always' as const, scale: 'fixed' as const });
  const milk = await inventory.saveInventoryItem(admin, ingredient(`Whole milk ${s}`, 'ml', 3785, 2, 4.5));
  const recipeNamed = async (name: string) => (await inventory.listRecipes(admin)).filter(r => [r.published?.name, r.draft?.name].includes(name));
  const bundle = (recipes: unknown[], inventoryRows: unknown[] = []) => ({ format: 'lattelab-data', version: 1, inventory: inventoryRows, equipment: [], recipes });

  // A renamed recipe keeps its slug, so a file row with a new slug and the new name must not become a second recipe.
  const latte = await inventory.createRecipe(admin, { name: `Latte ${s}` });
  const renamed = await inventory.saveRecipeDraft(admin, { id: latte.id, expectedVersion: latte.version, body: { name: `Hot latte ${s}`, category: 'Espresso', ingredients: [line(milk.name)], steps: [], notes: '' } });
  await inventory.publishRecipe(admin, { id: latte.id, expectedVersion: renamed.version });
  const clash = bundle([{ slug: `hot-latte-${s}`, name: `HOT LATTE ${s}`, status: 'published', ingredients: [line(milk.name)] }], [{ name: `Probe item ${s}`, unit: 'g', bagSize: 10, sealedBags: 1 }]);
  await assert.rejects(inventory.importBundle(admin, clash), /same name as “Hot latte .*Nothing was imported/);
  assert(!(await inventory.getInventoryStock(admin)).items.some(item => item.name === `Probe item ${s}`), 'the refused import left nothing behind');
  assert.equal((await recipeNamed(`Hot latte ${s}`)).length, 1);
  // A slug-matched row cannot rename a recipe onto another recipe's name, and one file cannot hold the same name twice.
  const chai = await inventory.createRecipe(admin, { name: `Chai ${s}` });
  await assert.rejects(inventory.importBundle(admin, bundle([{ slug: chai.slug, name: `Hot Latte ${s}`, status: 'draft', ingredients: [line(milk.name)] }])), /same name as “Hot latte/);
  await assert.rejects(inventory.importBundle(admin, bundle([{ slug: `a-${s}`, name: `Twin ${s}`, status: 'draft', ingredients: [line(milk.name)] }, { slug: `b-${s}`, name: `twin ${s}`, status: 'draft', ingredients: [line(milk.name)] }])), /same name as “Twin/);
  // A published row with a line of no amount would silently pour none of it.
  await assert.rejects(inventory.importBundle(admin, bundle([{ slug: `zero-${s}`, name: `Zero ${s}`, status: 'published', ingredients: [line(milk.name, 0)] }])), /has no amount.*Nothing was imported/);

  // A stale menu panel still offering “Add ingredients” cannot publish a duplicate beside a new unpublished recipe.
  const event = await pos.createPosEvent(admin, { name: `Event ${s}`, startsAt: '2026-10-01T10:00', endsAt: '2026-10-01T15:00' });
  const mochaDrink = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Mocha ${s}`, options: defaultMenuOptions, available: true });
  await inventory.createRecipe(admin, { name: `mocha ${s}` });
  await assert.rejects(inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: mochaDrink.id, recipeId: null, ingredients: [line(milk.name)] }), /unpublished recipe.*Refresh/);
  assert.equal((await inventory.listRecipes(admin)).filter(r => r.published && r.published.name.toLowerCase() === `mocha ${s}`).length, 0);
  // Publishing is checked too, for any pair that slipped in before (say, an older import).
  await client`INSERT INTO inventory_recipes (slug, draft) VALUES (${`legacy-${s}`}, ${client.json({ name: `HOT LATTE ${s}`, category: 'Espresso', ingredients: [line(milk.name)], steps: [], notes: '' })})`;
  const legacy = (await inventory.listRecipes(admin)).find(r => r.slug === `legacy-${s}`)!;
  await assert.rejects(inventory.publishRecipe(admin, { id: legacy.id, expectedVersion: legacy.version }), /already in the book/);

  // Recipe lines follow the item's stored name, whatever case or invisible characters the file or request used.
  const file = bundle([{ slug: `cortado-${s}`, name: `Cortado ${s}`, status: 'published', ingredients: [line(`WHOLE MILK ${s}`, 60)] }], [{ name: `whole milk ${s}`, unit: 'ml' }]);
  await inventory.importBundle(admin, file);
  const cortado = (await inventory.listRecipes(admin)).find(r => r.slug === `cortado-${s}`)!;
  assert.equal(cortado.published?.ingredients[0].item, milk.name);
  assert.deepEqual([(await inventory.importBundle(admin, file)).recipesUnchanged], [1], 'the same file again is unchanged');
  const drink = await pos.savePosMenuItem(admin, { eventId: event.id, name: `Cortado ${s}`, options: defaultMenuOptions, available: true });
  await log(event.id, drink, 'Whole', 2);
  assert.equal((await stockOf(milk.name)).usedSinceCount, 120, 'the cortado pours from the item');
  const drafted = await inventory.saveRecipeDraft(admin, { id: chai.id, expectedVersion: chai.version, body: { name: `Chai ${s}`, category: 'Tea', ingredients: [line(`whole​ milk ${s}`, 90)], steps: [], notes: '' } });
  assert.equal(drafted.draft?.ingredients[0].item, milk.name);
  // Older rows with another case are still found by rename and by the delete check.
  await client`INSERT INTO inventory_recipes (slug, draft) VALUES (${`old-${s}`}, ${client.json({ name: `Old ${s}`, category: 'Espresso', ingredients: [line(`whole milk ${s}`)], steps: [], notes: '' })})`;
  const milkNow = await stockOf(milk.name);
  await assert.rejects(inventory.deleteInventoryItem(admin, { id: milkNow.id, expectedVersion: milkNow.version }), /Used by .*Old/);
  await inventory.saveInventoryItem(admin, { id: milkNow.id, expectedVersion: milkNow.version, name: `Milk ${s}`, category: milkNow.category, unit: 'ml', openAmount: milkNow.openAmount, par: 0, notes: '',
    packages: milkNow.packages.map(({ id, supplier, bagSize, costPerBag, sealedBags, preferred }) => ({ id, supplier, bagSize, costPerBag, sealedBags, preferred })) });
  assert.equal((await inventory.listRecipes(admin)).find(r => r.slug === `old-${s}`)!.draft?.ingredients[0].item, `Milk ${s}`);

  // An import holding every recipe must not let an ingredient save or a pin hold the event and stall the kiosk.
  const held = await client.reserve();
  try {
    await held`BEGIN`; await held`SELECT id FROM inventory_recipes FOR UPDATE`;
    const cortadoNow = (await inventory.listRecipes(admin)).find(r => r.slug === `cortado-${s}`)!;
    const save = inventory.saveDrinkIngredients(admin, { eventId: event.id, menuItemId: drink.id, recipeId: cortadoNow.id, expectedVersion: cortadoNow.version, ingredients: [line(`Milk ${s}`, 70)] });
    const pin = inventory.saveMenuLink(admin, { eventId: event.id, menuItemId: mochaDrink.id, recipe: cortadoNow.id });
    await new Promise(resolve => setTimeout(resolve, 300));
    const logged = await Promise.race([log(event.id, drink, 'Whole').then(() => 'logged'), new Promise(resolve => setTimeout(() => resolve('kiosk stalled'), 3000))]);
    assert.equal(logged, 'logged');
    await held`COMMIT`;
    await Promise.all([save, pin]);
  } finally { await held`ROLLBACK`.catch(() => undefined); held.release(); }
  assert.equal((await stockOf(`Milk ${s}`)).usedSinceCount, 3 * 70, 'all three cortados since the count pour the saved recipe');
});
