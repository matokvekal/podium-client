// Local-first event cache — IndexedDB via idb.
//
// Read priority everywhere this is used: this cache first (instant, works offline), then
// whatever the network returns to refresh it in the background. The network is still the
// source of truth; this only makes the first paint instant and keeps the list usable when
// the server is unreachable — see plan/03-progress.md's 2026-08-14 entries.
//
// v1 had one object store, `events` (the list cache): every row carries which list it was last
// seen in (`source`) so a read can ask "what did I last see for the guest public list" without
// a second store, and when it was cached, so callers can show it as stale.
//
// v2 adds the four stores that make a ride actually USABLE offline rather than merely listed.
// The list cache alone was never enough: it holds an EventSummary, so opening a ride with the
// server down produced a detail page whose isPaused/requiresApproval/showParticipants and, worst
// of all, myParticipant had to be invented by the page (see EventDetailPage's
// detailFromCachedSummary) — a rider's own approval state guessed as "not joined". The route,
// the roster and the last live positions had no persistence at all.
//
//   eventDetails      full GET /events/:id response, including the viewer's own membership
//   eventRoutes       full GET /events/:id/route — every point, which is why this is IndexedDB
//                     and not localStorage (a few thousand [lat,lng] pairs per ride)
//   eventParticipants GET /events/:id/participants, with the approval + arrival axes
//   eventLive         the last GET /events/:id/live riders actually received
//
// Every v2 row is scoped to the viewer who fetched it (`userId`, 0 for signed-out) and stamped
// with `lastSyncedAt`. Reads REQUIRE a matching userId, so one rider's private ride can never
// be served to whoever signs in next even if the sign-out clear failed to run.
//
// Nothing here ever fabricates: a row exists only because the server returned exactly that
// payload to this viewer at `lastSyncedAt`.

import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { EventRoute } from "./event-route";
import type { LiveRider } from "./live-types";
import type { AttendanceSource, AttendanceStatus, RegistrationStatus } from "./participant-types";
import type { RiderLevel } from "./rider-level";
import type { SurfaceType } from "./surface-types";
import type { UserVisualAsset } from "./user-identity";

export type EventStatus =
  | "draft"
  | "published"
  | "registration_open"
  | "ready"
  | "live"
  | "finished"
  | "cancelled";

/** The tiny route preview a list row carries — see EventSummary.preview. */
export interface EventPreview {
  /** [lat, lng] pairs, at most 60. */
  points: [number, number][];
  /** Whole metres, one per point, null where a point had no reading. Absent = no elevation. */
  elevations?: (number | null)[];
}

export interface EventSummary {
  id: string;
  code: string;
  name: string;
  type: "RIDE" | "RACE";
  status: EventStatus;
  visibility: "public" | "private";
  displayMode: "standard" | "competition";
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  /** Optional — not yet in the frozen API contract; older/unmigrated events won't have it. */
  area?: string | null;
  /** The organizer's meeting-point override (server sql/050), or null/absent when there isn't
   *  one — the map pin and Waze/Google-Maps links then fall back to the route's own start
   *  point. Never the route/GPX itself — see EventDetailPage.tsx's routePoint. */
  meetingPoint?: { lat: number; lon: number } | null;
  /** sql/064 and sql/065; absent on an older server. */
  meetingInstructions?: string | null;
  autoStart?: boolean;
  autoFinishAfterMin?: number | null;
  autoFinishAt?: string | null;
  /** The organizer's invitation-image overrides (server sql/062), or null/absent = fully
   *  automatic. Overrides only, never ride facts — see src/invitation/types.ts. */
  invitationConfig?: import("../invitation/types").InvitationConfig | null;
  ownerId: number | null;
  /** The caller's role on the ride — "owner" (created it), "operator" (a manager the creator
   *  appointed — lib/ride-managers.ts) or null for a ride they only joined. Only GET /events
   *  (the caller's own list) sends it; absent everywhere else. */
  myRole?: "owner" | "operator" | "viewer" | null;
  /** Owner's nickname if set, else "first last" (either half optional), else null — resolved
   * server-side (event.queries.ts). Null for a legacy/ownerless event or an owner who set
   * neither. */
  ownerName: string | null;
  /** Owner's Google profile photo, or null for legacy/ownerless events and any owner who
   * hasn't signed in with Google. */
  ownerAvatarUrl: string | null;
  /**
   * The owner's persistent visual identity (lib/user-identity.ts), flat on the summary to match
   * how ownerName/ownerAvatarUrl are already sent here. Optional because NO server sends them
   * yet — a v1 cached row and every response from today's API simply omit them, and the cover
   * chain falls through to the same picture it shows now.
   */
  ownerAvatar?: UserVisualAsset | null;
  ownerCover?: UserVisualAsset | null;
  /**
   * Real server fields on the SUMMARY, not just the detail — the server's toEventSummary
   * (event.controller.ts) has been sending all four for a while; they simply were never typed
   * here, so every card fell back to store/eventExtrasStore.ts's localStorage copy. That copy
   * only ever exists on the device that CREATED the ride, which is why someone else's ride
   * showed no surface type and no difficulty. Optional because a cached v1 row predates them.
   *
   * The enums match the server's ACTIVITY_TYPES / RIDER_LEVELS exactly (db/types.ts).
   */
  activityType?: SurfaceType | null;
  level?: RiderLevel | null;
  /**
   * How technical the GROUND is, 1-5 (server sql/038-event-terrain-grade.sql) — the number
   * only; the words are per-discipline and live in lib/terrain-grade.ts (mtb S1-S5, gravel
   * G1-G5).
   *
   * ⚠ ORTHOGONAL TO `level`. `level` is who the ride is pitched at; this is what is under the
   * tyre. Both are shown, as "Level" and "Terrain" — a beginners-pace ride over S3 singletrack
   * is a real ride, and collapsing the two would mislead whoever turns up on 32mm tyres.
   *
   * Collected and displayed for mtb/gravel only (terrainApplies), but the value is kept when an
   * organizer switches discipline rather than cleared, so switching back restores it.
   *
   * Optional / nullable for the usual reasons: a cached row predates it, and a server without
   * sql/038 applied reads the column as null. null means "not stated" — a card shows a dash,
   * never a 1.
   */
  terrainGrade?: number | null;
  /**
   * How hard the TRACK is, when it is pleasant to ride, and how shaded (server sql/041). Stable
   * English keys — the Hebrew words live in lib/trail-metadata.ts. Collected and shown for mtb /
   * gravel only; null / absent on road rides and on a cached row or older server. Not the same
   * as `level` (who the ride is pitched at) or `terrainGrade` (the ground).
   */
  routeDifficulty?: string | null;
  season?: string | null;
  shade?: string | null;
  organizerGroup?: string | null;
  teamId?: string | null;
  /**
   * Client-only, not part of any server response — there is no server field for it yet.
   * Lives entirely in this cache; see toggleFavorite. Optional because a fresh row straight
   * off the network never has it set until toggled.
   */
  /**
   * Which /share link group this ride belongs to, or null when it is shared on its own
   * (server: sql/037-event-link-groups.sql). On the summary so the organizer's "Created" list
   * can mark the rides that share a link without a detail call per card.
   *
   * The group's MEMBERS are not here — that is EventDetail.linkedRides. A list card only needs
   * to know THAT a ride is connected, never to what.
   *
   * Optional / nullable for the usual reasons: a cached row predates it, and a server without
   * sql/037 applied reads the column as null.
   */
  linkGroupId?: string | null;
  favorite?: boolean;
  /**
   * Route + roster summary, sent by GET /events and GET /events/public (server's
   * toEventSummary) so a card shows Distance / Elevation / Riders without opening the event or
   * its route. `distanceKm` is the attached route's; `elevationGain` is the EFFECTIVE climb
   * (the organizer's manual/imported value, else the route's). Optional: a cached v1 row or a
   * response from an older server omits them, and the card falls back to the device-local copy
   * (store/eventExtrasStore.ts) then to a dash — never a fabricated number.
   */
  distanceKm?: number | null;
  elevationGain?: number | null;
  /** Approved + pending riders (rejected / left excluded), from the list response. */
  participantCount?: number | null;
  /**
   * The ride's country (2-letter) and coarse region key (src/lib/regions.ts), from
   * toEventSummary (sql/030-country.sql). The "Browse tracks" picker filters on both; a card
   * shows the region label. Optional: a cached row or an older server omits them.
   */
  country?: string | null;
  region?: string | null;
  /**
   * How many rides have been built on this ride's attached route (route_copies count). ONLY
   * GET /events/public fills this in; absent elsewhere, and the track card then shows a dash.
   * Optional / nullable for the same reasons.
   */
  downloads?: number | null;
  /**
   * The attached route's tiny card preview (server: routes.thumb_points, sql/046) — at most 60
   * points plus a parallel whole-metre elevation series. Sent inside every row of GET /events and
   * GET /events/public, so a Find Tracks / My Rides card draws its map and climb profile with NO
   * request of its own. Display only: the detailed line is GET /events/:id/route (fetched when a
   * rider explores a card's map) and the original file is GET /routes/:id/gpx.
   *
   * `null` = the ride has no drawable route (or the server has no preview yet); absent = a cached
   * row or an older server. Either way the card simply draws no line — never a fabricated one.
   */
  preview?: EventPreview | null;
  /**
   * The ATTACHED TRACK's id (routes.id), from toEventSummary. Likes and hearts belong to the
   * track, not the ride — one `routes` row is shared by every ride built on it — so this is
   * what the card posts to, and why two rides on the same track show one count. Null when the
   * ride has no route; absent on a cached v1 row or an older server.
   */
  routeId?: number | null;
  /**
   * Likes on the attached TRACK, and whether THIS rider has already liked / hearted it
   * (sql/036). ONLY GET /events/public fills these in.
   *
   * `null` is not `0` and not `false`: it means the server did not answer — a guest, an older
   * server, or a cached row. The card holds the slot rather than claiming nobody has liked it.
   */
  likes?: number | null;
  likedByMe?: boolean | null;
  favoritedByMe?: boolean | null;
  /** @deprecated device-local mirror of climb (store/eventExtrasStore.ts) — read
   *  `elevationGain` first. Kept so an older cached row still resolves. */
  climbM?: number;
  /**
   * Organizer-set ride plan, sent by GET /events and GET /events/:id (server's toEventSummary,
   * sql/022-event-ride-plan.sql). `durationMin` fills the card's "Est. Time" slot; `restStops`
   * is the number of rest/regroup stops (0 = none); `isAccessible` marks a ride planned for
   * riders who need assistance. Optional: a cached row or an older server omits duration/stops
   * (card shows a dash) and isAccessible defaults false.
   */
  durationMin?: number | null;
  restStops?: number | null;
  isAccessible?: boolean;
  /**
   * The organizer states a support / sag vehicle follows the ride (sql/024). Optional for the
   * same reason as the rest: a row cached before this field existed simply omits it, and an
   * absent value means the same as false — no vehicle was promised.
   */
  hasSupportVehicle?: boolean;
  /**
   * The organizer switched auto check-in on for this ride (server sql/040-auto-check-in.sql):
   * riders on the start list are marked arrived automatically when they open the app near the
   * start, around the start time. On the SUMMARY because lib/auto-check-in.ts decides from My
   * Rides — before any detail page is opened — whether a ride is worth asking for a GPS fix.
   * Optional: a cached row or an older server omits it, and absent means off. The radius and
   * time window are NOT here; the server owns them (see config.autoCheckInWindowMin).
   */
  autoCheckIn?: boolean;
  /**
   * How many riders the organizer expects (sql/028), or null/absent when they left it blank.
   * The event page shows "12 / 40" only when this is set; otherwise just the count. It is NOT
   * a capacity — the real cap is the organizer's plan limit and never comes down to the client.
   */
  expectedParticipants?: number | null;
  /**
   * PROMOTE (server sql/053): shown as a normal card but closed to riders until the System Admin
   * opens it. Absent/false on every ordinary event. See lib/promote.ts.
   */
  promoteOnly?: boolean;
  /** Text shown instead of Join on a PROMOTE event (server sql/055); null/absent = the default
   *  message. Sent even while PROMOTE is off so the edit form can prefill it. */
  promoteRegistrationMessage?: string | null;
  /** Whether the ride has a chat (server sql/056). Absent/true = it does, exactly as before; false
   *  = the owner switched it off: no chat button, badge, polling or page. See lib/ride-chat.ts. */
  chatEnabled?: boolean;
  /** Completion medal (server sql/061). Absent = off, exactly as before. */
  medalEnabled?: boolean;
  medalText?: string | null;
  /** The medal's background ids (sql/061); absent/null = the original look. */
  medalColorId?: string | null;
  medalStyleId?: string | null;
  /** True when THIS rider received the ride's completion medal — only GET /events (my rides)
   *  fills it in. Absent (older server, old cache) = no 🏅 on the card. */
  myMedal?: boolean;
  /** Present on a LIST row ONLY for a promoteOnly event (its locked card shows it). */
  description?: string | null;
  /**
   * Great-circle distance (km) from a "Near Me" search's device position to this track's
   * start point (server: routes.start_lat/start_lon). Only present on a GET /events/public
   * response that sent nearLat/nearLon; null/absent otherwise, and null for a track with no
   * recorded start point — same "not answered" treatment as downloads/likes.
   */
  distanceFromMeKm?: number | null;
  /**
   * The organizer's choice of a built-in ride cover photo — a key into lib/ride-images.ts
   * (server: events.ride_image_key, sql/051-events-ride-image.sql). On the SUMMARY so a card
   * can show it with no per-card detail call. `null`/absent = no built-in image chosen; the
   * existing cover chain (owner's avatar/cover, generated placeholder) applies. Resolve with
   * `getRideImage(event.rideImageKey)?.src` — never render the key itself, and never assume an
   * unrecognized key is broken (getRideImage returns null, the chain falls through).
   */
  rideImageKey?: string | null;
}

/**
 * "mine" — GET /events?filter=, signed in.
 * "guest" — GET /events/public with the default `bucket=upcoming`: rides you can still turn up
 *           to, and what Find Rides opens on.
 * "guest-past" — the same endpoint asked for `bucket=finished`, kept in its OWN slot rather
 *           than merged into "guest". putCachedEvents replaces a whole slot at once, so sharing
 *           one would mean the last-fetched bucket wiping the other, and the cached paint on the
 *           next cold start would show past rides under an Upcoming filter until the network
 *           answered. See store/eventsStore.ts.
 */
export type EventSource = "mine" | "guest" | "guest-past";

/** The viewer's own row on an event — the half of GET /events/:id that is about *you*. */
export interface MyParticipant {
  id: number;
  registrationStatus: RegistrationStatus;
  attendanceStatus: AttendanceStatus;
  /** How that attendance was recorded; absent on an older server or cached detail. */
  attendanceSource?: AttendanceSource | null;
}

/**
 * The full GET /events/:eventId response. Lives here rather than in a page so the cache and
 * the pages that read it cannot drift apart — EventDetailPage and LiveEventPage both type
 * their server response with this.
 */
/** Who is running this ride, as GET /events/:eventId actually sends it. */
export interface EventOwner {
  id: number;
  /** "first last", else nickname, else null — resolved server-side. */
  name: string | null;
  /** Google profile photo, or null for an owner who never signed in with Google. */
  avatarUrl: string | null;
  /** The owner's chosen avatar/cover, once the server can carry them. Optional and absent
   * today; both fall through to the existing behaviour. See lib/user-identity.ts. */
  avatar?: UserVisualAsset | null;
  cover?: UserVisualAsset | null;
}

export interface EventDetail extends EventSummary {
  /** An auto-finished ride its organizer never started: still editable to fix the date, and a
   *  future date reopens it (server isUnriddenAutoFinished). Organizers only. */
  canReschedule?: boolean;
  /**
   * The real organizer. The client used to read flat `ownerName`/`ownerAvatarUrl` fields that
   * NO event endpoint has ever sent — the server puts this data in a nested `owner` object
   * (event.controller.ts) — so the organizer line only ever appeared when this device happened
   * to have a club name in localStorage. Null for a legacy/ownerless event.
   */
  owner: EventOwner | null;
  requiresBib: boolean;
  description: string | null;
  finishedAt: string | null;
  /** When the ride actually went live (server sql/048); null before it has, or from an older
   *  server. The live screen's Elapsed clock counts from this — lib/ride-elapsed.ts. */
  startedAt?: string | null;
  /** The creator OR one of the ride's managers — what shows the organizer controls. */
  isOwner: boolean;
  /** Only the creator. A manager gets `isOwner: true, isCreator: false`. Absent from an older
   *  server or a cached detail. */
  isCreator?: boolean;
  requiresApproval: boolean;
  isPaused: boolean;
  effectiveStatus: EventStatus;
  showParticipants: boolean;
  showLiveLocations: boolean;
  myParticipant: MyParticipant | null;
  /**
   * What THIS viewer may do with the ride, decided by the server (server authz/capabilities.ts)
   * — e.g. "event:chat". Optional: a cached detail or an older server omits it.
   */
  capabilities?: string[];
  /**
   * Start-list capacity. `participantCount` (approved + pending) and `isFull` are sent to every
   * viewer; the server 409s (EVENT_FULL) when a join hits the cap, so client checks are UX only.
   *
   * `maxParticipants` is the OWNER's account cap and is **null for everyone else** — the server
   * redacts it (event.controller.ts), because an organizer's plan ceiling is not a figure other
   * riders should see. The organizer reads "6 / 50" on their own ride; everyone else reads "7".
   * null therefore means "not mine to know", NOT "unknown, pick a default" — never substitute
   * FALLBACK_LIMITS here, or a viewer with no cap silently gets a made-up one.
   */
  participantCount: number;
  maxParticipants: number | null;
  isFull: boolean;
  /** Ride-groups count + the owner's per-event group entitlement. Optional: ride groups are a
   * client-only concept today (store/eventGroupsStore.ts), so a response may omit these. */
  groupCount?: number;
  maxGroups?: number;
  /**
   * Where this ride's track came from (server: sql/025-track-copy-lineage.sql). Both absent for
   * a track uploaded or drawn; only `copiedFromRouteId` for one picked out of Find Tracks,
   * where there is no source ride to point at.
   *
   * Optional because a row cached before this existed omits them, and because a server that has
   * not shipped them yet simply does not send them — same rule as `groupCount` above.
   *
   * `copiedFromEventId` may name a ride that is gone. That is a normal end state, not a broken
   * link: the ride and the track are separate entities, and the record of where a track came
   * from outlives the ride it came from. Never assume it still resolves.
   */
  copiedFromEventId?: string | null;
  copiedFromRouteId?: number | null;
  /**
   * The OTHER rides sharing this ride's one /share link (server: sql/037-event-link-groups.sql)
   * — what the "1 of 2 rides that day · Switch ride" chip is built from. `[]` for a ride shared
   * on its own, which is almost every ride.
   *
   * Already filtered server-side to the siblings THIS viewer may see, so the chip can never
   * count a ride the chooser would then refuse to show. Do not re-filter it here.
   *
   * ⚠ READ THIS OFF THE DETAIL RESPONSE ONLY, never off a summary row. EventDetailPage pushes
   * the whole detail into eventsStore via upsertRide, so a stale copy can linger on a summary
   * after the organizer has dissolved the group.
   *
   * Optional for the usual two reasons: a row cached before this existed omits it, and a server
   * that has not shipped it does not send it — same rule as `groupCount` above.
   */
  linkedRides?: LinkedRide[];
}

/** A sibling ride in a shared link — just enough to render a link and a label. The chooser
 *  page fetches the full cards itself. */
export interface LinkedRide {
  eventId: string;
  code: string;
  name: string;
  startsAt: string | null;
}

/** One GET /events/:eventId/participants row, as far as any UI here needs it. */
export interface CachedParticipant {
  id: number;
  name: string | null;
  avatarUrl: string | null;
  /** Optional, absent today. Cached verbatim with the rest of the row, so an offline roster
   * keeps whatever identity the server last sent. See lib/user-identity.ts. */
  avatar?: UserVisualAsset | null;
  bib: string | null;
  registrationStatus: RegistrationStatus;
  attendanceStatus: AttendanceStatus;
  attendanceSource?: AttendanceSource | null;
}

/** What a cache read hands back: the payload plus when the server last confirmed it. */
export interface CacheHit<T> {
  value: T;
  lastSyncedAt: number;
}

interface UserScopedRow {
  /** Event id — the key path for every v2 store. */
  id: string;
  /** Which signed-in rider fetched this. 0 = signed out. See VIEWER_SIGNED_OUT. */
  userId: number;
  lastSyncedAt: number;
}

/** userId for a signed-out viewer. A real users.id is always a positive integer. */
export const VIEWER_SIGNED_OUT = 0;

/** Profile id → the userId these caches are keyed by. */
export function viewerKey(profileId: number | null | undefined): number {
  return profileId ?? VIEWER_SIGNED_OUT;
}

interface CachedEvent extends EventSummary {
  source: EventSource;
  cachedAt: number;
}

interface PodiumDB extends DBSchema {
  events: {
    key: string;
    value: CachedEvent;
    indexes: { source: EventSource };
  };
  eventDetails: {
    key: string;
    value: UserScopedRow & { detail: EventDetail };
    indexes: { userId: number };
  };
  eventRoutes: {
    key: string;
    /** `route: null` is a real answer — the server said this event has no route — and is
     *  cached as such, so an offline reopen shows the honest empty state, not a spinner. */
    value: UserScopedRow & { route: EventRoute | null };
    indexes: { userId: number };
  };
  eventParticipants: {
    key: string;
    value: UserScopedRow & { participants: CachedParticipant[] };
    indexes: { userId: number };
  };
  eventLive: {
    key: string;
    value: UserScopedRow & { riders: LiveRider[]; paused: boolean };
    indexes: { userId: number };
  };
  // v3: Rider Statistics. `statistics` holds exactly one row per viewer ("me") plus one row
  // per leaderboard scope they have opened ("leaderboard:{category}:{period}:{year}:{country}")
  // — private data (a rider's own totals, and their own rank) so it is user-scoped exactly like
  // the v2 stores, never a shared/global cache.
  statistics: {
    key: string;
    value: UserScopedRow & { payload: unknown };
    indexes: { userId: number };
  };
}

/** The v2+v3 stores — every one user-scoped, so sign-out clears exactly these. */
const USER_SCOPED_STORES = [
  "eventDetails",
  "eventRoutes",
  "eventParticipants",
  "eventLive",
  "statistics",
] as const;

type UserScopedStore = (typeof USER_SCOPED_STORES)[number];

let dbPromise: Promise<IDBPDatabase<PodiumDB>> | null = null;

function getDb(): Promise<IDBPDatabase<PodiumDB>> {
  dbPromise ??= openDB<PodiumDB>("podium-db", 3, {
    // Additive only: every earlier store and its rows survive the upgrade untouched, so an
    // existing install keeps its list cache and just gains the new stores.
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const store = db.createObjectStore("events", { keyPath: "id" });
        store.createIndex("source", "source");
      }
      if (oldVersion < 2) {
        for (const name of [
          "eventDetails",
          "eventRoutes",
          "eventParticipants",
          "eventLive",
        ] as const) {
          const store = db.createObjectStore(name, { keyPath: "id" });
          store.createIndex("userId", "userId");
        }
      }
      if (oldVersion < 3) {
        const store = db.createObjectStore("statistics", { keyPath: "id" });
        store.createIndex("userId", "userId");
      }
    },
  });
  return dbPromise;
}

/** Everything last cached for one source, most-recently-cached first. */
export async function getCachedEvents(source: EventSource): Promise<EventSummary[]> {
  try {
    const db = await getDb();
    const rows = await db.getAllFromIndex("events", "source", source);
    return rows.sort((a, b) => b.cachedAt - a.cachedAt);
  } catch {
    // IndexedDB unavailable (private mode, disabled) — the app still works, it just loses
    // the instant cold-start paint and falls back to whatever the network returns.
    return [];
  }
}

/**
 * Deletes every cached row for one source — used on sign-out so a shared device never briefly
 * shows the previous rider's cached "mine" rows to whoever signs in next. Best effort, same as
 * every other function here: IndexedDB unavailable should never throw up to the caller.
 */
export async function clearCachedEvents(source: EventSource): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("events", "readwrite");
    const existing = await tx.store.index("source").getAll(source);
    await Promise.all([...existing.map((row) => tx.store.delete(row.id)), tx.done]);
  } catch {
    // Best effort — a failed cache clear should never break sign-out.
  }
}

/** Drops one event from the list cache — a ride its organizer just cancelled, so the next
 *  cache-first paint of My Rides can never show it again. Best effort, like the rest. */
export async function deleteCachedEvent(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete("events", id);
  } catch {
    // Best effort — the next successful list refresh drops it anyway.
  }
}

export async function getCachedEvent(id: string): Promise<EventSummary | null> {
  try {
    const db = await getDb();
    return (await db.get("events", id)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Replaces every row for this source with exactly what the server just returned — a full
 * replace, not a merge, EXCEPT for `favorite`: the server never sends that field at all, so
 * a naive replace would silently un-favorite everything on the next background refresh.
 * Carried over from whatever was cached before. Everything else about a row that dropped
 * out of the results (event went private, finished and aged out, whatever) still drops out
 * of the cache, not lingering forever.
 */
export async function putCachedEvents(source: EventSource, events: EventSummary[]): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("events", "readwrite");
    const existing = await tx.store.index("source").getAll(source);
    const favorites = new Map(existing.map((row) => [row.id, row.favorite === true]));
    const cachedAt = Date.now();
    await Promise.all([
      ...existing.map((row) => tx.store.delete(row.id)),
      ...events.map((event) =>
        tx.store.put({ ...event, source, cachedAt, favorite: favorites.get(event.id) ?? false }),
      ),
      tx.done,
    ]);
  } catch {
    // Best effort — a failed cache write should never break the actual list render.
  }
}

/**
 * Caches a single event whenever it's seen on its own — the detail page — so it survives
 * being reopened offline even if it never appeared in a list this device fetched. Keeps
 * whatever `source` and `favorite` it was already filed under, if any.
 */
export async function putCachedEvent(
  event: EventSummary,
  source: EventSource = "guest",
): Promise<void> {
  try {
    const db = await getDb();
    const existing = await db.get("events", event.id);
    await db.put("events", {
      ...event,
      source: existing?.source ?? source,
      cachedAt: Date.now(),
      favorite: existing?.favorite ?? false,
    });
  } catch {
    // Best effort, same as above.
  }
}

/** Toggles favorite for one event and returns the new value. A no-op (returns false) if
 * the event isn't cached yet — favoriting only makes sense on something already seen. */
export async function toggleFavorite(id: string): Promise<boolean> {
  try {
    const db = await getDb();
    const existing = await db.get("events", id);
    if (!existing) return false;
    const favorite = !existing.favorite;
    await db.put("events", { ...existing, favorite });
    return favorite;
  } catch {
    return false;
  }
}

// --- v2: the user-scoped ride caches ------------------------------------------------------
//
// Every accessor below is best-effort in exactly the same way as the list cache above: a
// browser with IndexedDB unavailable (private mode, storage disabled) loses the offline copy
// and nothing else. A read never throws, and a write never breaks the render that triggered it.
//
// Reads take the viewer's userId and refuse a row belonging to anyone else. That check is the
// real isolation guarantee — clearUserScopedCache() on sign-out is the tidy-up, this is the
// one that holds even if the tidy-up never ran (crash, killed tab, storage error).

async function readScoped<K extends UserScopedStore>(
  store: K,
  eventId: string,
  userId: number,
): Promise<PodiumDB[K]["value"] | null> {
  try {
    const db = await getDb();
    const row = await db.get(store, eventId);
    if (!row || row.userId !== userId) return null;
    return row as PodiumDB[K]["value"];
  } catch {
    return null;
  }
}

async function writeScoped<K extends UserScopedStore>(
  store: K,
  row: PodiumDB[K]["value"],
): Promise<void> {
  try {
    const db = await getDb();
    await db.put(store, row);
  } catch {
    // Best effort — a failed cache write must never break the page that just rendered fine.
  }
}

/** The last GET /events/:eventId this viewer received, or null if they never have. */
export async function getCachedEventDetail(
  eventId: string,
  userId: number,
): Promise<CacheHit<EventDetail> | null> {
  const row = await readScoped("eventDetails", eventId, userId);
  return row ? { value: row.detail, lastSyncedAt: row.lastSyncedAt } : null;
}

export async function putCachedEventDetail(
  eventId: string,
  userId: number,
  detail: EventDetail,
): Promise<void> {
  await writeScoped("eventDetails", {
    id: eventId,
    userId,
    lastSyncedAt: Date.now(),
    detail,
  });
}

/**
 * The last GET /events/:eventId/route this viewer received. The hit itself is what matters,
 * not the route inside it: a hit whose `value` is null means "the server told this viewer
 * this event has no route", which is a different thing from "never fetched" (no hit) and must
 * render as the empty state rather than as a missing cache.
 */
export async function getCachedRoute(
  eventId: string,
  userId: number,
): Promise<CacheHit<EventRoute | null> | null> {
  const row = await readScoped("eventRoutes", eventId, userId);
  return row ? { value: row.route, lastSyncedAt: row.lastSyncedAt } : null;
}

export async function putCachedRoute(
  eventId: string,
  userId: number,
  route: EventRoute | null,
): Promise<void> {
  await writeScoped("eventRoutes", { id: eventId, userId, lastSyncedAt: Date.now(), route });
}

export async function getCachedParticipants(
  eventId: string,
  userId: number,
): Promise<CacheHit<CachedParticipant[]> | null> {
  const row = await readScoped("eventParticipants", eventId, userId);
  return row ? { value: row.participants, lastSyncedAt: row.lastSyncedAt } : null;
}

export async function putCachedParticipants(
  eventId: string,
  userId: number,
  participants: CachedParticipant[],
): Promise<void> {
  await writeScoped("eventParticipants", {
    id: eventId,
    userId,
    lastSyncedAt: Date.now(),
    participants,
  });
}

/**
 * The last live positions actually received. Deliberately kept: reopening the live map with
 * the server down should show where everyone was at the last fix, timestamped, rather than an
 * empty map — every rider marker already carries its own `recordedAt` for the UI to age.
 */
export async function getCachedLiveRiders(
  eventId: string,
  userId: number,
): Promise<CacheHit<{ riders: LiveRider[]; paused: boolean }> | null> {
  const row = await readScoped("eventLive", eventId, userId);
  return row
    ? { value: { riders: row.riders, paused: row.paused }, lastSyncedAt: row.lastSyncedAt }
    : null;
}

export async function putCachedLiveRiders(
  eventId: string,
  userId: number,
  riders: LiveRider[],
  paused: boolean,
): Promise<void> {
  await writeScoped("eventLive", {
    id: eventId,
    userId,
    lastSyncedAt: Date.now(),
    riders,
    paused,
  });
}

/**
 * Rider Statistics cache. `scope` is `"me"` for the personal payload, or
 * `"leaderboard:{category}:{period}:{year}:{country}"` for one leaderboard view — every scope
 * a viewer opens gets its own row, so switching category/period/year/country never shows a
 * flash of the wrong data while the network catches up. `payload` is stored opaque (whatever
 * shape statisticsStore.ts last received) rather than typed here, the same way `eventLive`
 * above stores its riders array without local-db.ts knowing what a rider looks like.
 */
export async function getCachedStatistics<T>(
  scope: string,
  userId: number,
): Promise<CacheHit<T> | null> {
  const row = await readScoped("statistics", scope, userId);
  return row ? { value: row.payload as T, lastSyncedAt: row.lastSyncedAt } : null;
}

export async function putCachedStatistics<T>(
  scope: string,
  userId: number,
  payload: T,
): Promise<void> {
  await writeScoped("statistics", { id: scope, userId, lastSyncedAt: Date.now(), payload });
}

/**
 * Sign-out: drop every user-scoped ride cache. Deliberately clears ALL rows, not just the
 * departing rider's — the next person to sign in on this device gets a clean slate either way,
 * and "delete everything" cannot be defeated by a row written with the wrong userId. The
 * per-read userId check above is what protects the data if this never runs.
 *
 * The v1 `events` list cache is NOT touched here: eventsStore.clearMyRides() already clears
 * its "mine" bucket on sign-out, and the "guest" bucket is public data belonging to nobody.
 */
export async function clearUserScopedCache(): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(USER_SCOPED_STORES, "readwrite");
    await Promise.all([...USER_SCOPED_STORES.map((name) => tx.objectStore(name).clear()), tx.done]);
  } catch {
    // Best effort — a failed cache clear must never break sign-out.
  }
}

/**
 * Full-logout nuke: empty EVERY object store in podium-db — the v1 `events` list cache
 * (both the "mine" and "guest" buckets) and the four v2 user-scoped ride caches. Clears the
 * contents rather than deleting the database, so the open connection stays valid and there is
 * no `deleteDatabase` "blocked" edge case. Best effort, like everything else here.
 */
export async function clearAllCaches(): Promise<void> {
  try {
    const db = await getDb();
    const names = Array.from(db.objectStoreNames);
    if (names.length === 0) return;
    const tx = db.transaction(names, "readwrite");
    await Promise.all([...names.map((name) => tx.objectStore(name).clear()), tx.done]);
  } catch {
    // IndexedDB unavailable, disabled, or a transaction failure — sign-out proceeds regardless.
  }
}
