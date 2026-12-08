"use client";

import { useEffect, useState } from "react";
import type { PrintOptions } from "./slicer.ts";
import type { SiteId } from "./sites.ts";
import type { AuthorProfileDiff as AuthorDiff } from "./authorProfile.ts";

type Supports = PrintOptions["supports"];
type Profile = { instanceId: number; site?: SiteId };

const cache = new Map<string, Promise<Supports>>();

function load(url: string): Promise<Supports> {
  let pending = cache.get(url);
  if (!pending) {
    pending = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`Profile request failed: ${res.status}`);
      return ((await res.json()) as { supports: Supports }).supports;
    });
    pending.catch(() => cache.delete(url));
    cache.set(url, pending);
  }
  return pending;
}

/**
 * The supports the creators of these print profiles used, read from their 3MF files: "auto" when any of
 * them used supports anywhere, "plate" when they all kept supports on the plate, "off" when none did,
 * and null until known (or without a Bambu login, which the download needs).
 */
export function useCreatorSupports(profiles: Profile[], enabled: boolean): Supports | null {
  const urls = profiles.map(({ instanceId, site }) => `/api/profile/${instanceId}${site ? `?site=${site}` : ""}`);
  const key = [...new Set(urls)].sort().join(",");
  const [result, setResult] = useState<{ key: string; supports: Supports } | null>(null);

  useEffect(() => {
    if (!enabled || !key) return;
    let alive = true;
    Promise.all(key.split(",").map(load))
      .then((list) => {
        const supports: Supports = list.includes("auto") ? "auto" : list.includes("plate") ? "plate" : "off";
        if (alive) setResult({ key, supports });
      })
      .catch(() => {
        /* unknown: the option keeps its value */
      });
    return () => {
      alive = false;
    };
  }, [key, enabled]);

  return result?.key === key ? result.supports : null;
}

/**
 * Print options where Supports follows the creator until the person picks a value themselves.
 * `value` is what to show and send; `defaults` makes the panel's reset return to the creator's choice.
 */
export function useSupportsOption(options: PrintOptions, setOptions: (o: PrintOptions) => void, creator: Supports | null, baseDefaults: PrintOptions) {
  const [choice, setChoice] = useState<Supports | null>(null);
  const value: PrintOptions = { ...options, supports: choice ?? creator ?? options.supports };
  const defaults: PrintOptions = { ...baseDefaults, supports: creator ?? baseDefaults.supports };
  const onChange = (next: PrintOptions) => {
    setOptions(next);
    if (next.supports !== value.supports) setChoice(next.supports);
  };
  return { value, defaults, onChange, forget: () => setChoice(null) };
}

const diffCache = new Map<string, Promise<AuthorDiff | null>>();

/** The author-vs-U1 parameter table for one print profile, or null while unknown / unavailable. */
export function useAuthorDiff(instanceId: number | null | undefined, site: SiteId | undefined, enabled: boolean): AuthorDiff | null {
  const url = instanceId ? `/api/profile/${instanceId}${site ? `?site=${site}` : ""}` : "";
  const [state, setState] = useState<{ url: string; diff: AuthorDiff | null } | null>(null);

  useEffect(() => {
    if (!enabled || !url) return;
    let alive = true;
    let pending = diffCache.get(url);
    if (!pending) {
      pending = fetch(url)
        .then(async (res) => {
          if (!res.ok) return null;
          const body = (await res.json()) as { diff?: AuthorDiff | null };
          return body.diff ?? null;
        })
        .catch(() => null);
      pending.catch(() => diffCache.delete(url));
      diffCache.set(url, pending);
    }
    pending.then((diff) => {
      if (alive) setState({ url, diff });
    });
    return () => {
      alive = false;
    };
  }, [url, enabled]);

  return state?.url === url ? state.diff : null;
}
