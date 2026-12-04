import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/BrandMark";
import { SplashScreen } from "@/components/SplashScreen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFellogramAuth } from "@/hooks/useFellogramAuth";
import { LegalLinks } from "@/components/LegalLinks";
import { getLocale, t } from "@/lib/i18n";
import { legalContent } from "@/lib/legal";
import { clearMerchantRef, readMerchantRef } from "@/lib/merchant-ref";
import { createStore, getMyStore } from "@/lib/store.functions";

export const Route = createFileRoute("/merchant/new")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Create your store — Fellogram" },
      {
        name: "description",
        content: "Set up your store and stamp-based loyalty program in under a minute.",
      },
      { property: "og:title", content: "Create your store — Fellogram" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Launch a Telegram loyalty program for your business.",
      },
    ],
  }),
  component: NewStore,
});

function NewStore() {
  const { state } = useFellogramAuth();
  const navigate = useNavigate();
  const submit = useServerFn(createStore);
  const loadStore = useServerFn(getMyStore);

  const [step, setStep] = useState(0);
  const [storeName, setStoreName] = useState("");
  const [description, setDescription] = useState("");
  const [programName, setProgramName] = useState("");
  const [stampsRequired, setStampsRequired] = useState(10);
  const [rewardName, setRewardName] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      submit({
        data: { storeName, description, programName, stampsRequired, rewardName, referredBy: readMerchantRef() },
      }),
    onSuccess: () => {
      clearMerchantRef();
      setStep(2);
    },
    onError: (e: Error) => {
      if (e.message.includes("STORE_ALREADY_EXISTS")) {
        toast.error(t("onboarding.alreadyOwner"));
        navigate({ to: "/merchant", replace: true });
        return;
      }
      if (e.message.includes("RATE_LIMITED")) toast.error(t("onboarding.error.tooMany"));
      else if (e.message.includes("STORE_NAME_REQUIRED") || e.message.includes("REWARD_NAME_REQUIRED")) toast.error(t("onboarding.hint.min2"));
      else if (/fetch|network|load failed/i.test(e.message)) toast.error(t("onboarding.error.network"));
      else toast.error(t("common.error"));
    },
  });

  // One store per owner: someone who already has a store belongs on its dashboard, not here.
  const { data: existing } = useQuery({
    queryKey: ["my-store"],
    queryFn: () => loadStore(),
    enabled: state === "ready",
  });
  useEffect(() => {
    if (existing && step !== 2) navigate({ to: "/merchant", replace: true });
  }, [existing, step, navigate]);

  if (state !== "ready") return <SplashScreen />;

  return (
    <main className="min-h-[100dvh] pb-14">
      <AppHeader subtitle={t("onboarding.step", { current: step + 1, total: 3 })} />

      <section className="app-shell">
        <div className="mb-6 grid grid-cols-3 gap-1.5" aria-label={t("onboarding.step", { current: step + 1, total: 3 })}>
          {[0, 1, 2].map((index) => <div key={index} className={`h-1.5 rounded-full transition-colors duration-300 ${index <= step ? "bg-primary" : "bg-secondary"}`} />)}
        </div>
        {step === 0 && (
          <div className="animate-arrive rounded-lg border border-border bg-card p-5 shadow-[var(--shadow-card)]">
            <h1 className="text-xl font-bold">{t("onboarding.store.title")}</h1>
            <p className="mb-4 text-sm text-muted-foreground">{t("onboarding.store.subtitle")}</p>

            <Label htmlFor="storeName">{t("onboarding.store.name")}</Label>
            <Input
              id="storeName"
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              placeholder={t("onboarding.store.namePlaceholder")}
              className="mt-1"
            />
            {storeName.trim().length < 2 && <p className="mt-1 mb-3 text-xs text-muted-foreground">{t("onboarding.hint.min2")}</p>}
            {storeName.trim().length >= 2 && <div className="mb-4" />}

            <Label htmlFor="storeDescription">{t("onboarding.store.description")}</Label>
            <Input
              id="storeDescription"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="mt-1"
            />

            <Button
              className="touch-action mt-6 h-12 w-full"
              disabled={storeName.trim().length < 2}
              onClick={() => setStep(1)}
            >
              {t("onboarding.next")}
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="animate-arrive rounded-lg border border-border bg-card p-5 shadow-[var(--shadow-card)]">
            <h1 className="text-xl font-bold">{t("onboarding.program.title")}</h1>
            <p className="mb-4 text-sm text-muted-foreground">{t("onboarding.program.subtitle")}</p>

            <Label htmlFor="programName">{t("onboarding.program.name")}</Label>
            <Input
              id="programName"
              value={programName}
              onChange={(event) => setProgramName(event.target.value)}
              placeholder={t("onboarding.program.namePlaceholder")}
              className="mt-1 mb-4"
            />

            <Label htmlFor="stamps">{t("onboarding.program.stamps")}</Label>
            <Input
              id="stamps"
              type="number"
              min={1}
              max={100}
              value={stampsRequired}
              onChange={(event) => setStampsRequired(Number(event.target.value))}
              className="mt-1 mb-4"
            />

            <Label htmlFor="rewardName">{t("onboarding.program.reward")}</Label>
            <Input
              id="rewardName"
              value={rewardName}
              onChange={(event) => setRewardName(event.target.value)}
              placeholder={t("onboarding.program.rewardPlaceholder")}
              className="mt-1"
            />
            {rewardName.trim().length < 2 && <p className="mt-1 text-xs text-muted-foreground">{t("onboarding.hint.min2")}</p>}

            <div className="mt-4 rounded-md bg-secondary p-3 text-center text-sm font-semibold text-secondary-foreground">
              {t("onboarding.preview", {
                count: stampsRequired,
                reward: rewardName || t("onboarding.program.rewardPlaceholder"),
              })}
            </div>

            <p className="mt-5 text-center text-xs text-muted-foreground">{legalContent(getLocale()).agreeStore}</p>
            <LegalLinks className="justify-center" />

            <Button
              className="touch-action mt-1 h-12 w-full"
              disabled={rewardName.trim().length < 2 || mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? t("onboarding.creating") : t("onboarding.create")}
            </Button>
            <Button
              variant="ghost"
              className="touch-action mt-2 w-full"
              onClick={() => setStep(0)}
              disabled={mutation.isPending}
            >
              {t("onboarding.back")}
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="brand-surface animate-arrive rounded-lg p-8 text-center shadow-[var(--shadow-float)]">
            <p className="mb-4 font-display text-3xl font-bold">{t("app.name")}</p>
            <h1 className="text-xl font-bold">{t("onboarding.done.title")}</h1>
            <p className="mt-2 text-sm opacity-90">{t("onboarding.done.body")}</p>
            <Button
              variant="secondary"
              className="touch-action mt-6 h-12 w-full"
              onClick={() => navigate({ to: "/merchant", replace: true })}
            >
              {t("onboarding.goToDashboard")}
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
