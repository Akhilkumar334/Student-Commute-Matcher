interface CacheEntry<T> {
  data: T;
  etag?: string;
  cachedAt: number;
  freshUntil: number;
  staleUntil: number;
  tags: string[];
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
let currentScope = "anon";

const STORAGE_PREFIX = "cx_swr_v1:";
const GEOCODE_STORAGE_KEY = "cx_geocode_cache_v1";
const GEOCODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GEOCODE_MAX_ENTRIES = 100;

export function setCacheScope(scope: string): void {
  const next = scope || "anon";
  if (next !== currentScope) {
    memoryCache.clear();
    inFlight.clear();
    currentScope = next;
  }
}

export function clearAllApiCache(): void {
  memoryCache.clear();
  inFlight.clear();
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage quota/access errors
  }
}

function scopedKey(key: string): string {
  return `${STORAGE_PREFIX}${currentScope}:${key}`;
}

function readEntry<T>(key: string): CacheEntry<T> | null {
  const sKey = scopedKey(key);
  const mem = memoryCache.get(sKey) as CacheEntry<T> | undefined;
  if (mem) return mem;
  try {
    const raw = window.sessionStorage.getItem(sKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    memoryCache.set(sKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeEntry<T>(key: string, entry: CacheEntry<T>): void {
  const sKey = scopedKey(key);
  memoryCache.set(sKey, entry);
  try {
    window.sessionStorage.setItem(sKey, JSON.stringify(entry));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function invalidateCacheTags(tags: string[]): void {
  if (tags.length === 0) return;
  const tagSet = new Set(tags);
  for (const [sKey, entry] of memoryCache.entries()) {
    if (entry.tags.some((t) => tagSet.has(t))) {
      memoryCache.delete(sKey);
    }
  }
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (!k || !k.startsWith(`${STORAGE_PREFIX}${currentScope}:`)) continue;
      const raw = window.sessionStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEntry<unknown>;
      if (parsed.tags?.some((t) => tagSet.has(t))) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

export async function swrFetch<T>(
  key: string,
  fetcher: (etag?: string) => Promise<{ data: T; etag?: string; notModified?: boolean }>,
  options: {
    freshMs: number;
    staleMs: number;
    tags: string[];
    force?: boolean;
  }
): Promise<T> {
  const now = Date.now();
  const existing = options.force ? null : readEntry<T>(key);

  if (existing && now < existing.freshUntil) {
    return existing.data;
  }

  const runNetwork = (): Promise<T> => {
    const sKey = scopedKey(key);
    const pending = inFlight.get(sKey) as Promise<T> | undefined;
    if (pending) return pending;

    const promise = (async () => {
      const res = await fetcher(existing?.etag);
      const ts = Date.now();
      const nextData = res.notModified && existing ? existing.data : res.data;
      writeEntry(key, {
        data: nextData,
        etag: res.etag ?? existing?.etag,
        cachedAt: ts,
        freshUntil: ts + options.freshMs,
        staleUntil: ts + options.freshMs + options.staleMs,
        tags: options.tags,
      });
      return nextData;
    })().finally(() => {
      inFlight.delete(sKey);
    });

    inFlight.set(sKey, promise);
    return promise;
  };

  if (existing && now < existing.staleUntil) {
    void runNetwork().catch(() => {
      // Background revalidation errors should not break stale-while-revalidate display
    });
    return existing.data;
  }

  return runNetwork();
}

interface GeocodeCacheRecord<T> {
  ts: number;
  results: T;
}

export function getCachedGeocode<T>(query: string): T | null {
  try {
    const raw = window.localStorage.getItem(GEOCODE_STORAGE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw) as Record<string, GeocodeCacheRecord<T>>;
    const normalized = query.trim().toLowerCase();
    const hit = store[normalized];
    if (!hit) return null;
    if (Date.now() - hit.ts > GEOCODE_TTL_MS) {
      delete store[normalized];
      window.localStorage.setItem(GEOCODE_STORAGE_KEY, JSON.stringify(store));
      return null;
    }
    return hit.results;
  } catch {
    return null;
  }
}

export function setCachedGeocode<T>(query: string, results: T): void {
  try {
    const raw = window.localStorage.getItem(GEOCODE_STORAGE_KEY);
    const store: Record<string, GeocodeCacheRecord<T>> = raw ? JSON.parse(raw) : {};
    const normalized = query.trim().toLowerCase();
    delete store[normalized];
    store[normalized] = { ts: Date.now(), results };

    const keys = Object.keys(store);
    if (keys.length > GEOCODE_MAX_ENTRIES) {
      for (const oldest of keys.slice(0, keys.length - GEOCODE_MAX_ENTRIES)) {
        delete store[oldest];
      }
    }
    window.localStorage.setItem(GEOCODE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota/access errors
  }
}
