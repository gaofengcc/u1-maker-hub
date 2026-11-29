import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./store.ts";
import type { ModelCard } from "./makerworld.ts";
import { isSiteId, resolveSite, type SiteId } from "./sites.ts";

/**
 * Saved models, kept in ./data/favorites.json. A snapshot of the card is stored so the list shows without calling MakerWorld.
 * A model can be saved in the app, liked (heart) on MakerWorld, collected (bookmark) on MakerWorld, or several of these.
 */

export type FavoriteSource = "app" | "mw-like" | "mw-collect";
export type Favorite = ModelCard & {
  site?: SiteId;
  savedAt: string;
  /** Where the model was saved; missing on saves made before MakerWorld sync, which all came from the app. */
  sources?: FavoriteSource[];
  /**
   * Position inside the MakerWorld list the model came from, 0 = most recent. MakerWorld exposes no
   * save timestamp, so that order is the only real signal we get; it is kept as a tie-breaker.
   */
  order?: number;
  /**
   * True when savedAt is a moment we actually observed: an in-app save, or the sync that first saw
   * the model on MakerWorld. False for rows imported before we kept real times — their savedAt is
   * only an import anchor and must not be shown as a save date.
   */
  timeKnown?: boolean;
};

/** The last MakerWorld sync, shown on the Saved page. */
export type SyncState = { syncedAt: string | null; liked: number; collected: number; error: string | null; code: string | null };

const FILE = path.join(DATA_DIR, "favorites.json");
const SYNC_FILE = path.join(DATA_DIR, "favorites-sync.json");

export function sourcesOf(f: Favorite): FavoriteSource[] {
  return f.sources?.length ? f.sources : ["app"];
}

export function listFavorites(): Favorite[] {
  try {
    const list = JSON.parse(fs.readFileSync(FILE, "utf8")) as Favorite[];
    return Array.isArray(list) ? list.map((f) => ({ ...f, site: isSiteId(f.site) ? f.site : "intl", sources: sourcesOf(f) })) : [];
  } catch {
    return [];
  }
}

function write(list: Favorite[]) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, FILE);
}

function snapshot(card: ModelCard): ModelCard {
  return {
    id: card.id,
    title: String(card.title ?? "").slice(0, 300),
    cover: String(card.cover ?? ""),
    creator: { name: String(card.creator?.name ?? ""), avatar: String(card.creator?.avatar ?? "") },
    downloads: Number(card.downloads) || 0,
    likes: Number(card.likes) || 0,
    prints: Number(card.prints) || 0,
    license: String(card.license ?? ""),
  };
}

/** Saves a model in the app. It keeps any MakerWorld source it already has. */
export function addFavorite(card: ModelCard, site?: SiteId): Favorite[] {
  const selectedSite = resolveSite(site);
  const list = listFavorites();
  const existing = list.find((f) => f.site === selectedSite && f.id === card.id);
  const sources = [...new Set<FavoriteSource>(["app", ...(existing ? sourcesOf(existing) : [])])];
  write([{ ...snapshot(card), site: selectedSite, savedAt: new Date().toISOString(), timeKnown: true, sources }, ...list.filter((f) => !(f.site === selectedSite && f.id === card.id))]);
  return listFavorites();
}

/**
 * Removes the app's save. A model also liked or collected on MakerWorld stays, labelled with that
 * source, until it is unliked there: the app never changes the MakerWorld account.
 */
export function removeFavorite(id: number, site?: SiteId): Favorite[] {
  const selectedSite = resolveSite(site);
  const next = listFavorites()
    .map((f) => (f.site === selectedSite && f.id === id ? { ...f, sources: sourcesOf(f).filter((s) => s !== "app") } : f))
    .filter((f) => f.sources!.length > 0);
  write(next);
  return listFavorites();
}

/**
 * Brings the saved list in line with the account's MakerWorld likes and collected models: new ones are
 * added, their cards refreshed, and a MakerWorld source is dropped once the model is no longer liked or
 * collected there. App saves are never touched.
 */
export function mergeMakerWorld(likes: ModelCard[], collects: ModelCard[], site?: SiteId): Favorite[] {
  const selectedSite = resolveSite(site);
  const nowMs = Date.now();
  // MakerWorld exposes no save timestamp at all: hits[] carries only createTime (when the model was
  // published). The position in the response is therefore the only ordering signal we get, so keep
  // it as a rank. Collected models rank ahead of liked ones because the API gives nothing that could
  // interleave the two lists. The rank is persisted as `order` and used as a tie-breaker; it is
  // never turned into a date again (see below).
  const rank = new Map<string, number>();
  for (const [cards, base] of [
    [collects, 0],
    [likes, 100_000],
  ] as const) {
    cards.forEach((card, i) => {
      const key = `${selectedSite}:${card.id}`;
      if (!rank.has(key)) rank.set(key, base + i);
    });
  }

  const mw = new Map<string, { card: ModelCard; sources: FavoriteSource[] }>();
  for (const [cards, source] of [
    [likes, "mw-like"],
    [collects, "mw-collect"],
  ] as const) {
    for (const card of cards) {
      const key = `${selectedSite}:${card.id}`;
      const entry = mw.get(key) ?? { card, sources: [] };
      entry.sources.push(source);
      mw.set(key, entry);
    }
  }
  const list = listFavorites();
  const kept = list
    .map((f) => {
      if (f.site !== selectedSite) return f;
      const key = `${f.site}:${f.id}`;
      const fromMw = mw.get(key);
      const previous = sourcesOf(f);
      const sources = [...previous.filter((s) => s === "app"), ...(fromMw?.sources ?? [])];
      // Refresh the card and the list order, but never savedAt: rewriting it on every sync is what
      // made the page look sorted by "the last time we synced" instead of by the user's own saves.
      return {
        ...f,
        ...(fromMw ? snapshot(fromMw.card) : {}),
        order: rank.get(key) ?? f.order,
        timeKnown: previous.includes("app") ? true : (f.timeKnown ?? false),
        sources,
      };
    })
    .filter((f) => f.sources!.length > 0);
  const known = new Set(list.map((f) => `${f.site}:${f.id}`));
  // Seen for the first time: stamp once, newest first, and never rewrite it afterwards. From the
  // next sync on, this timestamp is a real observation of when the model showed up in the account.
  const added = [...mw.entries()]
    .filter(([key]) => !known.has(key))
    .map(([key, e], i) => ({
      ...snapshot(e.card),
      site: selectedSite,
      savedAt: new Date(nowMs - i * 1000).toISOString(),
      order: rank.get(key),
      timeKnown: true,
      sources: e.sources,
    }));
  write([...added, ...kept]);
  return listFavorites();
}

export function readSyncState(): SyncState {
  try {
    return JSON.parse(fs.readFileSync(SYNC_FILE, "utf8")) as SyncState;
  } catch {
    return { syncedAt: null, liked: 0, collected: 0, error: null, code: null };
  }
}

export function writeSyncState(state: SyncState) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SYNC_FILE, JSON.stringify(state, null, 2));
}
