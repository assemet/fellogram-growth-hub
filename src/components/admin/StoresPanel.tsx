import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { StorePlan } from "@/components/admin/BillingPanels";
import { SettingsCard } from "@/components/SettingsCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminSetStoreActive, adminStoresPage, STORE_FILTERS, type AdminBilling, type AdminStoreRow, type StoreFilter } from "@/lib/admin.functions";

/** Platform owner only, so deliberately not translated (like the rest of /admin). */
const dateFormat = new Intl.DateTimeFormat("ar", { dateStyle: "medium" });

const FILTER_LABELS: Record<StoreFilter, string> = {
  all: "كل المحلات",
  active: "الفعّالة",
  suspended: "الموقوفة",
  trial: "في التجربة",
  paid: "بباقة مدفوعة",
  free: "بلا باقة (مجانية)",
  expiring: "تنتهي خلال 7 أيام",
};
const SOURCE_LABELS: Record<string, string> = { trial: "تجربة", manual: "يدوي", stars: "نجوم", gift: "هدية", referral: "إحالة" };

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function planBadge(store: AdminStoreRow, planNames: Map<string, string>): string {
  if (!store.plan) return "مجاني";
  return `${planNames.get(store.plan.code) ?? store.plan.code} · ${SOURCE_LABELS[store.plan.source] ?? store.plan.source}`;
}

function StoreItem({ store, billing, planNames, open, onToggleOpen }: { store: AdminStoreRow; billing: AdminBilling | undefined; planNames: Map<string, string>; open: boolean; onToggleOpen: () => void }) {
  const queryClient = useQueryClient();
  const setActive = useServerFn(adminSetStoreActive);
  const [confirming, setConfirming] = useState(false);
  const toggle = useMutation({
    mutationFn: (active: boolean) => setActive({ data: { storeId: store.id, active } }),
    onSuccess: () => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-stores"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
    },
  });
  const current = store.plan ? { storeId: store.id, planCode: store.plan.code, endsAt: store.plan.endsAt, source: store.plan.source, note: store.plan.note } : undefined;
  return (
    <li className="py-1">
      <button type="button" aria-expanded={open} onClick={onToggleOpen} className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-start">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {store.name}
            {!store.active && <span className="ms-2 rounded bg-destructive px-1.5 py-0.5 text-xs font-bold text-destructive-foreground">موقوف</span>}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{store.owner}</span>
        </span>
        <span className="shrink-0 text-end">
          <span className="block text-xs font-semibold">{planBadge(store, planNames)}</span>
          <span className="block text-xs text-muted-foreground">{store.customers.toLocaleString("en")} عميل</span>
        </span>
      </button>
      {open && (
        <div className="mb-2 space-y-2 rounded-md border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">
            أُنشئ {dateFormat.format(new Date(store.createdAt))}
            {store.plan ? ` · الباقة حتى ${dateFormat.format(new Date(store.plan.endsAt))}` : ""}
          </p>
          {store.active ? (
            <Link to="/join/$storeId" params={{ storeId: store.id }} className="inline-flex min-h-11 items-center text-xs font-semibold underline underline-offset-4">
              عرض صفحة المتجر وبطاقته
            </Link>
          ) : (
            <p className="text-xs text-muted-foreground">الصفحة لا تُفتح وهو موقوف، فعّله مؤقتاً لمعاينتها.</p>
          )}
          {billing && <StorePlan storeId={store.id} billing={billing} current={current} />}
          {toggle.isError && <p role="alert" className="text-sm text-destructive">تعذّر التنفيذ: {String((toggle.error as Error).message)}</p>}
          {store.active ? (
            confirming ? (
              <div className="flex gap-2">
                <Button type="button" variant="destructive" disabled={toggle.isPending} className="h-11 flex-1" onClick={() => toggle.mutate(false)}>
                  تأكيد الإيقاف
                </Button>
                <Button type="button" variant="outline" className="h-11" onClick={() => setConfirming(false)}>
                  إلغاء
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setConfirming(true)}>
                إيقاف المتجر
              </Button>
            )
          ) : (
            <Button type="button" disabled={toggle.isPending} className="h-11 w-full" onClick={() => toggle.mutate(true)}>
              تفعيل المتجر
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The store list: search, filters, one compact row per store and "show more" instead of one endless card per store. */
export function StoresPanel({ billing }: { billing: AdminBilling | undefined }) {
  const load = useServerFn(adminStoresPage);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StoreFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounced(search.trim(), 350);
  const query = useInfiniteQuery({
    queryKey: ["admin-stores", q, filter],
    queryFn: ({ pageParam }) => load({ data: { q, filter, cursor: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
  });
  const stores = query.data?.pages.flatMap((page) => page.stores) ?? [];
  const planNames = new Map((billing?.plans ?? []).map((p) => [p.code, p.name]));
  return (
    <SettingsCard title="المحلات" description="ابحث باسم المحل أو صاحبه أو معرّف المحل، أو صفِّ حسب الحالة والباقة. الإيقاف يخفي المتجر عن العملاء ويبقى مرئياً لصاحبه.">
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث…" aria-label="بحث" className="h-11" />
      <select className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={filter} onChange={(e) => { setFilter(e.target.value as StoreFilter); setOpenId(null); }} aria-label="التصفية">
        {STORE_FILTERS.map((f) => (
          <option key={f} value={f}>{FILTER_LABELS[f]}</option>
        ))}
      </select>
      {query.isError && <p role="alert" className="text-sm text-destructive">{String((query.error as Error).message)}</p>}
      <ul className="divide-y divide-border">
        {stores.map((store) => (
          <StoreItem key={store.id} store={store} billing={billing} planNames={planNames} open={openId === store.id} onToggleOpen={() => setOpenId(openId === store.id ? null : store.id)} />
        ))}
      </ul>
      {query.isSuccess && stores.length === 0 && <p className="text-sm text-muted-foreground">لا توجد محلات مطابقة.</p>}
      {(query.isLoading || query.isFetchingNextPage) && <p className="text-sm text-muted-foreground">جارٍ التحميل…</p>}
      {query.hasNextPage && !query.isFetchingNextPage && (
        <Button type="button" variant="outline" className="h-11 w-full" onClick={() => void query.fetchNextPage()}>
          عرض المزيد
        </Button>
      )}
    </SettingsCard>
  );
}
