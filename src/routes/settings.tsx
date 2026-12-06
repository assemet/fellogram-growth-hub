import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { DeleteAccountSection, LeaveTeamRow } from "@/components/AccountDangerZone";
import { AppHeader } from "@/components/BrandMark";
import { BottomNav } from "@/components/BottomNav";
import { LanguagePicker } from "@/components/LanguageControls";
import { LegalLinks } from "@/components/LegalLinks";
import { QueryError } from "@/components/QueryError";
import { SettingsCard } from "@/components/SettingsCard";
import { StartStoreCard } from "@/components/StartStoreCard";
import { SegmentedControl } from "@/components/SegmentedControl";
import { SplashScreen } from "@/components/SplashScreen";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { amIAdmin } from "@/lib/admin.functions";
import { useFellogramAuth } from "@/hooks/useFellogramAuth";
import { useMyContext } from "@/hooks/useMyContext";
import { useNotifications } from "@/hooks/useNotifications";
import { t } from "@/lib/i18n";
import {
  readAppearance,
  readBool,
  readPalette,
  readSurface,
  readTextSize,
  setAppearance,
  setPalette,
  setSurface,
  setTextSize,
  writeBool,
  type Appearance,
  type BoolPref,
  PALETTES,
  type Palette,
  type Surface,
  type TextSize,
} from "@/lib/prefs";

/** [page tint, action color] for the little round previews. */
const SWATCHES: Record<Palette, [string, string]> = {
  classic: ["#f5f3f0", "#3a3835"],
  sage: ["#ebf6ed", "#3f5a45"],
  ocean: ["#e9f4fc", "#3a5668"],
  rose: ["#fcefee", "#6b4347"],
  graphite: ["#f2f2f2", "#3c3c3c"],
};

export const Route = createFileRoute("/settings")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Settings — Fellogram" },
      { name: "description", content: "Language, appearance and notifications." },
      { property: "og:title", content: "Settings — Fellogram" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const BOT = String(import.meta.env["VITE_TELEGRAM_BOT_USERNAME"] ?? "fellogram_bot").replace(/^@/, "").trim();

function SwitchRow({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <span className="min-w-0 text-sm font-medium">{label}</span>
      <Switch checked={checked} disabled={disabled ?? false} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

function SettingsPage() {
  const { state } = useFellogramAuth();
  const { data: context, error, refetch } = useMyContext(state === "ready");
  const checkAdmin = useServerFn(amIAdmin);
  const { data: adminCheck } = useQuery({ queryKey: ["am-i-admin"], queryFn: () => checkAdmin(), enabled: state === "ready", retry: false, staleTime: 300_000 });
  const { data: notifications, needsStart, enableMutation, disableMutation } = useNotifications();

  const [appearance, setAppearanceState] = useState<Appearance>(readAppearance);
  const [textSize, setTextSizeState] = useState<TextSize>(readTextSize);
  const [palette, setPaletteState] = useState<Palette>(readPalette);
  const [surface, setSurfaceState] = useState<Surface>(readSurface);
  const [prefs, setPrefs] = useState<Record<BoolPref, boolean>>(() => ({
    autoStamp: readBool("autoStamp"),
    sound: readBool("sound"),
    vibration: readBool("vibration"),
  }));

  if (error) return <QueryError error={error} onRetry={() => refetch()} />;
  if (state !== "ready" || !context) return <SplashScreen />;

  const isOwner = Boolean(context.ownedStoreId);
  const isTeam = isOwner || Boolean(context.staffStoreId);
  const bot = notifications?.bot ?? BOT;

  const togglePref = (pref: BoolPref, value: boolean) => {
    writeBool(pref, value);
    setPrefs((current) => ({ ...current, [pref]: value }));
  };

  return (
    <main className="min-h-screen pb-14">
      <AppHeader />

      <section className="app-shell space-y-4">
        <h1 className="text-xl font-bold">{t("settings.title")}</h1>

        {!isOwner && <StartStoreCard />}

        {adminCheck?.admin && (
          <Link to="/admin" className="flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-semibold">
            لوحة الإدارة
          </Link>
        )}

        <SettingsCard title={t("settings.language")}>
          <LanguagePicker />
        </SettingsCard>

        <SettingsCard title={t("settings.appearance")} description={t("settings.appearance.hint")}>
          <SegmentedControl<Appearance>
            label={t("settings.appearance")}
            value={appearance}
            onChange={(next) => {
              setAppearanceState(next);
              setAppearance(next);
            }}
            options={[
              { value: "auto", label: t("settings.appearance.auto") },
              { value: "light", label: t("settings.appearance.light") },
              { value: "dark", label: t("settings.appearance.dark") },
            ]}
          />
          <div>
            <p className="mb-2 text-sm font-medium" id="palette-label">{t("settings.palette")}</p>
            <div role="radiogroup" aria-labelledby="palette-label" className="flex flex-wrap gap-3">
              {PALETTES.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={palette === name}
                  onClick={() => {
                    setPaletteState(name);
                    setPalette(name);
                  }}
                  className="flex min-h-11 min-w-14 flex-col items-center gap-1.5 rounded-lg px-1 py-1 text-xs"
                >
                  <span
                    aria-hidden
                    className={`relative block h-9 w-9 overflow-hidden rounded-full border border-input ${palette === name ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : ""}`}
                    style={{ background: `linear-gradient(135deg, ${SWATCHES[name][0]} 50%, ${SWATCHES[name][1]} 50%)` }}
                  />
                  <span className={palette === name ? "font-semibold" : "text-muted-foreground"}>{t(`settings.palette.${name}`)}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">{t("settings.surface")}</p>
            <SegmentedControl<Surface>
              label={t("settings.surface")}
              value={surface}
              onChange={(next) => {
                setSurfaceState(next);
                setSurface(next);
              }}
              options={[
                { value: "solid", label: t("settings.surface.solid") },
                { value: "glass", label: t("settings.surface.glass") },
              ]}
            />
            <p className="mt-2 text-xs text-muted-foreground">{t("settings.surface.hint")}</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">{t("settings.textSize")}</p>
            <SegmentedControl<TextSize>
              label={t("settings.textSize")}
              value={textSize}
              onChange={(next) => {
                setTextSizeState(next);
                setTextSize(next);
              }}
              options={[
                { value: "normal", label: t("settings.textSize.normal") },
                { value: "large", label: t("settings.textSize.large") },
              ]}
            />
          </div>
        </SettingsCard>

        {notifications?.supported && (
          <SettingsCard title={t("settings.notifications")} description={t("settings.notifications.hint")}>
            <SwitchRow
              label={t("settings.notifications")}
              checked={notifications.enabled}
              disabled={enableMutation.isPending || disableMutation.isPending}
              onChange={(next) => (next ? enableMutation.mutate() : disableMutation.mutate())}
            />
            {needsStart && (
              <div className="space-y-2">
                <p role="alert" className="rounded-md bg-muted px-3 py-2 text-xs font-semibold">
                  {t("notify.blocked")}
                </p>
                <Button asChild variant="outline" className="touch-action h-11 w-full font-semibold">
                  <a href={`https://t.me/${bot}`}>{t("notify.openBot")}</a>
                </Button>
              </div>
            )}
          </SettingsCard>
        )}

        {isTeam && (
          <SettingsCard title={t("settings.cashier")} description={t("settings.cashier.hint")}>
            <SwitchRow label={t("cashier.autoStamp")} checked={prefs.autoStamp} onChange={(next) => togglePref("autoStamp", next)} />
            <SwitchRow label={t("settings.sound")} checked={prefs.sound} onChange={(next) => togglePref("sound", next)} />
            <SwitchRow label={t("settings.vibration")} checked={prefs.vibration} onChange={(next) => togglePref("vibration", next)} />
            {!isOwner && context.staffStoreName && <LeaveTeamRow storeName={context.staffStoreName} />}
          </SettingsCard>
        )}

        <SettingsCard title={t("settings.data")}>
          <p className="text-sm font-semibold text-destructive">{t("settings.delete.title")}</p>
          <DeleteAccountSection isOwner={isOwner} />
        </SettingsCard>

        <SettingsCard title={t("settings.about")}>
          <div>
            <p className="font-display text-lg font-bold">{t("app.name")}</p>
            <p className="text-xs text-muted-foreground">{t("app.tagline")}</p>
          </div>
          <Button asChild variant="outline" className="touch-action h-11 w-full font-semibold">
            <Link to="/faq">{t("faq.open")}</Link>
          </Button>
          <Button asChild variant="outline" className="touch-action h-11 w-full font-semibold">
            <a href={`https://t.me/${bot}`}>{t("notify.openBot")}</a>
          </Button>
          <LegalLinks className="-mb-2 justify-center" />
        </SettingsCard>
      </section>

      <BottomNav current="settings" />
    </main>
  );
}
