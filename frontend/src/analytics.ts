declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
}

const id = import.meta.env.VITE_GA_ID as string | undefined;

/** Loads Google Analytics 4 once. No-op if no measurement id is configured. */
export function initAnalytics() {
  if (!id || id.includes("XXXX")) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id);
}

/** Custom GA4 event, e.g. track("add_transaction", { type: "expense" }). */
export function track(event: string, params: Record<string, unknown> = {}) {
  window.gtag?.("event", event, params);
}
