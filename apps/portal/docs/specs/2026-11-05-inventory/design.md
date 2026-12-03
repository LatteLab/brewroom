# Inventory tab, synchronized with POS drink logging

Date: November 5, 2026. This merges the prototype at [LatteLab/inventory-system-draft](https://github.com/LatteLab/inventory-system-draft) (commit `af76533`, v1.5.0) into the portal as an admin tab. Updated December 2, 2026, when it was combined with Michelle's [PR #13](https://github.com/LatteLab/brewroom/pull/13) (see [Combined with PR #13](#combined-with-pr-13)). See the [implementation plan](implementation-plan.md) for delivery and verification, and the [drink analytics design](../2026-10-29-drink-analytics/design.md) for the POS contract this builds on.

## Purpose

The prototype is a static claude.ai artifact with its own document store: a recipe book with draft/published versions, a stock count kept as sealed bags plus an open bag, an equipment register, and event planning that totals ingredient demand. It has no link to what is actually poured. The POS tab records every drink, with its temperature, milk, syrup and ice choices, but knows nothing about ingredients. The POS design anticipated this join: "Inventory can attach recipes to stable menu items later."

This feature adds `/admin/inventory` so that:

- a POS menu drink can be linked to a published recipe,
- every valid POS log deducts the recipe's ingredients from a stock estimate, applying that order's actual choices,
- an event's planned servings produce a demand table and shopping list against current stock, and
- the event shows what its recorded orders actually used.

## Non-invasive boundary

- New tables only, all prefixed `inventory_`. No POS table, query, action or validation changes. POS logging, corrections, voids and analytics run exactly as before. Inventory errors extend `PosError`, and inventory code uses the POS admin check (`requirePosActor`, `assertPosAdmin`).
- Inventory **reads** `pos_events`, `pos_event_menu_items` and `pos_drink_logs`. It never writes to them.
- `inventory_menu_links` references `pos_event_menu_items (event_id, id)` with `ON DELETE CASCADE`, so the existing POS event deletion transaction keeps working unchanged.
- Edits to existing UI: a sidebar entry; on the POS event page, an **Inventory** section (with a nav link) and an **Ingredients** panel inside each saved drink of the menu editor, through an optional `inventory` prop; and an optional `notice` slot on the kiosk component for the running-low warning. The event page and the kiosk catch inventory errors: the page shows "Inventory could not load" with the menu, kiosk and history still working, and the kiosk shows no warning, so inventory can never stop orders being logged. Inventory saves never hold the POS event while waiting on recipes: saving a drink's ingredients does not lock the event, and pinning a recipe locks the recipe before the event, so a long import cannot make the kiosk wait.
- Inventory does not keep its own event list. The prototype's `events` collection is replaced by POS events, which are the club's events of record for drinks.

## Data model

| Table | Purpose |
| --- | --- |
| `inventory_items` | One row per ingredient: name (unique regardless of case; the key recipes refer to), category, unit (`ml`/`g`/`each`), open amount, `counted_at`, par, notes, `version` |
| `inventory_item_packages` | Purchase options for an ingredient: supplier, bag size, **cost per bag**, sealed bags, `preferred`. Unique on item + lower(supplier) + bag size; at most one preferred per item; cascades with the item |
| `inventory_recipes` | Unique `slug`; `published` and `draft` JSONB bodies; `published_version`; `version` for optimistic concurrency |
| `inventory_equipment` | Name, category, quantity, status (`ok`/`repair`/`loaned`/`missing`/`retired`), location, custodian, serial, notes, last checked, `version` |
| `inventory_menu_links` | Optional override and plan per POS menu item: `recipe_id` (a pinned recipe, `SET NULL` on recipe delete), `track` (false stops usage) and `planned_servings`. A drink without a row follows its name |

All five tables enable RLS and revoke direct `anon`/`authenticated` access, matching the POS migration. Server code uses the existing connection.

Rules kept from the prototype:

- **Quantity on hand is derived, never stored**: Σ(bag size × sealed bags) over an item's purchase options, plus its open amount.
- **Units are never converted.** A recipe line uses its inventory item's unit.
- **Two recipe bodies.** Editing writes `draft`; only **Publish** changes what POS usage and plans use. Unpublishing returns the content to draft and stops linked drinks counting. It is refused while the recipe also has unpublished edits, so the published body is never thrown away.
- **Names are unique.** Item names are unique regardless of case, and invisible characters (zero-width spaces, soft hyphens) are removed before saving, so "Whole milk" and "whole milk" cannot both exist. Recipe names are unique by the same name key that matches POS drinks, so a drink never matches two recipes by accident. The check runs wherever a recipe gets a name: creating, renaming, publishing, saving a drink's ingredients from the menu (which also refuses when an unpublished recipe of the drink's name appeared since the panel loaded) and importing, where a row with a new slug but an existing name, or two rows of one name, stop the whole import. Recipe lines are stored under the item's own name, matched without case or invisible characters, so a file's or request's "whole milk" pours from "Whole milk"; item renames and the in-use check on delete match the same way. Names with no Latin letters get a stable slug from a hash of the name.
- **Units are never changed by accident.** Changing an item's unit in its dialog asks first, because nothing is converted. An import whose unit differs from the item's is refused as a whole.
- **Recipes refer to items by name**, which keeps the exchange format readable. The prototype's known weakness (a rename orphans recipes) is fixed: renaming an item rewrites references in every recipe body in the same transaction.
- **Import never deletes, and never blanks.** Inventory and equipment match by name, recipes by slug. Only the columns or keys a file actually has are written to an existing record, so a four-column count sheet changes counts and nothing else. In a CSV a blank cell is "not given" too; Sealed bags and Cost per bag must be filled on every purchase-option row of an item or on none. A bundle recipe without a slug matches an existing recipe by name. A count must cover the whole item: an import that changes an item's counted total but leaves out one of its purchase options with sealed bags, or its open amount, is refused, because the old figures would count as fresh and drop the drinks logged since. Re-importing what is already there changes nothing, keeps every version, and is reported as unchanged. Re-importing a published recipe keeps its unpublished draft and is not a new version unless the body changed.

## One ingredient, several ways to buy it

The prototype kept one row per bag size, so a second milk supplier or a half-gallon jug became a second "Whole milk" entry. Here an item is the ingredient recipes name, and each way of buying it is a **purchase option** with its own supplier, bag size, cost per bag and sealed count. Counting records sealed bags per option and one open amount for the ingredient. Price changes, new suppliers and new sizes are edits to options, not new items, so recipes, par levels and POS usage never split.

- **Cost per bag is what people enter.** Cost per unit is derived: Σ(cost per bag × sealed) ÷ Σ(bag size × sealed) over options with sealed stock, so a mix of suppliers averages by what is actually on the shelf. With nothing sealed it uses the option to buy next.
- **The option to buy next** is the one marked preferred, otherwise the cheapest per unit. The item dialog shows the Preferred choice only when an item has two or more options, and says which rule applies. Shopping lists round shortfalls up to whole bags of it ("3 × Costco · 946 ml").

## Recipes respond to POS configurations

Prototype recipes describe one fixed drink. A POS drink is configured per order, so each recipe line gains two fields, defaulting to the prototype's behavior:

| Field | Values | Effect for one drink |
| --- | --- | --- |
| `when` | `always`, `hot`, `iced`, `whole`, `oat` | Line applies only to matching temperature or milk |
| `scale` | `fixed`, `syrup`, `ice` | `syrup`: qty × syrup% / 100. `ice`: qty × 0 / ½ / 1 for none / light / full, and 0 for hot drinks |

Example: a latte lists whole milk (`whole`), oat milk (`oat`), syrup (`syrup`), ice (`iced`, `ice`), hot cup and lid (`hot`), cold cup and straw (`iced`). Double espresso is fixed in POS, so beans are a plain `always` line.

## Stock on hand

`counted_at` is set by the database clock (the same clock that stamps POS orders) when someone records a count: always on **Save count**, and on an import that changes the counted total. **Edit never moves it**: an edit is an adjustment, so adding a delivery's bags there raises on hand while the drinks logged since the count still come off. Save count with unchanged numbers after drinks were logged asks first, because it would discard that usage. For each item:

```
on hand now = counted − Σ usage from valid POS logs recorded after counted_at
```

Usage is computed on read from logs whose `voided_at` is null, so voids and corrections are reflected immediately and nothing needs reconciling. SQL groups the logs by drink, configuration and the count interval they fall in, so a read returns counts × drinks × configurations rows rather than every drink ever logged. The ingredient rules stay in tested TypeScript (`lib/inventory.ts`). Corrections keep the original `recorded_at`, so they stay on the correct side of a count. Recounting resets the baseline. The estimate can go negative; the UI flags that as "recount".

## Which recipe a POS drink pours

POS menus are created fresh for every event, so linking each drink by hand would have to be redone every time. Instead a drink uses the **published recipe whose name matches it** (ignoring case, accents, spacing and punctuation, in any script). Logging that drink deducts the recipe immediately with no setup. In each drink's **Ingredients** panel in the POS menu, an admin can pin a different published recipe when names differ, or choose **Don't track this drink**. A name shared by two published recipes matches neither, rather than guessing.

The panel also shows and edits the recipe's ingredient lines without leaving the menu. They live in the recipe book, not on the drink, so the next event's drink of the same name reuses them:

- **Edit ingredients** publishes a new version of the drink's recipe. Every drink using that recipe follows it. It is refused while the recipe has unpublished edits in the recipe book, so the two editors never overwrite each other.
- **Add ingredients**, on a drink with no recipe, creates a published recipe named after the drink (category Other). An advisory lock on the name prevents two admins creating duplicates.
- **Review and publish**, on a drink whose name matches only a never-published recipe, publishes that recipe with the reviewed lines and keeps its method and notes.

Method, notes and categories stay in the recipe book.

## What stock can make, and running-low warnings

For each drink with a published recipe, `drinkCapacity` works out how many more stock can make **per drink type** (temperature × milk). Within a type each ingredient is taken at its largest amount (100% syrup, full ice), and on hand ÷ that amount is how many it allows; the smallest is the answer and that ingredient runs out first. Types with the same answer are merged, so a drink limited only by milk reads "9 with oat milk · 15 with whole milk", and one limited by beans reads just "40". This estimate is shown on the event page ("Can make now"), on the Stock page for the current or next event, and on recipe cards (over every POS choice, with a cost-per-drink range).

When any type is at **20 or fewer** (`DRINKS_LEFT_WARNING`), a large warning names the drink, each limited type and every ingredient at or under 20. It appears:

- on the **kiosk** for that event, refreshing after every logged drink. It sits under the Log drink button, not above the drinks, so a warning that appears after a log never pushes the drink cards down mid-tap,
- in the POS event page's **Inventory** section,
- on the **Stock** page for every POS event that has not ended.

Removed and temporarily unavailable drinks are not warned about. Each drink is assessed as if it had the stock to itself, so two drinks sharing beans can both read "about 20 left" while together they will run out sooner.

## Inventory on the POS event page

The POS event page's **Inventory** section lists the menu live (archived drinks remain only if they have valid orders) with each drink's recipe, what stock can make now, drinks logged, and planned servings, which save per drink on Enter, on Save, or when focus leaves the field. Demand uses each drink's **default configuration**, because the real hot/iced and milk mix is unknown before service. It covers only the drinks **still to serve** (planned minus already logged), because logged drinks have already come off on hand. Rows show needed versus on hand, and shortfalls round up to whole bags of the option to buy. Planned drinks without a recipe, or with an unpublished one, are named in a banner rather than dropped silently. **Recorded usage** applies each valid log's real configuration to the linked recipe.

## Stock table and deleting items

The Stock table sorts **Out**, then **Low** (at or below par), then **OK**, so what needs buying is at the top. An item that any recipe's published or draft lines use cannot be deleted; the dialog names those recipes ("Used by “Mocha”. Remove it from that recipe first."), so a delete never silently breaks a recipe.

## Unsaved edits

Editors that hold typed work ask before it is lost, and number fields show what is typed (an emptied field stays empty until focus leaves). The recipe editor and a drink's ingredient panel ask before a link leaves the page, before the tab closes, and on Cancel. The item and equipment dialogs ask before Escape, an outside click or the close button discards changes. Editing an item while its stock row has a typed, unsaved count asks first, because the item save would discard the count. A drink's ingredient edit sends the recipe version it started from, so a refresh of the event page while it is open cannot overwrite another admin's change. Saving the drink's menu settings keeps an open ingredient edit.

When someone else saved first, the save is refused, the editor reloads the record under the open edit and keeps what was typed, and says so; saving again then replaces that version on purpose. Deletes send the version on screen too, so a stale page cannot delete a record changed since. A recipe line with no amount cannot be published, from the recipe book, the menu or a file (a published row with one stops the import). Saving a count or a plan keeps keyboard focus where it was.

## Access

Admin only, the same audience as POS, which is itself admin-only. Every query function, server action and the export route checks it with the POS admin check. Export filenames use the Eastern date.

## Exchange format

Import and export use the prototype's `lattelab-data` version 1 bundle. A prototype inventory row becomes one ingredient with one purchase option, with cost per bag = cost per unit × bag size. The prototype's real `exchange/bundle.json` (40 items, 38 equipment, 22 recipes) imports with no skipped rows and the same quantity and cost per unit for every item. A published recipe's unpublished edits travel in an additive `draft` field on its row and are restored on import, so a backup keeps work in progress. Exports keep the prototype's single-bag fields, using the option to buy next with sealed bags expressed in that size so `bagSize × sealedBags + openBag` is still the total, and add `costPerBag`, `packages`, and `when`/`scale` on ingredients; the format allows new fields without a version bump. Re-import merges purchase options by supplier and bag size and never deletes one. Guidelines are counted and ignored on import.

The inventory CSV now has one row per purchase option (`Item, Category, Unit, Supplier, Bag size, Sealed bags, Open bag, Qty on hand, Par level, Cost per bag, Cost per unit, Preferred, Notes`). Rows sharing an Item form one ingredient. `Qty on hand` is the figure now (the last count minus drinks logged since), on the item's first row only. Prototype sheets with one row per item and `Cost per unit` still import.

## Assumptions to confirm

1. **Admin-only.** Counting is often done by baristas at the cart; letting non-admin members record counts would be a separate access decision.
2. **Ice factors** none/light/full = 0 / 0.5 / 1 of the recipe's ice amount, and syrup scales linearly with 50/75/100%.
3. **Plans use menu defaults.** An alternative is planning from the historical configuration mix.
4. **Estimates and warnings are cautious and per drink.** Each ingredient is taken at its largest amount for a drink type, warnings start at 20, and a shared ingredient is not divided between drinks.
5. **Recipe cards no longer scale to a batch size.** The prototype's servings box showed both milk lines at full amounts at once, which overstated need; planning in quantity now happens on the event page.
6. **Name matching is automatic.** A POS drink pours the published recipe with the same name unless an admin pins another or turns tracking off.
7. **Usage uses the current published recipe**, as in the prototype, not the version in force when each drink was logged. Publishing a change re-estimates drinks logged since each item's last count. Recount after an event to lock in reality.
8. **Deleting a POS event removes its orders from usage**, as it already removes them from analytics, so the estimate rises until the next recount.
9. **Prototype recipes import as "every drink, fixed amount".** Milk, cup, syrup and ice lines need reviewing after import, or a hot, whole-milk recipe will charge whole milk to oat orders.
10. **Slugs are fixed at creation.** Renaming a recipe keeps its slug, so re-importing a bundle updates it instead of duplicating it. The prototype derived slugs from the current name.

## Combined with PR #13

[PR #12](https://github.com/LatteLab/brewroom/pull/12) (this design) and Michelle's [PR #13](https://github.com/LatteLab/brewroom/pull/13) both ported the prototype. PR #13 kept stock as an editable estimate and attached ingredients directly to each POS menu drink. The combined version keeps PR #12's data model and derived stock, because they survive recounts, voids and corrections and carry recipes between events, and takes from PR #13:

- editing a drink's ingredients inside the POS menu editor, and showing inventory on the POS event page instead of a separate Event planning tab;
- sharing the POS admin check and making inventory errors POS errors;
- refusing to delete an item that recipes use;
- sorting the stock table by status.

PR #13's estimate-only `on_hand` column and `pos_menu_ingredients` table were not kept, so there is still one additive migration.

## Out of scope (prototype features not ported yet)

- **Deadline templates** (`templates/*.md`: Café-Style, Workshop, Showcase, Boothing) and per-event milestone tracking.
- **Per-event kit lists and equipment clash detection.** The equipment register is ported, but nothing yet assigns kit to POS events.
- The prototype's **spreadsheet generators** (`tools/*.py`) and live multi-viewer editing. The portal uses optimistic versions: stale edits are rejected with a refresh message.
