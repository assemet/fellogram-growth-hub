import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { AppHeader } from "@/components/BrandMark";
import { BackLink } from "@/components/BackLink";
import { QueryError } from "@/components/QueryError";
import { SettingsCard } from "@/components/SettingsCard";
import { SplashScreen } from "@/components/SplashScreen";
import { Button } from "@/components/ui/button";
import { useFellogramAuth } from "@/hooks/useFellogramAuth";
import { ExistingTrialCard, PlansCard, ReferralsCard, SettingsPanel, StarsCard } from "@/components/admin/BillingPanels";
import { StoresPanel } from "@/components/admin/StoresPanel";
import { adminBilling, adminOverview } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({ meta: [{ title: "Fellogram" }, { name: "robots", content: "noindex" }] }),
  component: AdminPage,
});

/** Platform owner page. Deliberately not translated: only the owner ever sees it. */
const dateFormat = new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" });

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <p className="text-2xl font-bold tabular-nums">{value.toLocaleString("en")}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

const TABS = [
  { key: "overview", label: "نظرة عامة" },
  { key: "stores", label: "المحلات" },
  { key: "plans", label: "الباقات" },
  { key: "settings", label: "الإعدادات" },
  { key: "referrals", label: "الإحالات" },
  { key: "stars", label: "النجوم" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function initialTab(): TabKey {
  const hash = typeof window === "undefined" ? "" : window.location.hash.replace("#", "");
  return TABS.find((tab) => tab.key === hash)?.key ?? "overview";
}

function AdminPage() {
  const { state } = useFellogramAuth();
  const load = useServerFn(adminOverview);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const pick = (next: TabKey) => {
    setTab(next);
    window.history.replaceState(null, "", `#${next}`);
  };
  const { data, error, refetch } = useQuery({ queryKey: ["admin-overview"], queryFn: () => load(), enabled: state === "ready", retry: false });
  const loadBilling = useServerFn(adminBilling);
  const billingQuery = useQuery({ queryKey: ["admin-billing"], queryFn: () => loadBilling(), enabled: state === "ready" && !error, retry: false });
  const billing = billingQuery.data;

  if (error) {
    // Anyone who is not the owner gets the same answer as for a page that does not exist.
    if (String((error as { message?: unknown }).message ?? "").includes("NOT_FOUND")) {
      return (
        <main className="min-h-[100dvh]">
          <AppHeader />
          <section className="app-shell">
            <p className="py-16 text-center text-sm text-muted-foreground">404</p>
          </section>
        </main>
      );
    }
    return <QueryError error={error} onRetry={() => refetch()} />;
  }
  if (state !== "ready" || !data) return <SplashScreen />;

  const { totals } = data;
  return (
    <main className="min-h-screen pb-14">
      <AppHeader />
      <section className="app-shell space-y-4">
        <BackLink to="/settings">الإعدادات</BackLink>
        <div role="tablist" aria-label="أقسام لوحة الإدارة" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => pick(item.key)}
              className={`touch-action min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${tab === item.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {billingQuery.isError && tab !== "overview" && tab !== "stores" && (
          <SettingsCard title="الباقات" description="تعذّر تحميل الباقات. إن لم تُنفّذ ملف SQL الخاص بـ part96 في Supabase فنفّذه أولاً.">
            <p dir="ltr" className="text-xs text-muted-foreground">{String((billingQuery.error as Error).message)}</p>
          </SettingsCard>
        )}

        {tab === "overview" && (
          <>
            <SettingsCard title="نظرة عامة" description="للقراءة فقط، من قاعدة البيانات مباشرة.">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="المتاجر" value={totals.stores} />
                <Stat label="المتاجر الفعّالة" value={totals.activeStores} />
                <Stat label="المستخدمون" value={totals.users} />
                <Stat label="البطاقات" value={totals.cards} />
                <Stat label="زاروا آخر 7 أيام" value={totals.visitedLast7Days} />
                <Stat label="مستخدمون جدد (7 أيام)" value={totals.newUsersLast7Days} />
                <Stat label="متاجر جديدة (7 أيام)" value={totals.newStoresLast7Days} />
              </div>
            </SettingsCard>
            <SettingsCard title="أحدث المستخدمين" description="آخر 20 مستخدمًا.">
              <ul className="-my-3 divide-y divide-border">
                {data.users.map((user) => (
                  <li key={user.id} className="py-3">
                    <p className="text-sm font-semibold">
                      {user.name}
                      {user.username && <span dir="ltr" className="ms-2 text-xs font-normal text-muted-foreground">@{user.username}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {user.language ?? "—"} · {dateFormat.format(new Date(user.createdAt))}
                    </p>
                  </li>
                ))}
              </ul>
            </SettingsCard>
          </>
        )}

        {tab === "stores" && <StoresPanel billing={billing} />}
        {tab === "plans" && billing && <PlansCard billing={billing} onSaved={() => void billingQuery.refetch()} />}
        {tab === "settings" && billing && (
          <>
            <SettingsPanel key={JSON.stringify(billing.settings)} settings={billing.settings} plans={billing.plans} onSaved={() => void billingQuery.refetch()} />
            <ExistingTrialCard settings={billing.settings} />
          </>
        )}
        {tab === "referrals" && billing && <ReferralsCard />}
        {tab === "stars" && billing && <StarsCard />}
      </section>
    </main>
  );
}
