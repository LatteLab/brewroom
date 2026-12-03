import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requirePosActor } from '@/lib/pos-access';
import { getPosEvent, getPosLogs, getPosMenu } from '@/lib/db/pos-queries';
import { PosEventForm } from '@/components/pos/event-form';
import { MenuEditor } from '@/components/pos/menu-editor';
import { RecentLogs } from '@/components/pos/recent-logs';
import { PosAnalytics } from '@/components/pos/analytics';
import { DeletePosEvent } from '@/components/pos/delete-event';
import { EventInventory } from '@/components/inventory/event-inventory';
import { getEventInventory, getMenuRecipes } from '@/lib/db/inventory-queries';
import type { PosActor } from '@/lib/pos';
import styles from '@/components/pos/pos.module.css';
export const dynamic = 'force-dynamic';

// Inventory is read beside the POS data but never needed by it: if it fails, the page still manages the event.
async function eventInventory(actor: PosActor, eventId: string) {
  try {
    const [view, menu] = await Promise.all([getEventInventory(actor, eventId), getMenuRecipes(actor, eventId)]);
    return view ? { view, menu } : null;
  } catch (error) { console.error('Inventory could not load for this POS event', error); return null; }
}
export default async function PosEventPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ interval?: string }> }) {
  const actor = await requirePosActor(); const { eventId } = await params; if (!z.uuid().safeParse(eventId).success) notFound();
  const event = await getPosEvent(actor, eventId); if (!event) notFound();
  const [menu, history, inventory] = await Promise.all([getPosMenu(actor, eventId), getPosLogs(actor, eventId, true), eventInventory(actor, eventId)]);
  const query = await searchParams; const interval = query.interval === '5' ? 5 : 15;
  return <div className={styles.adminPage}><header className={styles.adminHeader}><div><Link href="/admin/pos" className={styles.textLink}>← POS overview</Link><h1>{event.name}</h1><p>Manage this event’s menu and understand recorded order activity.</p></div><Link href={`/kiosk/${event.id}`} className={styles.primary}>Open order logger</Link></header><nav className={styles.actions} aria-label="Event sections"><a href="#analytics" className={styles.secondary}>Analytics</a><a href="#inventory" className={styles.secondary}>Inventory</a><a href="#setup" className={styles.secondary}>Event setup</a><a href="#menu" className={styles.secondary}>Menu</a><a href="#logs" className={styles.secondary}>Order history</a></nav><div id="analytics"><PosAnalytics event={event} logs={history.filter(log => !log.voidedAt)} interval={interval} /></div><div id="inventory">{inventory ? <EventInventory view={inventory.view} /> : <section className={styles.section}><h2>Inventory</h2><p className={styles.muted}>Inventory could not load. The menu, kiosk and order history still work.</p></section>}</div><section id="setup" className={styles.section}><h2>Event setup</h2><PosEventForm event={event} /></section><div id="menu"><MenuEditor eventId={event.id} menu={menu} inventory={inventory?.menu} /></div><div id="logs"><RecentLogs logs={history} /></div><section className={`${styles.section} ${styles.dangerSection}`}><div><h2>Delete event</h2><p className={styles.muted}>Permanently remove this event, its menu, and all order history from POS and analytics.</p></div><DeletePosEvent event={event} /></section></div>;
}
