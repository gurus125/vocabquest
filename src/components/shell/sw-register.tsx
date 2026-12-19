"use client";

import { useEffect } from "react";

/** Registers the service worker and reports notification opens / installs. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("src") === "push") {
      void fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "notification_opened" }) }).catch(() => undefined);
      url.searchParams.delete("src");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    const onInstalled = () => {
      void fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "app_installed" }) }).catch(() => undefined);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);
  return null;
}

/**
 * On log out: drop cached signed-in pages and the downloaded review pack (it
 * contains the user's words). Unsynced answers stay queued; they only sync
 * for the account that owns them.
 */
export function clearUserCache() {
  navigator.serviceWorker?.controller?.postMessage("clear-user-cache");
  try {
    localStorage.removeItem("vq-offline-pack-v1");
  } catch {
    /* storage unavailable */
  }
}
