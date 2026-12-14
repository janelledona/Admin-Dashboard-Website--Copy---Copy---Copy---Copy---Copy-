import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "sari-smart:chunk-reload-ts";
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

/**
 * Detects browser errors thrown when a previously open tab tries to load a
 * Vite code-split chunk whose filename changed in a newer Vercel deployment.
 */
export function isChunkLoadError(err: unknown): boolean {
  const message =
    typeof err === "string"
      ? err
      : err && typeof err === "object" && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("failed to fetch dynamically imported module") ||
    lower.includes("error loading dynamically imported module") ||
    lower.includes("importing a module script failed") ||
    lower.includes("loading chunk") ||
    lower.includes("chunkloaderror")
  );
}

/**
 * Reloads the page at most once per cooldown window so stale tabs seamlessly
 * fetch the latest asset manifest without risking an infinite reload loop.
 */
export function reloadOnceForChunkError(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }

  try {
    const prev = Number(window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || "0");
    const now = Date.now();
    if (Number.isFinite(prev) && now - prev < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Proceed cleanly even if sessionStorage is restricted.
  }

  window.location.reload();
  return true;
}

/**
 * Drop-in replacement for React.lazy that automatically reloads once if a
 * dynamically imported chunk is missing after a fresh deployment.
 */
export function lazyWithReload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      if (isChunkLoadError(err) && reloadOnceForChunkError()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
