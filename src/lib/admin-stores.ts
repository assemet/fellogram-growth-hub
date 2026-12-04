import { check } from "@/lib/db";
import { rows, type LooseDb } from "@/lib/billing-db";
import type { adminClient } from "@/lib/notify";

type AdminDb = Awaited<ReturnType<typeof adminClient>>;

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const STORE_FILTERS = ["all", "active", "suspended", "trial", "paid", "free", "expiring"] as const;
export type StoreFilter = (typeof STORE_FILTERS)[number];
export type AdminStoreRow = {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  owner: string;
  customers: number;
  /** The period the store is on right now; null when it has none (the free plan). */
  plan: { code: string; source: string; endsAt: string; note: string | null } | null;
};
export type AdminStoresPage = { stores: AdminStoreRow[]; nextCursor: number | null };

const STORES_PAGE = 20;
const STORES_SCAN_LIMIT = 1000;


function personName(first: string | null, last: string | null): string {
  return [first, last].filter(Boolean).join(" ").trim() || "—";
}

/** One page of stores for the platform owner; see adminStoresPage for what the parameters mean. */
export async function loadStoresPage(db: AdminDb, loose: LooseDb, data: { q: string; filter: StoreFilter; cursor: number }): Promise<AdminStoresPage> {
    let ownerIds: string[] = [];
    if (data.q) {
      const found = check(await db.from("profiles").select("id").or(`first_name.ilike.%${data.q}%,last_name.ilike.%${data.q}%,username.ilike.%${data.q}%`).limit(50), "OWNER_SEARCH").data ?? [];
      ownerIds = found.map((r) => r.id);
    }
    const searchParts = data.q ? [`name.ilike.%${data.q}%`] : [];
    if (data.q && ID_RE.test(data.q)) searchParts.push(`id.eq.${data.q}`);
    if (ownerIds.length > 0) searchParts.push(`owner_id.in.(${ownerIds.join(",")})`);

    const needsPlan = data.filter === "trial" || data.filter === "paid" || data.filter === "free" || data.filter === "expiring";
    const batchSize = needsPlan ? 100 : STORES_PAGE;
    const soon = Date.now() + 7 * 24 * 3600 * 1000;

    const picked: { row: { id: string; name: string; active: boolean | null; created_at: string; owner_id: string }; plan: AdminStoreRow["plan"] }[] = [];
    let position = data.cursor;
    let scanned = 0;
    let nextCursor: number | null = null;
    while (picked.length < STORES_PAGE && scanned < STORES_SCAN_LIMIT) {
      let query = db.from("stores").select("id, name, active, created_at, owner_id").order("created_at", { ascending: false }).order("id", { ascending: false });
      if (data.filter === "active") query = query.eq("active", true);
      if (data.filter === "suspended") query = query.eq("active", false);
      if (searchParts.length > 0) query = query.or(searchParts.join(","));
      const batch = check(await query.range(position, position + batchSize - 1), "STORES_PAGE").data ?? [];
      if (batch.length === 0) break;

      const now = new Date().toISOString();
      const subs = rows(
        await loose.from("store_subscriptions").select("store_id, plan_code, ends_at, source, note").in("store_id", batch.map((r) => r.id)).eq("status", "active").lte("starts_at", now).gt("ends_at", now).order("ends_at", { ascending: false }),
        "PAGE_SUBSCRIPTIONS",
      );
      const planOf = new Map<string, AdminStoreRow["plan"]>();
      for (const r of subs) {
        const id = String(r["store_id"]);
        if (!planOf.has(id)) planOf.set(id, { code: String(r["plan_code"]), source: String(r["source"]), endsAt: String(r["ends_at"]), note: (r["note"] as string | null) ?? null });
      }
      let stopped = false;
      for (let i = 0; i < batch.length; i++) {
        const row = batch[i]!;
        const plan = planOf.get(row.id) ?? null;
        const keep =
          data.filter === "trial" ? plan?.source === "trial"
          : data.filter === "paid" ? plan?.source === "manual" || plan?.source === "stars"
          : data.filter === "free" ? !plan || plan.code === "free"
          : data.filter === "expiring" ? Boolean(plan) && new Date(plan!.endsAt).getTime() <= soon
          : true;
        if (keep) picked.push({ row, plan });
        if (picked.length === STORES_PAGE) {
          nextCursor = position + i + 1;
          stopped = true;
          break;
        }
      }
      scanned += batch.length;
      if (stopped) break;
      position += batch.length;
      if (batch.length < batchSize) break;
      nextCursor = position;
    }
    // Whether more exists is settled by the next request; an empty continuation simply ends the list.
    if (picked.length < STORES_PAGE && scanned < STORES_SCAN_LIMIT) nextCursor = null;

    const ownerKeys = [...new Set(picked.map((p) => p.row.owner_id))];
    const owners = ownerKeys.length ? check(await db.from("profiles").select("id, first_name, last_name, username").in("id", ownerKeys), "OWNERS").data ?? [] : [];
    const ownerName = new Map(owners.map((o) => [o.id, o.username ? `${personName(o.first_name, o.last_name)} (@${o.username})` : personName(o.first_name, o.last_name)]));
    const counts = await Promise.all(
      picked.map(async (p) => check(await db.from("customer_memberships").select("id", { count: "exact", head: true }).eq("store_id", p.row.id), "COUNT_STORE_CARDS").count ?? 0),
    );
    return {
      stores: picked.map((p, index) => ({
        id: p.row.id,
        name: p.row.name,
        active: Boolean(p.row.active),
        createdAt: p.row.created_at,
        owner: ownerName.get(p.row.owner_id) ?? "—",
        customers: counts[index] ?? 0,
        plan: p.plan,
      })),
      nextCursor,
    };
}
