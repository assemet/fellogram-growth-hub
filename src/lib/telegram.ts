import { APPEARANCE_EVENT, applyPalette, applySurface, readAppearance, readPalette, readSurface, type Palette } from "@/lib/prefs";
/**
 * Browser-side Telegram Mini App helpers. The raw initData string is only ever
 * forwarded to the server, which validates it with HMAC before trusting it.
 */

type TelegramWebApp = {
  initData?: string;
  platform?: string;
  initDataUnsafe?: { start_param?: string; user?: { language_code?: string } };
  ready?: () => void;
  expand?: () => void;
  colorScheme?: "light" | "dark";
  onEvent?: (event: string, callback: () => void) => void;
  offEvent?: (event: string, callback: () => void) => void;
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, callback?: (status: "paid" | "cancelled" | "failed" | "pending") => void) => void;
  openLink?: (url: string, options?: { try_browser?: string; try_instant_view?: boolean }) => void;
  showScanQrPopup?: (params: { text?: string }, callback?: (text: string) => boolean | void) => void;
  closeScanQrPopup?: () => void;
  setHeaderColor?: (color: string) => void;
  requestWriteAccess?: (callback?: (granted: boolean) => void) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
  HapticFeedback?: { notificationOccurred?: (type: "success" | "error" | "warning") => void };
};

function webApp(): TelegramWebApp | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
}

export function initTelegram() {
  const app = webApp();
  app?.ready?.();
  app?.expand?.();
  try {
    // Let Telegram's own header and overscroll area blend into the app instead of a separate strip.
    app?.setHeaderColor?.("secondary_bg_color");
    app?.setBackgroundColor?.("secondary_bg_color");
  } catch {
    /* older Telegram clients do not support these */
  }
}

let backHandler: (() => void) | null = null;

/** Telegram's native Back button: pass a handler to show it, null to hide it. */
export function setTelegramBackButton(handler: (() => void) | null) {
  const button = webApp()?.BackButton;
  if (!button) return;
  try {
    if (backHandler) button.offClick(backHandler);
    backHandler = handler;
    if (handler) {
      button.onClick(handler);
      button.show();
    } else {
      button.hide();
    }
  } catch {
    /* Back button needs Telegram 6.1+; screens still have their own "back" links */
  }
}

/** Page background of each palette (light, dark), so Telegram's header and overscroll area match. */
const PALETTE_CHROME: Record<Exclude<Palette, "classic">, [string, string]> = {
  sage: ["#ebf6ed", "#09120b"],
  ocean: ["#e9f4fc", "#071117"],
  rose: ["#fcefee", "#170c0b"],
  graphite: ["#f2f2f2", "#0f0f0f"],
};

/** Keep the app in sync with Telegram's live appearance, or the device preference outside Telegram. */
export function watchTelegramTheme() {
  if (typeof window === "undefined") return () => {};
  const app = webApp();
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const sync = () => {
    const appearance = readAppearance();
    const palette = readPalette();
    applyPalette(palette);
    applySurface(readSurface());
    if (appearance === "auto") {
      // Follow Telegram: its colorScheme, and (on the default palette only) its own surface colors.
      root.classList.toggle("dark", app?.colorScheme === "dark" || (!app?.colorScheme && media.matches));
      root.classList.toggle(
        "telegram-theme",
        palette === "classic" && Boolean(app && getComputedStyle(root).getPropertyValue("--tg-theme-bg-color").trim()),
      );
    } else {
      // A chosen look must not be overridden by Telegram's colors, so use our own palette only.
      root.classList.toggle("dark", appearance === "dark");
      root.classList.remove("telegram-theme");
    }
    try {
      // Keep Telegram's own header and overscroll area matching whatever the app now looks like.
      const dark = root.classList.contains("dark");
      const chrome =
        palette !== "classic"
          ? PALETTE_CHROME[palette][dark ? 1 : 0]
          : appearance === "auto"
            ? "secondary_bg_color"
            : dark
              ? "#0e0d0b"
              : "#f5f3f0";
      app?.setHeaderColor?.(chrome);
      app?.setBackgroundColor?.(chrome);
    } catch {
      /* older Telegram clients do not support custom header colors */
    }
  };
  sync();
  app?.onEvent?.("themeChanged", sync);
  media.addEventListener("change", sync);
  window.addEventListener(APPEARANCE_EVENT, sync);
  return () => {
    app?.offEvent?.("themeChanged", sync);
    media.removeEventListener("change", sync);
    window.removeEventListener(APPEARANCE_EVENT, sync);
  };
}

const INIT_DATA_KEY = "fellogram.tgInitData";

/** Signed launch data: from the WebApp SDK, or Telegram's launch URL hash as a fallback. */
export function getInitData(): string {
  const fromApp = webApp()?.initData;
  if (fromApp) return fromApp;
  if (typeof window === "undefined") return "";
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData");
  if (fromHash) {
    window.sessionStorage.setItem(INIT_DATA_KEY, fromHash);
    return fromHash;
  }
  return window.sessionStorage.getItem(INIT_DATA_KEY) ?? "";
}

/** Unverified Telegram user id — only used to detect a stale session, never for identity. */
export function getUnsafeTelegramUserId(): number | null {
  const fromApp = (webApp()?.initDataUnsafe?.user as { id?: number } | undefined)?.id;
  if (typeof fromApp === "number") return fromApp;
  const raw = getInitData();
  if (!raw) return null;
  try {
    const user = JSON.parse(new URLSearchParams(raw).get("user") ?? "null") as { id?: number } | null;
    return typeof user?.id === "number" ? user.id : null;
  } catch {
    return null;
  }
}

export function getTelegramLanguage(): string | null {
  return webApp()?.initDataUnsafe?.user?.language_code ?? null;
}

/** Deep-link payload: staff invite code, store join code or referral code. */
export function getStartParam(): string | null {
  const fromTelegram = webApp()?.initDataUnsafe?.start_param;
  if (fromTelegram) return fromTelegram;
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  return params.get("startapp") ?? params.get("start") ?? null;
}

const PENDING_KEY = "fellogram.pendingStartParam";

let startParamRemembered = false;

export function rememberStartParam() {
  if (startParamRemembered) return;
  startParamRemembered = true;
  const value = getStartParam();
  if (value && typeof window !== "undefined") {
    window.localStorage.setItem(PENDING_KEY, value);
  }
}

export function readPendingStartParam(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(PENDING_KEY);
}

export function clearPendingStartParam() {
  if (typeof window !== "undefined") window.localStorage.removeItem(PENDING_KEY);
}

/** Opens Telegram's share sheet for a link, falling back to a new tab outside Telegram. */
export function shareViaTelegram(link: string, text: string) {
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  const app = webApp();
  if (app?.openTelegramLink) app.openTelegramLink(url);
  else if (typeof window !== "undefined") window.open(url, "_blank", "noopener");
}

/**
 * Telegram's built-in QR scanner. Returns false when unavailable (older clients, plain browser).
 * `onText` returns true to close the scanner, false to keep scanning.
 */
export function openTelegramQrScanner(promptText: string, onText: (text: string) => boolean): boolean {
  const app = webApp();
  if (!app?.showScanQrPopup) return false;
  try {
    app.showScanQrPopup({ text: promptText }, (text) => {
      const done = onText(text);
      if (done) app.closeScanQrPopup?.();
      return done;
    });
    return true;
  } catch {
    return false;
  }
}

/** Native haptic pulse inside Telegram; silently does nothing elsewhere. */
export function telegramHaptic(kind: "success" | "error" | "warning") {
  try {
    webApp()?.HapticFeedback?.notificationOccurred?.(kind);
  } catch {
    /* haptics are best-effort */
  }
}

/**
 * Native Telegram prompt: "allow this bot to message you". Resolves true/false, or null when this
 * Telegram client cannot show it (the server then finds out by trying to deliver a message).
 */
export function requestTelegramWriteAccess(): Promise<boolean | null> {
  const app = webApp();
  if (!app?.requestWriteAccess) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 60_000);
    try {
      app.requestWriteAccess!((granted) => {
        clearTimeout(timer);
        resolve(Boolean(granted));
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/** Opens an external page the right way: t.me links inside Telegram, other links in the in-app browser. */
/** True inside Telegram's phone apps, whose embedded browser cannot print or save files. */
export function isTelegramPhone(): boolean {
  const platform = String(webApp()?.platform ?? "").toLowerCase();
  return platform === "android" || platform === "android_x" || platform === "ios";
}

/** True when the page runs inside any Telegram client. Its embedded browser cannot open mailto: or sms: links ("unknown URL scheme"). */
export function isInsideTelegram(): boolean {
  const platform = String(webApp()?.platform ?? "").toLowerCase();
  return platform !== "" && platform !== "unknown";
}

/** Opens a page in the phone's own browser (Chrome / Safari) when Telegram allows it: that is where printing and saving work. */
export function openInPhoneBrowser(url: string): void {
  const app = webApp();
  if (app?.openLink) {
    const platform = String(app.platform ?? "").toLowerCase();
    app.openLink(url, { try_browser: platform === "ios" ? "safari" : "chrome" });
  } else window.open(url, "_blank", "noopener,noreferrer");
}

export function openExternalLink(url: string): void {
  const app = webApp();
  if (/^https:\/\/t\.me\//i.test(url) && app?.openTelegramLink) app.openTelegramLink(url);
  else if (app?.openLink) app.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** Opens a Telegram payment sheet. Outside Telegram (or in an old client) there is no sheet, so it reports "unsupported". */
export function openInvoice(url: string, onDone: (status: "paid" | "cancelled" | "failed" | "pending" | "unsupported") => void): void {
  const app = webApp();
  if (app?.openInvoice) app.openInvoice(url, onDone);
  else onDone("unsupported");
}
