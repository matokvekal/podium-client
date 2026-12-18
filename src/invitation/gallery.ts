/**
 * The invitation background gallery — driven by a metadata MANIFEST, not by code.
 *
 *   public/images/invitations/manifest.json
 *
 * Adding a picture means editing that JSON (and dropping the file beside it): no source change,
 * no rebuild, no deploy of code. The manifest is fetched at runtime; the last good copy is kept in
 * localStorage so a flaky connection still has the full gallery; and a tiny built-in neutral set
 * is the floor, so an invitation is NEVER without a background.
 *
 * An entry (all keys optional except id/he/en):
 *   id          permanent, matches the server's /^[a-z0-9_]{2,48}$/ (it is what a ride stores)
 *   he, en      names
 *   regions     region keys (lib/regions.ts) it suits; [] = anywhere
 *   rideTypes   road | gravel | mtb | running | hiking; [] = any
 *   file        image file name next to the manifest (1080×1350 WebP). Absent = not supplied yet:
 *               the entry paints its `scene` gradient instead, in the card and in the shared PNG
 *   scene       CSS gradient painted when there is no file (or while it loads)
 *   prompt      the generator prompt, kept with the entry so the gallery documents itself
 *   enabled     false retires an entry from automatic choice and from the picker; a ride that
 *               already chose it keeps showing it
 *
 * Several pictures may share a region and a ride type — the automatic choice rotates between the
 * best matches by a stable per-ride number, so neighbouring rides don't all look identical but a
 * given ride never changes picture on its own.
 */

import { IMAGE_DIRS } from "../config/images";

export interface GalleryImage {
  id: string;
  he: string;
  en: string;
  regions: readonly string[];
  rideTypes: readonly string[];
  file: string | null;
  scene: string;
  prompt: string;
  enabled: boolean;
}

export const MANIFEST_URL = `${IMAGE_DIRS.invitations}/manifest.json`;
const CACHE_KEY = "elnino.invitation-gallery.v1";
const ID_RE = /^[a-z0-9_]{2,48}$/;
const NEUTRAL_SCENE = "linear-gradient(170deg,#ffe3a3 0%,#f5a65b 50%,#b4573a 100%)";

/** The floor: used until the manifest arrives, and whenever it cannot be read. */
export const BUILTIN_GALLERY: readonly GalleryImage[] = [
  {
    id: "golden_hour",
    he: "שעת זהב",
    en: "Golden hour",
    regions: [],
    rideTypes: [],
    file: null,
    scene: NEUTRAL_SCENE,
    prompt: "",
    enabled: true,
  },
  {
    id: "peloton_dawn",
    he: "פלוטון עם שחר",
    en: "Peloton at dawn",
    regions: [],
    rideTypes: [],
    file: null,
    scene: "linear-gradient(170deg,#c9d6ee 0%,#6b86b8 50%,#27395e 100%)",
    prompt: "",
    enabled: true,
  },
];

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function strs(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** Turns untrusted manifest JSON into entries; a malformed entry is skipped, never fatal. */
export function parseManifest(raw: unknown): GalleryImage[] {
  const list = (raw as { images?: unknown } | null)?.images;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: GalleryImage[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const id = str(item?.id);
    if (!id || !ID_RE.test(id) || seen.has(id)) continue;
    const file = str(item.file);
    // A file name only: no path segments, so a manifest can't point outside its own folder.
    if (file && !/^[\w.-]+$/.test(file)) continue;
    seen.add(id);
    out.push({
      id,
      he: str(item.he) ?? id,
      en: str(item.en) ?? id,
      regions: strs(item.regions),
      rideTypes: strs(item.rideTypes),
      file,
      scene: str(item.scene) ?? NEUTRAL_SCENE,
      prompt: str(item.prompt) ?? "",
      enabled: item.enabled !== false,
    });
  }
  return out;
}

// ── the live gallery (module state, observable) ───────────────────────────────────────────────

let current: readonly GalleryImage[] = BUILTIN_GALLERY;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: readonly GalleryImage[]) {
  if (next.length === 0) return;
  current = next;
  for (const l of listeners) l();
}

export function getGallery(): readonly GalleryImage[] {
  return current;
}
export function subscribeGallery(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Loads the manifest once (cached copy first, network second). Safe to call repeatedly. */
export function loadGallery(fetcher: typeof fetch = fetch): Promise<void> {
  if (loading) return loading;
  try {
    const cached = parseManifest(JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null"));
    if (cached.length) set(cached);
  } catch {
    // no cache — fine
  }
  loading = fetcher(MANIFEST_URL, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((json) => {
      const parsed = parseManifest(json);
      if (!parsed.length) return;
      set(parsed);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(json));
      } catch {
        // storage full / private mode — the in-memory copy still works
      }
    })
    .catch(() => {
      loading = null; // allow a later retry; the cached / built-in gallery keeps working
    });
  return loading;
}

/** Test seam. */
export function __setGalleryForTests(images: readonly GalleryImage[] | null) {
  current = images ?? BUILTIN_GALLERY;
  loading = null;
  for (const l of listeners) l();
}

// ── lookups (pure: take the gallery as a parameter) ───────────────────────────────────────────

export function galleryImage(
  id: string | undefined | null,
  gallery = current,
): GalleryImage | null {
  return id ? (gallery.find((i) => i.id === id) ?? null) : null;
}

/** The file address, or null while the picture has not been supplied (the scene paints instead). */
export function galleryImageUrl(image: GalleryImage): string | null {
  return image.file ? `${IMAGE_DIRS.invitations}/${image.file}` : null;
}

function score(
  i: GalleryImage,
  region: string | null | undefined,
  type: string | null | undefined,
): number {
  let s = 0;
  if (!region)
    s += 1; // region unknown: any picture of the right discipline will do
  else if (i.regions.includes(region)) s += 4;
  else if (i.regions.length === 0)
    s += 1; // a neutral picture beats a wrong region
  else return -1; // names other regions only: never suggested for this ride
  if (type && i.rideTypes.includes(type)) s += 2;
  else if (i.rideTypes.length === 0) s += 1;
  else s -= 0.5; // right place, other discipline: still better than a wrong place
  if (i.file) s += 0.25; // a real picture beats a painted one of equal fit
  return s;
}

function hash(text: string): number {
  let h = 0;
  for (let k = 0; k < text.length; k++) h = (h * 31 + text.charCodeAt(k)) >>> 0;
  return h;
}

/**
 * The automatic choice. Best score wins; among equals the pick rotates by a stable number
 * derived from the ride (`salt`, its code), so a ride keeps its picture across devices and
 * edits while different rides in the same region don't all look alike.
 */
export function autoImage(
  region: string | null | undefined,
  rideType?: string | null,
  salt = "",
  gallery: readonly GalleryImage[] = current,
): GalleryImage {
  const pool = gallery.filter((i) => i.enabled);
  const scored = pool
    .map((i) => [i, score(i, region, rideType)] as const)
    .filter(([, s]) => s >= 0);
  // Nothing suits this region (or the gallery is empty): the neutral built-in scene, never a
  // picture of somewhere else.
  if (scored.length === 0) {
    return BUILTIN_GALLERY[hash(salt) % BUILTIN_GALLERY.length] as GalleryImage;
  }
  const best = Math.max(...scored.map(([, s]) => s));
  const top = scored.filter(([, s]) => s === best).map(([i]) => i);
  return top[hash(salt) % top.length] as GalleryImage;
}

/** Gallery for the picker: best matches for this ride first, then the rest (disabled hidden). */
export function orderedGallery(
  region: string | null | undefined,
  rideType?: string | null,
  gallery: readonly GalleryImage[] = current,
): GalleryImage[] {
  return gallery
    .filter((i) => i.enabled)
    .map((i) => [i, score(i, region, rideType)] as const)
    .sort((a, b) => b[1] - a[1])
    .map(([i]) => i);
}
