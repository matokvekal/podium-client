/**
 * Event detail
 *
 * Route:    /events/:eventId
 * Loads:    GET /events/:eventId — respects the event's visibility settings. The route map
 *           comes from the real GET /events/:eventId/route (via store/resultsStore.ts) and
 *           the rider list from the real GET /events/:eventId/participants — no mock data.
 * Actions:  owner: edit details, move through the status workflow, cancel
 * State:    the loaded event, an inline edit form toggle
 * Calls:    GET /events/:eventId, PATCH /events/:eventId, PATCH /events/:eventId/status,
 *           DELETE /events/:eventId (soft delete — sets status to cancelled)
 *
 * The rider list is name-sorted only — no sort/category picker, no per-rider time/place/DNF
 * status, no split times. This app is rides-only for
 * now, not a timed competition.
 *
 * `displayStatus` (computed below, after the null-guard) shows an event as "finished" once its
 * end time has passed, even if the real server status hasn't caught up — asked for directly
 * ("after date passed ... it can be changed"). Purely a display computation, recomputed fresh
 * every load; there's no server cron to actually flip the stored status, and this never writes
 * anything back. Manually clicking "Finish" (via `changeStatus`) still does a real PATCH.
 *
 * This is the hub: everything about one event is reachable from here, including its route
 * and results directly inline — no separate "view results" page/click-through. It also
 * applies the event's display_mode to the whole document while it is open, so opening a race
 * switches the interface to competition styling and leaving it switches back.
 *
 * Reachable without signing in — GET /events/:eventId takes an optional viewer now, so a
 * public event opens for a guest the same as its card does on the home screen. A cached
 * summary (from lib/local-db.ts, written whenever this event appeared in a list) paints
 * instantly while the real fetch is still in flight, and stays on screen if that fetch
 * fails — "isOwner" is simply false for anyone who isn't signed in as the owner, which
 * already hides every management action below without any extra auth check here.
 *
 * Visuals: redesigned from a neon "cockpit" skin to a clean hero-photo-style layout, matching
 * a reference screenshot supplied directly — full-bleed colored hero (no real cover-image
 * field exists yet, see event-visuals.ts's placeholderColorVar) with the date/status pinned to
 * its corners and the name/organizer overlaid at the bottom, then a stats row, a tags row
 * (status/visibility/difficulty), owner actions, an at-a-glance card, conditions, route
 * preview, riders, and a sticky bottom CTA for a browsing rider. The previous cockpit-styled
 * version is kept at src/_backup-cockpit-design/EventDetailPage.tsx.bak, asked for directly.
 */

import {
  Accessibility,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Circle,
  Coffee,
  Download,
  Link2,
  MapPin,
  MapPinned,
  Mountain,
  Navigation,
  Pencil,
  Play,
  Settings,
  Share2,
  Ticket,
  Truck,
  UserCog,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { distanceIconFor } from "../app/ActivityIcons";
import { Avatar } from "../app/Avatar";
import { CalorieEstimator } from "../app/CalorieEstimator";
import { ElevationProfile } from "../app/ElevationProfile";
import { ExpandableName } from "../app/ExpandableName";
import { eventCoverBackground, FIGMA_TAG_LABEL, figmaStatus } from "../app/event-visuals";
import { LiveTracking } from "../app/LiveTracking";
import { OptionalFeatureBoundary } from "../app/OptionalFeatureBoundary";
import { PromoteMessage } from "../app/PromoteMessage";
import { RideChatButton, useRideChatUnread } from "../app/RideChatButton";
import { RideDescription } from "../app/RideDescription";
import { RideStopsSection } from "../app/RideStopsSection";
import { RouteWeatherSection } from "../app/RouteWeatherSection";
import { SafetyChecklistLink } from "../app/SafetyChecklistLink";
import { useOwnerAvatar } from "../app/useOwnerAvatar";
import { useOwnerCover } from "../app/useOwnerCover";
import { useRideStops } from "../app/useRideStops";
import { WindStrip } from "../app/WindStrip";
import { useAuth } from "../auth/AuthContext";
import { InvitationView } from "../invitation/InvitationView";
import { automationSummary } from "../lib/automation";
import { ApiError, apiRequest } from "../lib/api-client";
import { arrivalLabel, isAutoArrival } from "../lib/arrival";
import { canAddToCalendar, downloadEventIcs } from "../lib/calendar-ics";
import { config } from "../lib/config";
import { useConnectivityStore } from "../lib/connectivity";
import { inviteGreeting } from "../lib/invite-greeting";
import { dayGroupOrder, shareLinkPath } from "../lib/link-group";
import {
  type CachedParticipant,
  type EventDetail,
  type EventStatus,
  type EventSummary,
  getCachedEvent,
  getCachedEventDetail,
  getCachedParticipants,
  putCachedEventDetail,
  putCachedParticipants,
  viewerKey,
} from "../lib/local-db";
import { googleMapsUrl, wazeUrl } from "../lib/nav-links";
import { organizerDisplay } from "../lib/promote";
import { canOpenRideChat } from "../lib/ride-chat";
import { estimateDurationMin, formatDuration, formatEstimatedDuration } from "../lib/ride-duration";
import { resolveRideImage, useRideImagePending, useRideImages } from "../lib/ride-images-dynamic";
import { LEVELS, levelHeadingFor, levelLabelFor } from "../lib/rider-level";
import {
  type EventRouteVideo,
  fetchEventRouteVideo,
  formatVideoDuration,
} from "../lib/route-video";
import { SURFACE_TYPE_ICON, SURFACE_TYPE_LABEL } from "../lib/surface-types";
import {
  asTerrainGrade,
  TERRAIN_GRADES,
  terrainApplies,
  terrainDescriptionFor,
  terrainLabelFor,
} from "../lib/terrain-grade";
import { formatLocalClockParts, formatLocalDateTime } from "../lib/time";
import {
  buildGpxFile,
  downloadGpxFile,
  downloadOriginalGpx,
  gpxFilenameFor,
} from "../lib/track-gpx";
import {
  asRouteDifficulty,
  asTrailSeason,
  asTrailShade,
  ROUTE_DIFFICULTY_LABEL,
  TRAIL_SEASON_LABEL,
  TRAIL_SHADE_LABEL,
  trailMetadataApplies,
} from "../lib/trail-metadata";
import { type DayForecast, getForecastForDate } from "../lib/weather";
import { getEventExtras, useEventExtrasStore } from "../store/eventExtrasStore";
import { useEventsStore } from "../store/eventsStore";
import { useInvitedEventsStore } from "../store/invitedEventsStore";
import { reportRideConfirmation } from "../store/liveLocationStore";
import { useResultsStore } from "../store/resultsStore";
import styles from "./EventDetailPage.module.css";

// The full-screen track-video player — only downloaded when a rider actually opens a video.
const RouteVideoOverlay = lazy(() =>
  import("../app/RouteVideoOverlay").then((m) => ({ default: m.RouteVideoOverlay })),
);

// For the hero date badge (month/day shown as two separate stacked lines, not one combined
// string) — kept as two formatters, not one, so there's no risk of the field-order bug
// formatLocalDateTime hit (lib/time.ts's own doc comment).
const heroMonthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const heroDayFormat = new Intl.DateTimeFormat(undefined, { day: "2-digit" });

/**
 * A low, smooth-roofed sedan in the same 24px outline style as the lucide icons around it (lucide's
 * own Car is a boxy hatchback). A generic body shape drawn here — deliberately not any brand's
 * logo, and not the Waze logo either, which is a brand asset we do not have a licence for.
 */
function SedanIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 15.5v-2c0-.8.5-1.3 1.3-1.5L6.2 11.3C7.4 9.4 9.5 8.2 12 8.2h1.4c2 0 3.5.8 4.9 2.2l2.4 1.2c.8.3 1.3.9 1.3 1.7v2.2M2 15.5h2.1M8.5 15.5h7.1M19.9 15.5H22" />
      <circle cx="6.3" cy="16" r="2.2" />
      <circle cx="17.7" cy="16" r="2.2" />
    </svg>
  );
}

// The qrcode package is real weight for a sheet most sessions never open — lazy, same as
// the route map (app/RideStopsSection.tsx lazy-loads RouteMap).
const ShareEventSheet = lazy(() =>
  import("../app/ShareEventSheet").then((m) => ({
    default: m.ShareEventSheet,
  })),
);

/** Organizer-only and rarely opened, so it stays out of the page's bundle — same lazy
 *  treatment ShareEventSheet gets above. */
const ConnectRidesSheet = lazy(() =>
  import("../app/ConnectRidesSheet").then((m) => ({ default: m.ConnectRidesSheet })),
);

// EventDetail (the GET /events/:eventId shape) and CachedParticipant (one
// GET /events/:eventId/participants row — name/bib for the list, plus the approval and arrival
// axes the organizer sees) both live in lib/local-db.ts now. They are what gets persisted for
// offline use, so defining them there is what keeps the cache and this page from drifting
// apart. Nothing on either is inferred: every field comes straight off the server row
// (participant.controller.ts's toParticipantSummary).

/**
 * The organizer's quick-edit reduces each rider to two booleans, because that is what the
 * pencil actually offers: "cleared to ride?" and "turned up?". Both derive from real server
 * values only — these are the SAME readings the read-only badges below use, so the checkbox
 * state and the label can never disagree.
 */
function isApproved(registrationStatus: string): boolean {
  // "registered" is a rider on an event that needs no approval: already cleared. See
  // approvalStatus() below, which labels both the same way for the same reason.
  return registrationStatus === "approved" || registrationStatus === "registered";
}

function hasArrived(attendanceStatus: string): boolean {
  // "started" means they turned up AND set off — arrived, and then some. Treating it as
  // arrived is what stops the pencil from offering to "un-arrive" a rider already on the road.
  return attendanceStatus === "present" || attendanceStatus === "started";
}

/** One rider's unsaved edit — booleans, not server statuses, until Save translates them. */
interface RiderDraft {
  approved: boolean;
  arrived: boolean;
}

/**
 * "What status is this event actually showing as right now" — the server computes it
 * (event.effectiveStatus, see event.service.ts's computeEffectiveStatus) so every client
 * agrees without a cron job writing the real status back; the local past-due calc is the
 * fallback for the instant a cached summary is painted before the real fetch resolves.
 *
 * Module scope because both the render and the organizer quick-edit's finished-event lock need
 * the same answer, and two copies of this rule would eventually disagree.
 */
function computeDisplayStatus(event: EventDetail): {
  displayStatus: EventStatus;
  isPastDue: boolean;
} {
  const scheduledEnd = event.endsAt ?? event.startsAt;
  const isPastDue =
    scheduledEnd != null &&
    new Date(scheduledEnd) < new Date() &&
    event.status !== "finished" &&
    event.status !== "cancelled" &&
    event.status !== "live";
  return {
    displayStatus: event.effectiveStatus ?? (isPastDue ? "finished" : event.status),
    isPastDue,
  };
}

function draftFromServer(rider: CachedParticipant): RiderDraft {
  return {
    approved: isApproved(rider.registrationStatus),
    arrived: hasArrived(rider.attendanceStatus),
  };
}

// "auto" is an arrival the rider's own GPS produced (attendanceSource "auto") — the accent colour,
// so it is told apart from the green "ok" of an arrival an organizer ticked. See lib/arrival.ts.
type StatusTone = "ok" | "auto" | "warn" | "bad";
interface RiderStatus {
  text: string;
  tone: StatusTone;
}

/**
 * The two organizer-only status lines per rider. Every label maps a value the server actually
 * sends (participant.controller.ts's toParticipantSummary, db/types.ts's REGISTRATION_STATUSES
 * / ATTENDANCE_STATUSES) — an unrecognised value is shown verbatim rather than guessed into
 * one of the buckets, so a new server status can never be silently mislabelled "Approved".
 */
function approvalStatus(registrationStatus: string): RiderStatus {
  switch (registrationStatus) {
    // "registered" is what a rider gets on an event that does NOT require approval, and
    // "approved" is what the organizer's approve action sets. For the only question this line
    // answers — is this rider cleared to ride? — both are yes. They stay distinct everywhere
    // else; this is presentation, not a merged field.
    case "registered":
    case "approved":
      return { text: "✓ Approved", tone: "ok" };
    case "waiting_approval":
      return { text: "Pending approval", tone: "warn" };
    case "rejected":
      return { text: "Rejected", tone: "bad" };
    default:
      return { text: registrationStatus, tone: "warn" };
  }
}

function mergeParticipantStatus(previous: EventDetail | null, incoming: EventDetail): EventDetail {
  const prev = previous?.myParticipant;
  const next = incoming.myParticipant;

  // Approval is monotonic in this UI flow: there is no "unapprove back to pending" action.
  // If a stale poll response arrives right after an approved read, keep approved to avoid
  // a visible green->pending bounce for the same participant row.
  if (
    prev &&
    next &&
    prev.id === next.id &&
    prev.registrationStatus === "approved" &&
    next.registrationStatus === "waiting_approval"
  ) {
    return {
      ...incoming,
      myParticipant: {
        ...next,
        registrationStatus: "approved",
      },
    };
  }

  return incoming;
}

/** Mirrors the server's transition graph (event.service.ts): published (and any older event
 * still sitting in registration_open/ready) can go straight to live — those two are optional
 * waypoints, not required steps before Go Live.
 *
 * `draft` is deliberately absent, and there is no Publish action anywhere in this app. Create
 * is a single step: POST /events returns an event already published, so draft is not a state
 * this client produces, transitions out of, or compensates for. Asked for directly ("why i
 * need button PUBLISH At all?"). An event that somehow arrives here as a draft therefore shows
 * no start action — that is a server-side inconsistency to report, and quietly patching it
 * from the client would only hide it. */
const NEXT_STATUS: Partial<Record<EventStatus, { status: EventStatus; label: string }>> = {
  published: { status: "live", label: "Start — go live" },
  registration_open: { status: "live", label: "Start — go live" },
  ready: { status: "live", label: "Start — go live" },
  live: { status: "finished", label: "Finish" },
};

const CANCELLABLE: EventStatus[] = ["draft", "published", "registration_open", "ready", "live"];

// The cache only ever holds the summary shape (whatever a list screen last saw) — the
// fields a list never has (description, requiresBib, finishedAt, isOwner) get an honest
// "unknown yet" default until the real fetch resolves and replaces this.
// The real fetch is what normally decides isOwner; while it's still in flight, fall back to
// the same profile.id === ownerId check EventTile.tsx already uses on the tile itself, so a
// cached "my ride" doesn't look read-only for the instant before the real fetch resolves.
function detailFromCachedSummary(summary: EventSummary, viewerId: number | null): EventDetail {
  // A plain list row has only `ownerId`, but the object cached straight from a POST /events /
  // status-transition response is a full EventDetail — it carries the real `owner`, `isOwner`
  // and `myParticipant`. Keep those when present so a freshly created event opens looking like
  // the owner's own event, not a stranger's, before the network refetch resolves.
  const rich = summary as Partial<EventDetail>;
  return {
    ...summary,
    requiresBib: rich.requiresBib ?? false,
    description: rich.description ?? null,
    finishedAt: rich.finishedAt ?? null,
    isOwner: rich.isOwner ?? (viewerId != null && viewerId === summary.ownerId),
    owner: rich.owner ?? null,
    requiresApproval: rich.requiresApproval ?? false,
    isPaused: rich.isPaused ?? false,
    effectiveStatus: rich.effectiveStatus ?? summary.status,
    showParticipants: rich.showParticipants ?? true,
    showLiveLocations: rich.showLiveLocations ?? true,
    myParticipant: rich.myParticipant ?? null,
    // A list summary carries no capacity — honest "not full, count unknown" until the real
    // GET /events/:eventId replaces this. The cap stays null rather than falling back to a
    // default: it is owner-only server-side, so a guessed 50 would flash a ceiling that is
    // both wrong for a raised account and shown to people who must not see one at all.
    participantCount: rich.participantCount ?? 0,
    maxParticipants: rich.maxParticipants ?? null,
    isFull: rich.isFull ?? false,
  };
}

export function EventDetailPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectMessage = (location.state as { message?: string } | null)?.message ?? null;
  const { profile, status: authStatus } = useAuth();
  // "signed-in" specifically, not "not signed-out": during the cold-start "loading" phase there
  // is no bearer token to send yet, so an authenticated-only request made now would 401 for the
  // wrong reason. Every auth-gated fetch on this page waits for this.
  const signedIn = authStatus === "signed-in";
  // Which rider these offline caches belong to. Every read is scoped to it, so a cached ride
  // can never be served to a different account — see lib/local-db.ts.
  const viewerId = viewerKey(profile?.id);
  // Bumps once when the server goes from unreachable to reachable, re-running the loads below.
  const reconnectNonce = useConnectivityStore((s) => s.reconnectNonce);
  const extrasByEvent = useEventExtrasStore((s) => s.byEvent);
  // Called unconditionally, here, before this component's several early returns below
  // (loading/error/not-found) — a hook placed after those would be skipped on some renders and
  // called on others, which is exactly React error #310 (2026-09-29 incident: this was
  // originally placed much further down, past those returns, and crashed the whole page for
  // every rider once the event finished loading).
  const rideImages = useRideImages();

  const [event, setEvent] = useState<EventDetail | null>(null);
  // The ride's track flyover video (lib/route-video.ts) — logged-in riders only, so it is never
  // fetched for a guest. Null = no video (or not loaded yet); the button simply isn't drawn.
  const [routeVideo, setRouteVideo] = useState<EventRouteVideo | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  // Cover still unresolved (catalog loading, key not in the compiled list): placeholder, not the default.
  const rideCoverPending = useRideImagePending(event?.rideImageKey);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Which consequential action (go live / finish / leave) is awaiting an in-place confirm tap —
  // replaces the window.confirm() popups asked to be swapped for real UI ("not just simple
  // alert"). null means the normal action button(s) show; otherwise the owner-actions row (or,
  // for "leave", the rider's own sticky bottom bar) swaps to a small message + Cancel/Confirm
  // pair for that one action.
  const [confirming, setConfirming] = useState<"live" | "finish" | "leave" | null>(null);
  // Opens with the share sheet up when arriving from "Share ride" right after creating it.
  const [shareOpen, setShareOpen] = useState(
    () => (location.state as { openShare?: boolean } | null)?.openShare === true,
  );
  // The invitation is the default face of a ride; ?view=details is the full page.
  const [searchParams] = useSearchParams();
  const detailsView = searchParams.get("view") === "details";
  // The invitation this rider arrived on, if they got here from a link or a QR — recorded by
  // JoinPage when the code resolved (store/invitedEventsStore.ts). Persisted rather than passed
  // in router state so a refresh, or a trip through sign-in and back, does not lose it.
  const invite = useInvitedEventsStore((state) =>
    eventId ? (state.byEventId[eventId] ?? null) : null,
  );
  // The organizer opening their own share link/QR records an invite for their own ride (the
  // by-code lookup can't tell). Once the event says they own it, clear it so it never shows
  // on the home screen.
  const ownsEvent = event?.isOwner === true;
  useEffect(() => {
    if (ownsEvent && eventId) useInvitedEventsStore.getState().removeInvite(eventId);
  }, [ownsEvent, eventId, invite]);
  const [connectOpen, setConnectOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [approvalFxPhase, setApprovalFxPhase] = useState<"idle" | "arming" | "celebrate">("idle");
  const [approvalFxProgress, setApprovalFxProgress] = useState(0);
  const previousRegistrationStatusRef = useRef<string | null>(null);

  const results = useResultsStore((state) => state.results);
  const hasRoute = results.route != null;

  // Track video metadata: only for a signed-in rider, only once the ride has a route. A failure
  // just means no button — the video is an extra, never a reason for the page to complain.
  useEffect(() => {
    if (!eventId || profile?.id == null || !hasRoute) {
      setRouteVideo(null);
      return;
    }
    let cancelled = false;
    fetchEventRouteVideo(eventId)
      .then((info) => {
        if (!cancelled) setRouteVideo(info);
      })
      .catch(() => {
        if (!cancelled) setRouteVideo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, profile?.id, hasRoute]);
  const videoLength = formatVideoDuration(routeVideo?.video?.durationS);
  const resultsLoading = useResultsStore((state) => state.loading);
  const resultsError = useResultsStore((state) => state.error);
  const loadResults = useResultsStore((state) => state.loadResults);
  // The ride's stop points (sql/049) — own request, fails soft to "none" (app/useRideStops.ts),
  // so nothing else on this page waits on it or breaks with it.
  const rideStops = useRideStops(eventId);

  const [forecast, setForecast] = useState<DayForecast | null>(null);

  // The route's own start point stands in for "where this event is" — Location is free text,
  // never geocoded (see lib/weather.ts's doc comment). Silently shows nothing outside
  // Open-Meteo's ~16-day range or if the request fails; never a fabricated forecast.
  useEffect(() => {
    const start = results?.route?.points[0];
    if (!start || !event?.startsAt) {
      setForecast(null);
      return;
    }
    let cancelled = false;
    getForecastForDate(start[0], start[1], event.startsAt).then((found) => {
      if (!cancelled) setForecast(found);
    });
    return () => {
      cancelled = true;
    };
  }, [results, event?.startsAt]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reconnectNonce is a deliberate re-run trigger, not a value this effect reads — it changes only when the server goes from unreachable to reachable, which is exactly when this should refetch.
  useEffect(() => {
    // reconnectNonce: refetch the route the instant the server comes back, without the
    // viewer having to reload or navigate away and return.
    if (eventId) loadResults(eventId, viewerId);
  }, [eventId, loadResults, viewerId, reconnectNonce]);

  // Real rider list/count — same best-effort GET /events/:eventId/participants call
  // LiveEventPage.tsx's roster already makes (gated server-side by show_participants; a viewer
  // without permission just gets a 403, handled by an honest "unavailable" placeholder below).
  //
  // This used to show a full mock rider list (results.riders, from lib/mock-results.ts,
  // unconditional on every event) and a fake seedParticipantCount number in the stats row —
  // "i create ride, i didnt add riders but how i do see riders, its bug," flagged as the most
  // important one, direct. That mock is gone (BUGS.md "Remove fake/mock riders"): `realRoster`
  // is `null` until this resolves (or forever, if this viewer truly can't see it — an honest
  // placeholder shows then) and a real (possibly empty) array the instant it does; the render
  // below only ever shows realRoster, including an honest "no riders yet" for an empty one,
  // rather than ever faking names for people who never joined.
  const [realRiderCount, setRealRiderCount] = useState<number | null>(null);
  const [realRoster, setRealRoster] = useState<CachedParticipant[] | null>(null);
  // Pending-approval count, same fetch — surfaced as a badge below so the organizer notices a
  // join request without having to remember to check the Participants page. "Approve/reject"
  // itself already existed there (EventParticipantsPage.tsx); this just makes it visible from
  // the hub too — "if i request to join the creator need to see me request," asked for
  // directly.
  const [pendingCount, setPendingCount] = useState(0);
  // --- organizer quick-edit ---------------------------------------------------------------
  // A shortcut, not a replacement: EventParticipantsPage.tsx remains the full participants
  // screen (add/edit/remove, per-rider approve/reject, search). This exists so the common
  // event-day job — tick several riders off as approved/arrived — doesn't need a trip to
  // another page. Owner-only, and off entirely once the event is finished.
  const [editMode, setEditMode] = useState(false);
  // Keyed by participant id. Only riders the organizer actually touched need to be here, but
  // seeding every rider on entry keeps the render dead simple (no per-row fallback lookup) and
  // the diff at Save is what decides which ones are really changes.
  const [draft, setDraft] = useState<Record<number, RiderDraft>>({});
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Read by the background roster poll below. Deliberately a ref and NOT a dependency of that
  // effect: the effect clears the roster to null on every run, so re-running it on entering
  // edit mode would blank the very list the drafts were just seeded from.
  const editModeRef = useRef(false);
  editModeRef.current = editMode;
  // Polled, not one-shot — "we will not use soket so puling can be every 2-3 minutes," asked
  // for directly: there's no push channel for "a rider just requested to join," so this page
  // re-pulls on config.backgroundPollIntervalMs while it's open rather than only checking once
  // on load. Same setInterval/cleanup shape as LiveEventPage.tsx's position poll, just a much
  // longer interval since this isn't time-critical the way live tracking is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reconnectNonce is a deliberate re-run trigger, not a value this effect reads — it changes only when the server goes from unreachable to reachable, which is exactly when this should refetch.
  useEffect(() => {
    if (!eventId) return;
    // Signed out there is nothing to poll for: GET /events/:eventId/participants is
    // requireAuth (participant.routes.ts), and listParticipantsForViewer would refuse an
    // anonymous viewer even if it weren't — a guest can never see a start list. Asking anyway
    // bought a guaranteed 401 every poll interval, which is what used to boot a stranger out
    // of a public ride and back to the login screen. The roster simply renders its
    // "unavailable" placeholder, which is the truth for them.
    if (!signedIn) {
      setRealRiderCount(null);
      setRealRoster(null);
      setPendingCount(0);
      return;
    }
    let cancelled = false;
    setRealRiderCount(null);
    setRealRoster(null);
    setPendingCount(0);

    // Set once the roster has been applied from EITHER source, so a slow IndexedDB read can
    // never land on top of a fresher network response. A plain local, not state: it only has to
    // survive until this effect is torn down, and it must be readable synchronously.
    let applied = false;

    function apply(list: CachedParticipant[]) {
      applied = true;
      setRealRiderCount(list.length);
      setRealRoster(list);
      setPendingCount(list.filter((p) => p.registrationStatus === "waiting_approval").length);
    }

    async function poll() {
      if (!eventId) return;
      // Frozen during quick-edit: a background refresh landing mid-edit would move the baseline
      // the Save diff is computed against, and could silently turn "no change" into a change
      // (or the reverse). Save refetches immediately afterwards, so nothing is missed — the
      // list is at most one poll interval stale while the pencil is open.
      if (editModeRef.current) return;
      try {
        const list = await apiRequest<CachedParticipant[]>(`/events/${eventId}/participants`);
        if (cancelled) return;
        apply(list);
        // Persist the roster WITH both status axes, so an offline reopen still shows who is
        // approved and who has arrived — not just a list of names.
        void putCachedParticipants(eventId, viewerId, list);
      } catch {
        // Either this viewer may not see the list (403 — a real answer, and the honest
        // "unavailable" placeholder below is correct for it), or the server is unreachable.
        // Neither is a reason to throw away a roster this device already has: whatever is on
        // screen stays, and a later poll replaces it. Nothing is fabricated here — an empty
        // cache still renders the placeholder, never invented riders.
      }
    }

    // Cache first: the last roster this viewer actually received, painted before the network
    // is attempted, so a reopen with the server down is populated rather than "unavailable".
    void (async () => {
      const cached = await getCachedParticipants(eventId, viewerId);
      // Skipped if the network already answered — it winning the race with IndexedDB is a good
      // outcome, and older data must not overwrite fresher.
      if (cached && !cancelled && !applied) apply(cached.value);
    })();

    void poll();
    const id = window.setInterval(poll, config.backgroundPollIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // reconnectNonce: pull a fresh roster as soon as the server is back.
  }, [eventId, viewerId, signedIn, reconnectNonce]);

  // Real start list, name-sorted — see the fetch effect's doc comment above for why this is
  // the only rider list this page ever renders.
  const visibleRealRoster = useMemo(() => {
    if (!realRoster) return null;
    return [...realRoster].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  }, [realRoster]);

  // --- organizer quick-edit: open / cancel / toggle / save ---------------------------------

  // A finished event is read-only for participant state, full stop — no pencil, and the
  // controls cannot be reached even if the event finishes (or the past-due rule kicks in)
  // while the pencil is already open. Computed from the same rule the render uses.
  const quickEditLocked = event == null || computeDisplayStatus(event).displayStatus === "finished";

  useEffect(() => {
    if (quickEditLocked) setEditMode(false);
  }, [quickEditLocked]);

  function openQuickEdit() {
    if (!realRoster) return;
    // Seed from real server values, so an untouched rider's checkbox already shows the truth
    // and the Save diff below sees "no change" for it.
    const seeded: Record<number, RiderDraft> = {};
    for (const rider of realRoster) seeded[rider.id] = draftFromServer(rider);
    setDraft(seeded);
    setSaveError(null);
    setEditMode(true);
  }

  function cancelQuickEdit() {
    // Discard: the draft is the only place unsaved ticks ever lived, and nothing was sent.
    setDraft({});
    setSaveError(null);
    setEditMode(false);
  }

  function toggleDraft(riderId: number, axis: "approved" | "arrived") {
    setDraft((previous) => {
      const current = previous[riderId];
      if (!current) return previous;
      return { ...previous, [riderId]: { ...current, [axis]: !current[axis] } };
    });
  }

  /**
   * Save. There is no bulk participant endpoint on the server, so this reuses the three
   * per-rider endpoints that already exist and are already used by EventParticipantsPage —
   * POST .../approve, POST .../reject, PATCH .../attendance. No server contract changes.
   *
   * Only genuine changes are sent: each rider's draft is diffed against the server row it was
   * seeded from, so tapping a checkbox twice sends nothing at all.
   *
   * The two calls for one rider run in sequence (approval, then arrival); different riders run
   * in parallel. Whatever happens, the roster is refetched afterwards, because the only honest
   * thing to show after a partial failure is what the server actually holds now.
   */
  async function saveQuickEdit() {
    if (!eventId || !realRoster || quickEditLocked) return;
    setSaveBusy(true);
    setSaveError(null);

    const changed = realRoster.flatMap((rider) => {
      const wanted = draft[rider.id];
      if (!wanted) return [];
      const current = draftFromServer(rider);
      const calls: (() => Promise<unknown>)[] = [];

      if (wanted.approved !== current.approved) {
        // Unchecking "Approved" REJECTS the rider — reject is the only "not approved" write
        // the server offers, and leaving the rider untouched instead would silently ignore the
        // organizer's tap. The control is labelled so this is not a surprise.
        calls.push(() =>
          apiRequest(
            `/events/${eventId}/participants/${rider.id}/${wanted.approved ? "approve" : "reject"}`,
            { method: "POST" },
          ),
        );
      }
      if (wanted.arrived !== current.arrived) {
        // "unknown", not "dns": the organizer is undoing a check-in, not declaring the rider a
        // did-not-start. DNS stays a deliberate action on the participants page.
        calls.push(() =>
          apiRequest(`/events/${eventId}/participants/${rider.id}/attendance`, {
            method: "PATCH",
            body: { status: wanted.arrived ? "present" : "unknown" },
          }),
        );
      }
      return calls.length > 0 ? [calls] : [];
    });

    let failed = 0;
    if (changed.length > 0) {
      const outcomes = await Promise.allSettled(
        changed.map(async (calls) => {
          for (const run of calls) await run();
        }),
      );
      failed = outcomes.filter((o) => o.status === "rejected").length;
    }

    // Refetch: the server is the only thing that knows what actually landed.
    let fresh: CachedParticipant[] | null = null;
    try {
      fresh = await apiRequest<CachedParticipant[]>(`/events/${eventId}/participants`);
      setRealRiderCount(fresh.length);
      setRealRoster(fresh);
      setPendingCount(fresh.filter((p) => p.registrationStatus === "waiting_approval").length);
      void putCachedParticipants(eventId, viewerId, fresh);
    } catch {
      // Offline or unreachable. What is on screen stays; the failure below (if any) still gets
      // reported, and the poll picks the roster back up once the pencil closes.
    }

    if (failed > 0) {
      setSaveError(
        failed === 1
          ? "One rider could not be updated. The list below shows the current server state."
          : `${failed} riders could not be updated. The list below shows the current server state.`,
      );
      // Stay in edit mode, reseeded from the fresh truth, so a retry starts from reality
      // rather than from a draft that half-applied.
      if (fresh) {
        const reseeded: Record<number, RiderDraft> = {};
        for (const rider of fresh) reseeded[rider.id] = draftFromServer(rider);
        setDraft(reseeded);
      }
    } else {
      setDraft({});
      setEditMode(false);
    }
    setSaveBusy(false);
  }

  const load = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);

    // Best available cached truth, in order. A full cached DETAIL is the real thing: it was a
    // GET /events/:eventId response to this very viewer, so isPaused/requiresApproval/
    // showParticipants and — the one that actually matters — myParticipant are the rider's own
    // real membership and approval state, not guesses.
    const cachedDetail = await getCachedEventDetail(eventId, viewerId);
    if (cachedDetail) {
      setEvent((previous) =>
        previous && previous.id === cachedDetail.value.id ? previous : cachedDetail.value,
      );
      setLoading(false);
    }

    // Only if this ride has never been opened on this device does the list-cached SUMMARY
    // stand in. It is a weaker source (see detailFromCachedSummary's honest defaults) and is
    // now a genuine last resort rather than the primary offline path it used to be.
    const cached = cachedDetail ? null : await getCachedEvent(eventId);
    if (cached) {
      const asDetail = detailFromCachedSummary(cached, profile?.id ?? null);
      // The cache paint exists to fill an EMPTY screen while the real fetch is in flight — it
      // is never an update. Writing it unconditionally is what let a stale summary walk a
      // started ride backwards: refreshing (or landing back here from the live screen) could
      // repaint "published" over a live event and put START back on screen for a ride already
      // under way. Anything already in state came from the server or from a transition this
      // page just performed, so it outranks the cache by definition — keep it.
      setEvent((previous) => (previous && previous.id === asDetail.id ? previous : asDetail));
      setLoading(false);
    }

    try {
      const found = await apiRequest<EventDetail>(`/events/${eventId}`);
      setEvent((previous) => mergeParticipantStatus(previous, found));
      // Tell the live-location tracker what a REAL server response says about this ride — never
      // from the cache paints above, which is the whole fix for a rider whose location silently
      // stopped transmitting despite being genuinely registered (see LiveLocationProvider.tsx).
      reportRideConfirmation(eventId, found.status, found.effectiveStatus, found.myParticipant);
      // Keep Zustand and the cache in step with the server response, not just this component
      // — the same single write path every status transition uses.
      useEventsStore.getState().upsertRide(found);
      // The offline copy of this ride, refreshed. Written only from a real server response.
      void putCachedEventDetail(eventId, viewerId, found);
    } catch (err) {
      // Cached data is on screen — a failed refresh must never blank it out. The global
      // OFFLINE banner (app/OfflineBanner.tsx) is what tells the rider it is last-synced.
      if (cachedDetail || cached) return;
      setError(
        err instanceof ApiError && err.status === 403
          ? "This event is private."
          : err instanceof ApiError && err.status === 404
            ? "Event not found."
            : "Could not load this event.",
      );
    } finally {
      setLoading(false);
    }
  }, [eventId, profile?.id, viewerId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reconnectNonce is a deliberate re-run trigger, not a value this effect reads — it changes only when the server goes from unreachable to reachable, which is exactly when this should refetch.
  useEffect(() => {
    void load();
    // reconnectNonce re-runs this the moment the server comes back, so the page refreshes
    // itself out of its cached state without the rider touching anything.
  }, [load, reconnectNonce]);

  // Approval has no push channel yet. While this rider is waiting_approval, re-pull this
  // event detail in the background so the CTA/status flips to approved without a manual reload.
  useEffect(() => {
    if (!eventId) return;
    if (event?.myParticipant?.registrationStatus !== "waiting_approval") return;

    let cancelled = false;
    // Captured so the nested async function keeps the non-undefined narrowing from the guard
    // above — TypeScript drops it across the closure boundary.
    const id = eventId;
    async function pollPendingApproval() {
      try {
        const found = await apiRequest<EventDetail>(`/events/${id}`);
        if (cancelled) return;
        setEvent((previous) => mergeParticipantStatus(previous, found));
        reportRideConfirmation(id, found.status, found.effectiveStatus, found.myParticipant);
        useEventsStore.getState().upsertRide(found);
        void putCachedEventDetail(id, viewerId, found);
      } catch {
        // Keep current UI state; a later poll will retry.
      }
    }

    void pollPendingApproval();
    const timer = window.setInterval(pollPendingApproval, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [eventId, event?.myParticipant?.registrationStatus, viewerId]);

  // Approval dopamine: if this rider's approval lands and they haven't seen it yet on this
  // device, show a short 2s arming bar and then a subtle celebration chip.
  useEffect(() => {
    const eventKey = event?.id ?? null;
    const current = event?.myParticipant?.registrationStatus ?? null;
    const previous = previousRegistrationStatusRef.current;
    previousRegistrationStatusRef.current = current;

    if (!eventKey || current !== "approved") return;
    if (approvalFxPhase !== "idle") return;

    const seenKey = `elnino.approval-seen.${eventKey}`;
    const alreadySeen = window.sessionStorage.getItem(seenKey) === "1";
    // Show this when approval is newly observed from a pending state, or first seen while
    // approved and not yet acknowledged in this browser session.
    if (alreadySeen || (previous !== "waiting_approval" && previous !== null)) return;

    let alive = true;
    setApprovalFxPhase("arming");
    setApprovalFxProgress(0);

    const t1 = window.setTimeout(() => {
      if (!alive) return;
      setApprovalFxProgress(100);
    }, 40);

    const t2 = window.setTimeout(() => {
      if (!alive) return;
      setApprovalFxPhase("celebrate");
      window.sessionStorage.setItem(seenKey, "1");
    }, 2000);

    const t3 = window.setTimeout(() => {
      if (!alive) return;
      setApprovalFxPhase("idle");
      setApprovalFxProgress(0);
    }, 6000);

    return () => {
      alive = false;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [approvalFxPhase, event?.id, event?.myParticipant?.registrationStatus]);

  // Applies the event's display mode to the whole document while this page is open, and
  // restores whatever was there before on the way out — display mode is presentation only,
  // never data or permissions (see app/display-mode.ts).
  useEffect(() => {
    if (!event) return;
    const html = document.documentElement;
    const previous = html.getAttribute("data-display-mode");
    html.setAttribute("data-display-mode", event.displayMode);
    return () => {
      if (previous) html.setAttribute("data-display-mode", previous);
      else html.removeAttribute("data-display-mode");
    };
  }, [event]);

  // The two consequential transitions (going live, and finishing/stopping) are confirmed via
  // the inline confirm bar below (see `confirming` state) rather than a window.confirm() popup
  // — asked for directly ("good ui ux like small button... not just simple alert"). The
  // earlier low-stakes steps (Open registration, Mark ready) stay one-tap.
  async function changeStatus(nextStatus: EventStatus) {
    if (!eventId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<EventDetail>(`/events/${eventId}/status`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      setEvent((previous) => mergeParticipantStatus(previous, updated));
      // The server's updated event is the authoritative state — push it into Zustand and the
      // IndexedDB cache together, not just this component. Without that, the transition lived
      // only in local state: navigating to the live page and coming back to the ride info
      // re-painted from the stale cached summary, which still said "published" — so the
      // organizer was shown "Start — go live" for a ride that had already started ("he not
      // need start since the ride already start", asked for directly). The real fetch would
      // eventually correct it, but that is a flash of the wrong button at best, and mid-ride
      // on a phone with no signal it never corrects at all.
      useEventsStore.getState().upsertRide(updated);
      // Clicking "Start — go live" only re-labeled the header button to "LIVE" before,
      // requiring a second tap to actually get there — asked for directly ("i click at go
      // live but got stary at same page... muve me to live scen"). Jump straight to the live
      // page the instant the transition succeeds.
      if (nextStatus === "live") {
        navigate(`/events/live/${eventId}`);
      }
    } catch (err) {
      // Going live is time-sensitive ("i'm about to ride") — a network hiccup shouldn't be
      // able to strand the organizer on this page staring at a "you appear to be offline"
      // banner, asked for directly ("so what? just move me if it started"). The live page's
      // own polling will just show nothing new until connectivity returns, which is a much
      // smaller problem than being stuck. Only applies to that one specific failure mode
      // (ApiError.isOffline, api-client.ts) — a real server error (403/500/etc.) still shows.
      if (nextStatus === "live" && err instanceof ApiError && err.isOffline) {
        navigate(`/events/live/${eventId}`);
        return;
      }
      setError(err instanceof ApiError ? err.message : "Could not change the event status.");
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  // Reuses the frozen POST /events/join (keyed by the event's own code) rather than a new
  // endpoint — the same call JoinPage.tsx makes for a code/QR join, just triggered from here.
  async function handleRegister() {
    if (!event) return;
    setRegisterBusy(true);
    setRegisterError(null);
    try {
      await apiRequest(`/events/join`, {
        method: "POST",
        body: { eventCode: event.code },
      });
      await load();
      // The invitation has been accepted, so it stops being one: drop it from the invited list
      // the same way JoinPage's own join() does. Without this the ride would sit in BOTH the
      // home screen's Invited section and My Rides, and the "You are invited to…" ribbon would
      // still greet a rider who is already on the start list.
      useInvitedEventsStore.getState().removeInvite(event.id);
      // Now a participant — refresh My Rides so the joined-id set (eventsStore) includes this
      // ride and it shows on the home screen's My Rides tab without a manual reload.
      void useEventsStore.getState().loadMyRides(true);
    } catch (err) {
      // The server is authoritative on capacity — a 409 carrying the EVENT_FULL token means the
      // ride filled between paint and tap. Reload so isFull / participantCount (and the gated
      // button above) catch up to the truth.
      if (
        err instanceof ApiError &&
        (err.message.includes("EVENT_FULL") || err.code === "EVENT_FULL")
      ) {
        setRegisterError("This event is full.");
        await load();
      } else {
        setRegisterError(err instanceof ApiError ? err.message : "Could not register. Try again.");
      }
    } finally {
      setRegisterBusy(false);
    }
  }

  // Self-leave for a rider who already joined (not the organizer — that's cancelEvent below).
  // Reuses the frozen POST /events/:eventId/leave endpoint; on success just re-fetches the
  // event the same way handleRegister's join does, rather than hand-patching myParticipant, so
  // this stays in sync with whatever else a fresh load would also pick up (e.g. rider count).
  //
  // On a genuinely successful leave (not on cancel/error) this event should also move off the
  // home screen's My Rides list and back onto the Invited banner, so the rider can still find
  // it and rejoin later — asked for directly. My Rides is refetched for real (the server drops
  // this event from filter=joined once left_at is set) rather than hand-filtered locally, and
  // the event is re-added to invitedEventsStore using the code/name/type already loaded here.
  async function leaveEvent() {
    if (!eventId || !event) return;
    setRegisterBusy(true);
    setRegisterError(null);
    try {
      await apiRequest(`/events/${eventId}/leave`, { method: "POST" });
      useInvitedEventsStore.getState().addInvite({
        eventId: event.id,
        code: event.code,
        name: event.name,
        type: event.type,
        invitedAt: Date.now(),
      });
      await Promise.all([load(), useEventsStore.getState().loadMyRides(true)]);
    } catch (err) {
      setRegisterError(err instanceof ApiError ? err.message : "Could not leave. Try again.");
    } finally {
      setRegisterBusy(false);
      setConfirming(null);
    }
  }

  async function cancelEvent() {
    if (!eventId) return;
    if (!window.confirm("Cancel this event? Riders will no longer be able to join.")) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<EventDetail>(`/events/${eventId}`, {
        method: "DELETE",
      });
      setEvent((previous) => mergeParticipantStatus(previous, updated));
      // Out of My Rides and its device cache right now — not only after the next refetch.
      useEventsStore.getState().removeRide(eventId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel this event.");
    } finally {
      setBusy(false);
    }
  }

  // Hero cover. event.owner.cover is the organizer's own identity once the server carries it;
  // until then this resolves to exactly what it shows today. Same chain as the list cards —
  // see app/useOwnerCover.ts and lib/user-identity.ts.
  //
  // Must stay ABOVE the loading/error/no-event early returns below: it is a hook, so it has to
  // run on every render. It tolerates a null event — there is simply no owner to resolve yet.
  const ownerCoverOptions = useOwnerCover(event?.owner?.id ?? event?.ownerId, event?.owner?.cover);
  // Same for the organizer's avatar — so an organizer viewing their own ride sees the picture
  // they chose on the account page, not just their Google photo / initial.
  const ownerAvatarProps = useOwnerAvatar(
    event?.owner?.id ?? event?.ownerId,
    event?.owner?.avatarUrl,
    event?.owner?.avatar,
  );

  // Ride chat: drawn only for someone on the ride (lib/ride-chat.ts canOpenRideChat), with its
  // unread badge refreshed once now and every ~5 min — one request, never per ride. Above the
  // early returns below so the hook order never changes.
  const canChat = signedIn && event != null && canOpenRideChat(event);
  useRideChatUnread(canChat && event ? [event.id] : [], canChat);

  if (loading) {
    return (
      <div className="row">
        <span className="spinner" aria-hidden="true" />
        <span className="muted">Loading…</span>
      </div>
    );
  }

  if (error && !event) {
    return (
      <div className="stack">
        <p className="banner banner--error" role="alert">
          {error}
        </p>
        {/* A stranger who followed an organizer's link to a ride that isn't public sees the
            same 403/404 as anyone else — the server tells nobody more than that. But for THEM
            signing in may genuinely change the answer (an invited rider, a private team ride),
            so offer it rather than leaving a dead end. `from` brings them straight back here
            afterwards, the same way the "Sign in to join" CTA below does. */}
        {!signedIn && (
          <Link className="button" to="/login" state={{ from: `/events/${eventId}` }}>
            Sign in to see this ride
          </Link>
        )}
      </div>
    );
  }

  if (!event) return null;

  // The server now computes the same "past-due counts as finished" rule (event.effectiveStatus,
  // see event.service.ts's computeEffectiveStatus) so every client agrees without a cron job
  // ever writing the real status back. Fall back to the same calc locally only for the instant
  // the cached summary is painted, before the real fetch (which always includes
  // effectiveStatus) resolves.
  const { displayStatus, isPastDue } = computeDisplayStatus(event);
  // Every organizer/management control on this page hangs off this: the viewer owns the event
  // AND is currently in Organizer mode. In Rider mode the owner sees their own event exactly
  // as a rider would (no Edit / Start / Finish / gear menu / quick-edit) — server permissions
  // are unchanged, this only hides UI. See store/userModeStore.ts.
  // Owning an event is NOT hidden by the Rider/Organizer browse toggle: if the server says
  // you own this ride (event.isOwner, from GET /events/:id), you always see it as yours and
  // can manage it. The mode toggle only simplifies the GLOBAL surfaces (create/Find-Tracks
  // entry points, the "Created" tab) — see store/userModeStore.ts.
  const showOrganizerUi = event.isOwner;
  // Who gets the pencil: the organizer, on an event that is not finished. Non-owners never
  // see it, and a finished event is read-only for every rider's state (quickEditLocked above
  // closes the editor too, if the event finishes while it is open).
  const canQuickEdit = showOrganizerUi && displayStatus !== "finished";

  // Is the viewer this ride's creator — by ANY signal the page has, not just the server's
  // `isOwner`. The server computes isOwner as events.owner_id === viewer, so it is false for a
  // legacy ride whose owner_id is null, and the cached-summary fallback above has to guess it
  // from a summary that may carry no ownerId at all (detailFromCachedSummary). Either way the
  // organizer would drop to "some other viewer" on their OWN ride, which is exactly how the
  // riders card below can vanish for the person who created it. Widening it here costs
  // nothing: every rule this feeds is a display rule, and the server re-decides all of them.
  const viewerOwnsRide =
    event.isOwner ||
    (profile?.id != null && (event.ownerId === profile.id || event.owner?.id === profile.id));

  /**
   * "even if private and not see riders, the owner (the ride creator) always can see riders,
   * but hide from other" — asked for directly.
   *
   * The creator ALWAYS sees their own start list: not the "Riders list visible" switch, not
   * `private`, not being absent from their own start list, changes that. The switch is what
   * the organizer hands to everyone ELSE, and for them it is the only gate — a ride with it
   * off shows them no riders card at all, rather than an empty one that invites a guess at
   * who is on it.
   *
   * The server enforces the same split independently (participant.service.ts's
   * listParticipantsForViewer, authz/policy.ts "event:view_participants"): a non-owner asking
   * anyway gets a 403, so this only decides what is DRAWN.
   */
  const canSeeRiders = viewerOwnsRide || event.showParticipants;

  // The organizer's meeting-point override (sql/050) wins when set — "route.points[0] = actual
  // cycling route start, meetingPoint = nearby parking lot," asked for directly. Falls back to
  // the route's own start point, exactly today's behaviour, when there is no override.
  const routePoint: [number, number] | null = event.meetingPoint
    ? [event.meetingPoint.lat, event.meetingPoint.lon]
    : (results?.route?.points[0] ?? null);
  // "not all events have team so each event can be ready if have name date /place" — asked
  // for directly, and this is where that lands: a published event offers Start outright, with
  // no extra readiness gate on top of it. No team requirement, no minimum rider count, no
  // registration window, no separate "Mark ready" step. Those three facts are collected on
  // the create form, so every event that exists already has them.
  const next = NEXT_STATUS[displayStatus];
  const wazeHref = wazeUrl(event.location, routePoint);
  // The meeting TIME, for the hero badge that already carries the date — "so no questions near
  // the date". Split from its AM/PM so the digits can sit at the day number's size (see
  // lib/time.ts). Same device-local conversion every other time on this page uses.
  const heroClock = formatLocalClockParts(event.startsAt);
  const googleMapsHref = googleMapsUrl(event.location, routePoint);
  const extras = getEventExtras(extrasByEvent, event.id);
  // Server value first — activityType is a real field on the event now (see EventSummary).
  // No "road" default any more: an event whose organizer picked no surface shows no surface,
  // rather than being labelled Road because that happened to be first in the list.
  const activityType = event.activityType ?? extras.activityType ?? null;
  const ActivityIcon = activityType ? SURFACE_TYPE_ICON[activityType] : null;
  // Distance stat icon: the bike this ride is ridden on (app/ActivityIcons.tsx), matching
  // the list card. Falls back to a ruler for run/hike and for an unset activity type.
  const DistanceIcon = distanceIconFor(activityType);
  // Same fallback chain EventCard.tsx/EventTile.tsx use on the list cards — a team or manual
  // club name the organizer explicitly picked on EventCreatePage.tsx (extras.organizerGroup)
  // wins; failing that, the real signed-in owner's name (event.ownerName — nickname, else
  // first+last, resolved server-side). An event with neither now shows NO organizer line at
  // all. There used to be a third fallback that invented a club name from the event id; that
  // is gone, because a made-up organization on a real ride is indistinguishable from the
  // truth to the rider reading it.
  // Only the "real owner" branch has a photo to show — a club/team name is not an account,
  // so there is no server avatar for it.
  const level = event.level ?? extras.level ?? null;
  // The server-persisted effective values first — GET /events/:id sends distanceKm and
  // elevationGain (the organizer's manual/imported climb, else the route's). This is the same
  // number the list card shows and the Edit form prefills, so all three agree. The device-
  // local copy (extras) and the separately-fetched route are only fallbacks for the instant
  // before the detail resolves / an older server. Null when none exists — the tile isn't drawn.
  const distanceKm = event.distanceKm ?? extras.distanceKm ?? results?.route?.distanceKm ?? null;
  const climbM =
    event.elevationGain ?? extras.climbM ?? event.climbM ?? results?.route?.elevationM ?? null;
  const levelIndex = level ? LEVELS.findIndex((l) => l.value === level) : -1;
  // Ride plan (sql/022) — server-only, no local fallback. `durationText` fills the "Est. Time"
  // tile that read a hard-coded "soon" until now; rest stops / accessibility show as chips.
  const restStops = event.restStops ?? null;
  // The ☕ chip counts the ride's real stop points when it has any; a ride without points shows
  // the organizer's typed number exactly as before. The duration estimate keeps using the typed
  // number (restStops above) — unchanged.
  const restStopsShown = rideStops.stops.length > 0 ? rideStops.stops.length : restStops;

  /** How technical the ground is (sql/038) — mtb/gravel only, where a scale exists to read it
   *  against. Orthogonal to `level` above: that one is who the ride is pitched at. */
  const terrainGrade = terrainApplies(activityType) ? asTerrainGrade(event.terrainGrade) : null;

  /** How hard the TRACK is, when it is pleasant to ride, and how shaded it is (sql/041) — mtb /
   *  gravel only, and each tile appears only when the value exists, so a road ride (or an mtb
   *  ride that never stated them) shows no empty tiles. Not `level`, not terrain. */
  const trailMeta = trailMetadataApplies(activityType)
    ? {
        routeDifficulty: asRouteDifficulty(event.routeDifficulty),
        season: asTrailSeason(event.season),
        shade: asTrailShade(event.shade),
      }
    : null;

  /** The organizer's own figure first, the app's estimate only to fill a blank, "soon" if even
   *  that is impossible. formatEstimatedDuration is what marks a derived time as derived. */
  const statedDuration = formatDuration(event.durationMin);
  const estimatedMin = statedDuration
    ? null
    : estimateDurationMin({
        distanceKm,
        climbM,
        activityType,
        terrainGrade,
        level,
        restStops,
      });
  const durationText = statedDuration || formatEstimatedDuration(estimatedMin);

  /** This ride's place in its day's shared link — "2 of 3". Derived, never a literal 1: every
   *  ride in the group renders the chip below. See lib/link-group.ts. */
  const linkedSiblings = event.linkedRides ?? [];
  const dayGroup = dayGroupOrder(
    { eventId: event.id, startsAt: event.startsAt },
    linkedSiblings.map((ride) => ({ eventId: ride.eventId, startsAt: ride.startsAt })),
  );
  // event.owner is the real thing — see EventDetail.owner. A club/team name the organizer
  // typed on the create form still wins as the DISPLAY name (it is what they chose to ride
  // under), but the avatar only ever comes from a real account, never from a club string.
  // The server-saved Organizer display name (event.organizerGroup) wins on every device; the
  // device-local team/club name is the older fallback. Display only - ownership is event.ownerId.
  const { name: organizer, custom: organizerIsCustom } = organizerDisplay(
    event.organizerGroup,
    extras.organizerGroup,
    event.owner?.name,
  );
  const organizerIsRealOwner = !organizerIsCustom && !!organizer;
  // A real account gets the full identity chain (chosen pick incl. this device's local one for
  // the owner themselves); a club/team string is not an account, so it shows only its initial.
  const organizerAvatarProps = organizerIsRealOwner
    ? { ...ownerAvatarProps, seed: ownerAvatarProps.seed ?? organizer }
    : { avatarUrl: null, identity: null, localSelection: null, seed: organizer };
  const coverBackground = eventCoverBackground(event.id, extras.coverImageDataUrl, {
    ...ownerCoverOptions,
    builtInRideImageUrl: resolveRideImage(rideImages, event.rideImageKey)?.src ?? null,
    coverPending: rideCoverPending,
    noScrim: true, // ride page hero: picture shown as is; only the text gets a dark backing
  });
  const riderCount = realRiderCount;
  // Start-list capacity. event.participantCount is the authoritative "joined" count (approved +
  // pending) from GET /events/:eventId; the roster-length poll is only a pre-fetch stand-in for
  // the instant before that resolves (a cached-summary paint has participantCount 0). The cap
  // is the event owner's entitlement, also server-resolved. All capacity math is UX only — the
  // server enforces it and 409s (EVENT_FULL) on a join that would overflow.
  const participantCount = event.participantCount || riderCount || 0;
  // Owner-only, and null for every other viewer (the server redacts it). Deliberately NOT
  // defaulted: substituting FALLBACK_LIMITS here would have declared a 60-rider ride "full"
  // for a non-owner whenever the organizer's real cap was above 50.
  const maxParticipants = event.maxParticipants;
  const eventFull =
    event.isFull || (maxParticipants != null && participantCount >= maxParticipants);
  const bucket = figmaStatus(displayStatus);
  // Only a ride someone can still turn up to is worth handing out a link to — see the share
  // button below. figmaStatus folds cancelled in with finished, which is right here: both are
  // rides nobody can join.
  const canShare = bucket !== "finished";

  /**
   * The invitation line across the top — "You are invited to Dawn Patrol at 12 Dec 2026", or
   * "Join Dawn Patrol at …" for someone who scanned a QR. See lib/invite-greeting.ts for why
   * those two read differently.
   *
   * Shown only while the invitation still stands. Once they are on the start list the greeting
   * is stale — they are not being invited any more, they are in — and a ride that is over
   * cannot be accepted at all, so both drop it. The date comes off the loaded event rather than
   * the stored invite, because the frozen by-code endpoint never sent one.
   */
  const showInvite = invite != null && !event.myParticipant && !event.isOwner && canShare;
  const inviteLine = showInvite
    ? inviteGreeting(event.name || invite.name, event.startsAt, invite.via)
    : null;
  // A ride the server closed because its date passed before anyone started it stays editable,
  // so a wrong date can be fixed (server `canReschedule`).
  const canEditNow =
    showOrganizerUi &&
    ((displayStatus !== "live" && displayStatus !== "finished") || event.canReschedule === true);
  // Who gets into the live page. The old gate here was `event.showLiveLocations` alone, which
  // hid the live map from the ride's own registered riders: show_live_locations defaults to
  // FALSE (plan/02-database-schema.md:195), so on a typical event nobody but the organizer
  // ever saw a way in. The server's actual rule is narrower than that flag suggests — per
  // 07-api-contract.md:372, GET /events/:eventId/live only 403s when the flag is off *and the
  // caller is not a member*. So a rider who joined this ride always belongs on that page, and
  // the flag only decides whether a passing non-member viewer does too.
  // `|| event.isOwner`: the owner can always reach their own live map. In Organizer mode this
  // is the "LIVE" button in the owner-actions row; in Rider mode that row is hidden, so the
  // owner falls through to the same rider-style LIVE entry below (gated on `!showOrganizerUi`).
  //
  // A rider now gets the same way in as the owner: they open the live page and see the route
  // and their own position, live. The one thing still held back is the "track other riders"
  // picker — that stays owner-only inside LiveEventPage for now (a rider never sees the other
  // riders' markers or the selection list yet).
  const canSeeLive = event.myParticipant != null || event.showLiveLocations || event.isOwner;

  // Owner never registers for their own ride; a rider who already finished/cancelled events
  // can't join either — same guard the old bottom card and sign-in link used.
  const showRiderCta =
    !event.isOwner && displayStatus !== "finished" && displayStatus !== "cancelled";

  function downloadRouteGpx() {
    const route = results.route;
    if (!route || !event) return;
    const filename = gpxFilenameFor(event.name);
    const rebuilt = () => downloadGpxFile(filename, buildGpxFile(route, event.name));
    // A track that was imported keeps its ORIGINAL file (sql/042): hand out those exact bytes.
    // Anything without one — every ordinary ride — falls back to the GPX rebuilt from the line
    // on screen.
    if (event.routeId == null) return rebuilt();
    void downloadOriginalGpx(event.routeId, filename).then((saved) => {
      if (!saved) rebuilt();
    });
  }

  const riderBar = showRiderCta && (
    <div className={styles.bottomBar}>
      {approvalFxPhase !== "idle" && (
        <div className={styles.approvalFx} data-phase={approvalFxPhase} role="status">
          {approvalFxPhase === "arming" ? (
            <>
              <span className={styles.approvalFxTitle}>Approval update incoming…</span>
              <div className={styles.approvalFxTrack} aria-hidden="true">
                <div
                  className={styles.approvalFxFill}
                  style={{ width: `${approvalFxProgress}%` }}
                />
              </div>
            </>
          ) : (
            <span className={styles.approvalFxTitle}>Approved. See you at the ride.</span>
          )}
        </div>
      )}
      {confirming === "leave" ? (
        <div className={styles.confirmBar}>
          <span className={styles.confirmMessage}>
            Leave this event? You can join again later if it still has room.
          </span>
          <div className={styles.confirmActions}>
            <button
              type="button"
              className={styles.confirmCancelBtn}
              disabled={registerBusy}
              onClick={() => setConfirming(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.confirmOkBtn}
              data-tone="danger"
              disabled={registerBusy}
              onClick={leaveEvent}
            >
              {registerBusy ? "…" : "Leave event"}
            </button>
          </div>
        </div>
      ) : event.promoteOnly && !event.myParticipant ? (
        // PROMOTE: registration is handled by the organizers, not El Nino. The server refuses
        // the join too (PROMOTE_REGISTRATION), so this is not the only line of defence.
        <span className={`${styles.ctaStatus} ${styles.promoteStatus}`}>
          <PromoteMessage
            message={event.promoteRegistrationMessage}
            linkClassName={styles.promoteLink}
          />
        </span>
      ) : !profile ? (
        <Link className={styles.ctaBtn} to="/login" state={{ from: `/events/${event.id}` }}>
          Sign in to join
        </Link>
      ) : event.myParticipant ? (
        <>
          <span className={styles.ctaStatus} data-status={event.myParticipant.registrationStatus}>
            {event.myParticipant.registrationStatus === "waiting_approval"
              ? "Pending approval"
              : event.myParticipant.registrationStatus === "rejected"
                ? "Registration rejected"
                : event.myParticipant.registrationStatus === "approved"
                  ? "Approved — see you there"
                  : "You're in"}
          </span>
          {event.myParticipant.registrationStatus !== "approved" && (
            <button
              type="button"
              className={styles.leaveBtn}
              onClick={() => setConfirming("leave")}
            >
              Leave
            </button>
          )}
        </>
      ) : eventFull ? (
        // Server validation still decides — this only stops a rider queuing for a join the
        // server will 409 (EVENT_FULL). A rider already in is handled by the branch above
        // and keeps their status + Leave.
        <button type="button" className={styles.ctaBtn} disabled>
          Event Full
        </button>
      ) : (
        <button
          type="button"
          className={styles.ctaBtn}
          disabled={registerBusy}
          onClick={handleRegister}
        >
          {registerBusy ? "Joining…" : event.requiresApproval ? "Request to join" : "I'M IN"}
        </button>
      )}
      {registerError && (
        <p className="banner banner--error" role="alert" style={{ margin: 0 }}>
          {registerError}
        </p>
      )}
    </div>
  );

  const shareSheet = shareOpen && (
    <Suspense fallback={null}>
      <ShareEventSheet
        eventName={event.name}
        eventCode={event.code}
        startsAt={event.startsAt}
        location={event.location}
        /* Connected rides share ONE link, so the sheet hands out /share/<a>-<b> and an
             invitation naming both. Absent/empty for a ride shared on its own, and then the
             sheet is byte-for-byte what it always was. Read off the detail response only —
             see EventDetail.linkedRides on why a summary copy can go stale.

             Passed STRAIGHT THROUGH, not re-mapped into {code,name,startsAt} objects:
             LinkedRide already structurally satisfies that prop, and a .map() here would
             hand the sheet a brand-new array on every render — which is exactly what the
             `groupRides` useMemo in ShareEventSheet.tsx keys on to avoid. */
        linkedRides={event.linkedRides}
        invitation={{ ride: event, canEdit: event.isOwner }}
        onClose={() => setShareOpen(false)}
      />
    </Suspense>
  );

  // Every direct link opens the invitation; results and management live behind ?view=details.
  if (!detailsView) {
    const over =
      displayStatus === "finished" || displayStatus === "cancelled" ? displayStatus : null;
    return (
      <>
        <InvitationView
          ride={event}
          route={results.route}
          rideStops={rideStops}
          wazeHref={wazeHref}
          organizer={organizer || null}
          greeting={inviteLine}
          isOwner={event.isOwner}
          liveHref={displayStatus === "live" && canSeeLive ? `/events/live/${event.id}` : null}
          detailsHref={`/events/${event.id}?view=details`}
          onShare={canShare && !over ? () => setShareOpen(true) : null}
          over={over}
          onDownloadGpx={downloadRouteGpx}
          riderBar={over ? null : riderBar}
        />
        {shareSheet}
      </>
    );
  }

  return (
    <section className={styles.page}>
      {/* The invitation, said plainly, before anything else on the page — an organizer's link
          or QR is often someone's very first contact with this app, and "You are invited to
          Dawn Patrol at 12 Dec 2026" answers what they actually want to know. Its own ribbon
          above the hero rather than text laid over the photo: a cover image can be any colour,
          and the hero's scrim is nearly clear at the top, so overlaid text would be a coin
          toss on legibility. */}
      {event.isOwner &&
        displayStatus !== "finished" &&
        displayStatus !== "cancelled" &&
        automationSummary(event, event.startsAt ?? null).map((line) => (
          <p key={line} className={styles.inviteRibbon} data-testid="automation-status">
            {line}
          </p>
        ))}
      {event.meetingInstructions && (
        <p className={styles.inviteRibbon} dir="auto">
          {event.meetingInstructions}
        </p>
      )}
      {inviteLine && (
        <p className={styles.inviteRibbon}>
          <Ticket className={styles.inviteRibbonIcon} aria-hidden="true" />
          {inviteLine}
        </p>
      )}

      {/* --- hero: colored placeholder (no real cover-image field yet, same honest-fallback
          rule as EventCard/EventTile) with the date/status pinned to its corners and the
          name/organizer overlaid at the bottom. ------------------------------------------ */}
      <div
        className={styles.hero}
        style={{
          background: coverBackground,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        {ActivityIcon && <ActivityIcon className={styles.heroWatermark} aria-hidden="true" />}
        <div className={styles.heroScrim} />

        <div className={styles.heroTop}>
          {event.startsAt ? (
            <span className={styles.dateBadge} title={formatLocalDateTime(event.startsAt)}>
              <span className={styles.dateBadgeMonth}>
                {heroMonthFormat.format(new Date(event.startsAt))}
              </span>
              <span className={styles.dateBadgeDay}>
                {heroDayFormat.format(new Date(event.startsAt))}
              </span>
              {/* The meeting time, read off the badge at a glance like a clock face rather
                  than hunted for in the info strip further down the page. */}
              {heroClock && (
                <span className={styles.dateBadgeTime}>
                  {heroClock.time}
                  {heroClock.suffix && (
                    <span className={styles.dateBadgeMeridiem}>{heroClock.suffix}</span>
                  )}
                </span>
              )}
            </span>
          ) : (
            <span />
          )}
          <div className={styles.heroTopRight}>
            <span
              className={styles.statusPill}
              data-bucket={bucket}
              title={isPastDue ? "Automatically marked finished — the date has passed" : undefined}
            >
              {displayStatus === "cancelled" ? "Cancelled" : FIGMA_TAG_LABEL[bucket]}
            </span>
            {/* Drive there. The meeting point is a car journey for most riders — bikes go on
                the rack — and the Waze link for it was buried in the info strip halfway down
                the page. This is the same wazeHref, kept there too for anyone reading the
                meeting point itself. Rendered only when there is somewhere to navigate TO
                (nav-links.ts returns null with neither coordinates nor a location string). */}
            {wazeHref && (
              <a
                href={wazeHref}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.heroWazeBtn}
                aria-label="Navigate with Waze"
                title="Navigate with Waze"
              >
                {/* A generic car glyph and the word "Waze" — deliberately not the Waze logo,
                    which is a brand asset we do not have a licence for. */}
                <SedanIcon />
                <span>Waze</span>
                <ChevronRight className={styles.heroWazeChevron} aria-hidden="true" />
              </a>
            )}
            {/* Share is gone once the ride is over. A share link exists to get someone TO a
                ride — it opens the join flow behind a code that the server stops resolving the
                moment the event finishes (selectActiveEventByCode filters on is_active, which
                the server keeps false for finished/cancelled). So on a past ride the button
                could only ever hand out a code that answers "no event has that code": an
                invitation to something nobody can accept. Riders who were there still reach it
                from My Rides, and anyone else from the Past filter — neither needs a link. */}
            {/* Ride chat — the riders on this ride and its organizers (server: "event:chat").
                Kept after the ride finishes, so History still opens it. */}
            {canChat && <RideChatButton rideId={event.id} variant="page" />}
            {canShare && (
              <button
                type="button"
                className={styles.heroIconBtn}
                onClick={() => setShareOpen(true)}
                aria-label="Share this event"
                title="Share — code, QR, link"
              >
                <Share2 aria-hidden="true" />
              </button>
            )}
            {showOrganizerUi && (
              <button
                type="button"
                className={styles.heroIconBtn}
                onClick={() => setMenuOpen(true)}
                aria-expanded={menuOpen}
                aria-label="More organizer actions"
                title="More organizer actions"
              >
                <Settings aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className={styles.heroBottom}>
          <h1 className={styles.title}>{event.name}</h1>
          {organizer && (
            <div className={styles.organizerRow}>
              <Avatar className={styles.avatar} name={organizer} {...organizerAvatarProps} />
              <span className={styles.organizerRowText}>
                <span>Organized by</span>
                <ExpandableName text={organizer} toggle={false} />
              </span>
            </div>
          )}
          {/* One of several rides the organizer runs that day (server: sql/037).
              
              Shown to EVERYONE, not just the person who arrived through the shared link: a
              rider who bookmarked this ride, or was sent it on its own, has exactly the same
              reason to know there is a shorter option and one tap to reach it. Built from the
              ride's own linkedRides, so it survives a refresh and needs nothing remembered
              client-side. Links back to the chooser rather than to the sibling directly —
              with two siblings there is no single "other ride" to send them to, and the
              chooser is also where switching knows to move them off this one. */}
          {linkedSiblings.length > 0 && (
            <Link
              className={styles.linkedChip}
              to={shareLinkPath([event.code, ...linkedSiblings.map((ride) => ride.code)])}
            >
              <Link2 width={14} height={14} aria-hidden="true" />
              {dayGroup.position} of {dayGroup.total} rides that day · Switch ride
            </Link>
          )}
        </div>
      </div>

      <div className={styles.body}>
        {error && (
          <p className="banner banner--error" role="alert">
            {error}
          </p>
        )}
        {redirectMessage && <p className="banner">{redirectMessage}</p>}

        {/* --- stat strip -------------------------------------------------------------------
            The SAME set the list card (EventCard.tsx) shows, from the SAME fields, so opening a
            ride from its card never loses information: Distance, Elevation, Est. Time,
            Difficulty, plus Weather here (the card has no room for it).

            A missing value shows "—" rather than dropping the tile — matching the card, and so
            the layout doesn't jump as `results`/`forecast` resolve. Est. Time reads "soon":
            there is still no duration field anywhere (event or route), so it is a placeholder,
            not data. Weather is real Open-Meteo (lib/weather.ts) or "No data" — never invented.
            -------------------------------------------------------------------------------- */}
        <div className={styles.statStrip}>
          <div className={styles.statTile}>
            <DistanceIcon className={styles.statTileIcon} aria-hidden="true" />
            <span className={styles.statTileValue}>
              {distanceKm != null ? `${distanceKm} km` : "—"}
            </span>
            <span className={styles.statTileLabel}>Distance</span>
          </div>
          <div className={styles.statTile}>
            <Mountain className={styles.statTileIcon} aria-hidden="true" />
            <span className={styles.statTileValue}>{climbM != null ? `${climbM} m` : "—"}</span>
            <span className={styles.statTileLabel}>Elevation</span>
          </div>
          <div className={styles.statTile}>
            {level ? (
              <span className={styles.levelBars} aria-hidden="true">
                {LEVELS.map((l, i) => (
                  <span
                    key={l.value}
                    className={styles.levelBar}
                    data-level={l.value}
                    data-filled={i <= levelIndex}
                    style={{ height: `${6 + i * 3}px` }}
                  />
                ))}
              </span>
            ) : null}
            <span className={styles.statTileValue}>
              {level ? levelLabelFor(level, activityType) : "—"}
            </span>
            <span className={styles.statTileLabel}>{levelHeadingFor(activityType)}</span>
          </div>
          {/* TERRAIN — what the ground is, which Level does not answer. The tile carries the
              grade's own description ("Tight switchbacks, drops, rock sections") as its title,
              because on the ride's own page a rider is deciding what tyres to fit. */}
          {terrainGrade && (
            <div
              className={styles.statTile}
              title={terrainDescriptionFor(terrainGrade, activityType)}
            >
              <span className={styles.levelBars} aria-hidden="true">
                {TERRAIN_GRADES.map((grade, i) => (
                  <span
                    key={grade}
                    className={styles.terrainBar}
                    data-filled={grade <= terrainGrade}
                    style={{ height: `${6 + i * 3}px` }}
                  />
                ))}
              </span>
              <span className={styles.statTileValue}>
                {terrainLabelFor(terrainGrade, activityType)}
              </span>
              <span className={styles.statTileLabel}>Terrain</span>
            </div>
          )}
          {/* ROUTE DIFFICULTY / SEASON / SHADE — mtb and gravel, only where stated (sql/041). */}
          {trailMeta?.routeDifficulty && (
            <div className={styles.statTile}>
              <span className={styles.statTileValue}>
                {ROUTE_DIFFICULTY_LABEL[trailMeta.routeDifficulty]}
              </span>
              <span className={styles.statTileLabel}>Route difficulty</span>
            </div>
          )}
          {trailMeta?.season && (
            <div className={styles.statTile}>
              <span className={styles.statTileValue}>{TRAIL_SEASON_LABEL[trailMeta.season]}</span>
              <span className={styles.statTileLabel}>Season</span>
            </div>
          )}
          {trailMeta?.shade && (
            <div className={styles.statTile}>
              <span className={styles.statTileValue}>{TRAIL_SHADE_LABEL[trailMeta.shade]}</span>
              <span className={styles.statTileLabel}>Shade</span>
            </div>
          )}
          <div
            className={styles.statTile}
            data-pending={durationText ? undefined : true}
            title={
              statedDuration
                ? undefined
                : estimatedMin
                  ? "Estimated from distance, climb and terrain — the organizer hasn't stated a time yet"
                  : undefined
            }
          >
            <span className={styles.statTileValue}>{durationText || "soon"}</span>
            <span className={styles.statTileLabel}>Est. Time</span>
          </div>
          <div className={styles.statTile} data-pending={!forecast || undefined}>
            <span className={styles.statTileValue}>
              {forecast
                ? `${Math.round((forecast.tempMinC + forecast.tempMaxC) / 2)}°${forecast.emoji ? ` ${forecast.emoji}` : ""}`
                : "No data"}
            </span>
            <span className={styles.statTileLabel}>Weather</span>
          </div>
        </div>

        {/* --- chip row: surface / visibility / approval, with the safety checklist pinned to
            the right of the same row (asked for directly — riders read it as one status line:
            what this ride is, and whether the reader is ready for it). ---------------------- */}
        <div className={styles.chipSafetyRow}>
          <div className={styles.chipRow}>
            {/* The reference design's three chips. Status is NOT repeated here — the hero
                already carries it, and the mock's chip row doesn't show it. Difficulty moved
                into the stat strip above, where the mock puts it.

                "Approval Required" is shown to everyone now, not just the owner:
                requiresApproval is real data on this response, and whether joining needs
                approval is exactly what a rider deciding to tap "I'M IN" needs to know. */}
            {activityType && ActivityIcon && (
              <span className={styles.chip} data-surface={activityType}>
                <ActivityIcon width={13} height={13} aria-hidden="true" />
                {SURFACE_TYPE_LABEL[activityType]}
              </span>
            )}
            <span className={styles.chip} data-kind={event.visibility}>
              {event.visibility === "private" ? "Private" : "Public"}
            </span>
            {event.isAccessible && (
              <span
                className={styles.chip}
                data-kind="accessible"
                title="The organizer marked this ride suitable for riders who need assistance"
              >
                <Accessibility width={13} height={13} aria-hidden="true" />
                Accessible
              </span>
            )}
            {/* Shown only when the organizer ticked it — see the same chip on EventCard for why
                there is no negative form of this badge. */}
            {event.hasSupportVehicle && (
              <span
                className={styles.chip}
                data-kind="support"
                title="The organizer states a support vehicle follows this ride"
              >
                <Truck width={13} height={13} aria-hidden="true" />
                Support vehicle
              </span>
            )}
            {restStopsShown != null && (
              <span className={styles.chip} data-kind="rest" title="Planned rest / regroup stops">
                <Coffee width={13} height={13} aria-hidden="true" />
                {restStopsShown === 0
                  ? "No rest stops"
                  : `${restStopsShown} rest ${restStopsShown === 1 ? "stop" : "stops"}`}
              </span>
            )}
            {event.requiresApproval && (
              <span
                className={styles.chip}
                data-kind="approval"
                title="Riders who join must be approved before they're in"
              >
                Approval Required
              </span>
            )}
            {displayStatus === "cancelled" && (
              <span className={styles.chip} data-kind="cancelled">
                Cancelled
              </span>
            )}
            {event.isPaused && (
              <span
                className={styles.chip}
                data-kind="paused"
                title="The organizer has paused live tracking"
              >
                Paused
              </span>
            )}
            {eventFull && (
              <span
                className={styles.chip}
                data-kind="full"
                title="This event has reached its participant limit"
              >
                Event Full
              </span>
            )}
          </div>

          {/* Safety checklist — a quiet link, same list the create form opens. A rider (never
              the creator, never a rejected sign-up) gets a personal status and can tick items
              off — but only before the ride is over: it's pre-ride kit prep, so once the ride
              has finished or been cancelled there is nothing left to prepare for, and the
              rider goes back to the plain read-only link like everyone else. Its own status
              pill is still the same red/amber/green mood as always — see
              SafetyChecklistLink.tsx — just parked here instead of on its own line. */}
          <SafetyChecklistLink
            trackFor={
              event.myParticipant != null &&
              event.myParticipant.registrationStatus !== "rejected" &&
              !event.isOwner &&
              profile?.id != null &&
              eventId &&
              displayStatus !== "finished" &&
              displayStatus !== "cancelled"
                ? { userId: profile.id, rideId: eventId }
                : null
            }
          />
        </div>

        {/* --- info strip -------------------------------------------------------------------
            The mock's four-cell strip: Start · Area · Meeting Point · Participants. Moved up
            here (asked for directly — riders kept asking "where is the meeting point" even
            with the drive-there button up in the hero) instead of waiting behind the route
            fetch below: every field it reads (event.startsAt/location/area/participantCount)
            already came down with the event itself, nothing here needs `results`.

            FINISH is not rendered. The mock shows "~ 09:15 AM", which is the start plus an
            estimated duration — and no duration exists anywhere (see the stat strip above). An
            estimated finish on a group ride is the kind of number people plan pickups around,
            so it is absent rather than guessed.

            PARTICIPANTS is the bare joined count for EVERY viewer, organizer included — "7",
            never "7 / 300". No denominator is shown here at all: not the organizer's account
            cap (user_limits.participants_per_event, which the server still enforces on join),
            and not their expected turnout (events.expected_participants). The cap belongs on
            the account/plan screens, not on the ride.

            Each cell renders only with a real value, and the strip disappears when none of
            them do. ------------------------------------------------------------------------ */}
        {(event.startsAt || event.location || event.area || event.participantCount != null) && (
          <div className={styles.infoStrip}>
            {event.startsAt && (
              <div className={styles.infoCell}>
                <span className={styles.infoCellHead}>
                  <CalendarDays width={13} height={13} aria-hidden="true" />
                  Start
                </span>
                <span className={styles.infoCellValue}>{formatLocalDateTime(event.startsAt)}</span>
                {canAddToCalendar(event) && (
                  <span className={styles.infoCellLinks}>
                    <button
                      type="button"
                      className={`${styles.navLink} ${styles.calendarBtn}`}
                      onClick={() =>
                        downloadEventIcs({
                          id: event.id,
                          name: event.name,
                          startsAt: event.startsAt,
                          endsAt: event.endsAt,
                          location: event.location,
                          url: `${config.shareBaseUrl}/events/${event.id}`,
                        })
                      }
                    >
                      <CalendarPlus width={12} height={12} aria-hidden="true" />
                      Add to Calendar
                    </button>
                  </span>
                )}
              </div>
            )}
            {event.area && (
              <div className={styles.infoCell}>
                <span className={styles.infoCellHead}>
                  <MapPinned width={13} height={13} aria-hidden="true" />
                  Area
                </span>
                <span className={styles.infoCellValue}>{event.area}</span>
              </div>
            )}
            {(event.location || event.meetingPoint) && (
              <div className={styles.infoCell}>
                <span className={styles.infoCellHead}>
                  <MapPin width={13} height={13} aria-hidden="true" />
                  Meeting Point
                </span>
                {/* `location` is now the meeting-point's own description too — the Edit Ride
                    picker writes both together (see EventCreatePage.tsx's "Change meeting
                    point"). The generic fallback only shows if the organizer set a custom pin
                    but left the description blank; it never papers over a real one. Bigger than
                    the strip's other values (asked for directly) — this is the one line riders
                    keep hunting for. */}
                <span className={`${styles.infoCellValue} ${styles.meetingPointValue}`}>
                  {event.location || (event.meetingPoint ? "Custom meeting point" : null)}
                </span>
                {(wazeHref || googleMapsHref) && (
                  <span className={styles.infoCellLinks}>
                    {wazeHref && (
                      <a
                        href={wazeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.navLink}
                        aria-label="Navigate with Waze"
                      >
                        <Navigation width={12} height={12} aria-hidden="true" />
                        Waze
                      </a>
                    )}
                    {googleMapsHref && (
                      <a
                        href={googleMapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.navLink}
                        aria-label="Navigate with Google Maps"
                      >
                        <MapPin width={12} height={12} aria-hidden="true" />
                        Maps
                      </a>
                    )}
                  </span>
                )}
              </div>
            )}
            <div className={styles.infoCell}>
              <span className={styles.infoCellHead}>
                <Users width={13} height={13} aria-hidden="true" />
                Participants
              </span>
              {/* "at ride page we will see participants only and not how many from total
                  places" — so the count stands alone for the organizer too. maxParticipants is
                  still read above for the full/join gating; it is just never printed. */}
              <span className={styles.infoCellValue}>{`${participantCount} participants`}</span>
            </div>
          </div>
        )}

        {/* --- conditions -------------------------------------------------------------------
            Real weather only (lib/weather.ts, Open-Meteo). Two badges used to sit beside it —
            "Air: Good" and "Roads clear" — both invented from a hash of the event id because no
            provider exists for either. A fabricated air-quality or traffic reading on a real
            ride is a safety claim this app cannot back up, and a rider cannot tell it apart from
            a measurement. Removed rather than replaced with a placeholder; when a real provider
            is wired up, add them back reading it. The card only appears when there is something
            real to show. `forecast` is its own state (not `results`), so this never waits on
            the route fetch below. --------------------------------------------------------- */}
        {forecast && (
          <div className="card stack">
            <p className={styles.infoLabel}>Conditions</p>
            <p
              className="muted row"
              style={{ margin: 0, gap: "6px", flexWrap: "wrap" }}
              title={forecast.label}
            >
              <span aria-hidden="true" style={{ fontSize: "1.1em" }}>
                {forecast.emoji}
              </span>
              {forecast.source === "historical" ? "Recorded" : "Forecast"}: {forecast.label} ·{" "}
              {forecast.tempMinC}°–{forecast.tempMaxC}°C
              {forecast.cloudCoverPct != null && ` · ${forecast.cloudCoverPct}% cloud`}
              {forecast.windSpeedKmh != null && ` · ${forecast.windSpeedKmh} km/h wind`}
              {forecast.precipitationChancePct != null &&
                ` · ${forecast.precipitationChancePct}% rain`}
              {!!forecast.precipitationMm && ` (${forecast.precipitationMm} mm)`}
              {!!forecast.snowfallCm && ` · ${forecast.snowfallCm} cm snow`}
            </p>
          </div>
        )}

        {/* --- description ------------------------------------------------------------------
            Clamped to a few lines and expanded in place. Whether "Read more" is drawn at all is
            measured from the rendered text, not guessed from its length — see RideDescription. */}
        {event.description && <RideDescription key={event.description} text={event.description} />}

        {resultsLoading && !results && (
          <div className="row">
            <span className="spinner" aria-hidden="true" />
            <span className="muted">Loading route & results…</span>
          </div>
        )}

        {resultsError && !results && (
          <p className="banner banner--error" role="alert">
            {resultsError}
          </p>
        )}

        {results && (
          <>
            {/* --- route preview ------------------------------------------------------------
                The mock puts the route's distance and elevation in this card's header beside
                the title, and an ELEVATION PROFILE chart under the map. The chart is not built:
                drawing one needs an elevation value per point along the route, and a route
                carries only [lat, lng] pairs plus a single total climb (lib/event-route.ts,
                matching the server's route schema). There is no series to plot. A profile drawn
                from anything else would be an invented picture of terrain the rider is about to
                ride, so this shows the real map and the real total, and nothing more.

                The whole card is skipped when the event has no route, instead of an empty
                frame. ------------------------------------------------------------------- */}
            {results.route && (
              <div className="card stack">
                <div className={styles.routeHeader}>
                  <div className={styles.routeHeaderMain}>
                    <div className={styles.routeHeaderTitleRow}>
                      <p className={styles.infoLabel}>Route Preview</p>
                      <span className={styles.routeMeta}>
                        {results.route.distanceKm != null && (
                          <span className={styles.routeMetaItem}>
                            <DistanceIcon width={13} height={13} aria-hidden="true" />
                            {results.route.distanceKm} km
                          </span>
                        )}
                        {results.route.elevationM != null && (
                          <span className={styles.routeMetaItem}>
                            <Mountain width={13} height={13} aria-hidden="true" />
                            {results.route.elevationM} m
                          </span>
                        )}
                      </span>
                    </div>
                    {/* The track's flyover video (lib/route-video.ts): under the distance/climb
                        line, on the opposite side from GPX. Signed-in riders only — routeVideo is
                        never fetched for a guest, so a guest never sees the button. */}
                    {routeVideo?.video && (
                      <button
                        type="button"
                        className={styles.routeVideoBtn}
                        onClick={() => setVideoOpen(true)}
                        aria-label={`Play track video${videoLength ? `, ${videoLength}` : ""}`}
                      >
                        <span className={styles.routeVideoPlay} aria-hidden="true">
                          <Play width={11} height={11} fill="currentColor" />
                        </span>
                        Video
                        {videoLength && (
                          <span className={styles.routeVideoLength}>{videoLength}</span>
                        )}
                      </button>
                    )}
                    {/* Optional extra: if the player (or its lazy chunk) fails, it just closes —
                        the ride page around it never sees the error. */}
                    {videoOpen && routeVideo?.video && (
                      <OptionalFeatureBoundary onError={() => setVideoOpen(false)}>
                        <Suspense fallback={null}>
                          <RouteVideoOverlay
                            routeId={routeVideo.routeId}
                            title={event.name}
                            durationS={routeVideo.video.durationS}
                            onClose={() => setVideoOpen(false)}
                          />
                        </Suspense>
                      </OptionalFeatureBoundary>
                    )}
                  </div>
                  {/* Download the route as a GPX so a rider can load it onto a bike computer
                      or nav app, not just look at the in-app map — asked for directly
                      ("download button so they can download the gpx file to phone"). Client-
                      side only: the points/elevations are already on screen in the map above. */}
                  <button
                    type="button"
                    className={styles.routeDownloadBtn}
                    onClick={downloadRouteGpx}
                  >
                    <Download width={14} height={14} aria-hidden="true" />
                    GPX
                  </button>
                </div>
                {/* The route map with the ride's stop points and the Stop / Break list under it.
                    With no stops (or if loading them failed) this is the same plain map as
                    before. */}
                <RideStopsSection
                  eventId={event.id}
                  points={results.route.points}
                  stopsState={rideStops}
                />
                {/* showEmpty: a route with no elevation series keeps this slot (a neutral placeholder,
                    no invented values) so the wind strip below never moves up into it. */}
                <ElevationProfile
                  points={results.route.points}
                  elevations={results.route.elevations}
                  showEmpty
                />
                {/* Hourly wind + temperature for the ride window. Renders nothing (and never breaks
                    the page) when there is no start time or the forecast is unavailable. */}
                <WindStrip
                  event={event}
                  points={results.route.points}
                  durationMin={event.durationMin ?? estimatedMin}
                  routeDistanceKm={results.route.distanceKm}
                />
                {/* Along-the-route sky check for long rides — a single point (above) can miss
                    weather that changes over 50-100+ km. Isolated feature: own cache, own
                    module, client-side only (asked for directly). Renders nothing on short
                    rides. */}
                <RouteWeatherSection
                  event={event}
                  userId={profile?.id}
                  points={results.route.points}
                  durationMin={event.durationMin ?? estimatedMin}
                />
                {/* No "Track copied from <ride>" line here any more (asked for directly): where a
                    track came from is bookkeeping (events.copied_from_event_id still records it for
                    the reuse count), not something a rider needs on the ride page. */}
              </div>
            )}

            {/* --- calories -------------------------------------------------------------
                A small utility bar under the map, asked for directly (Images/calories.png):
                the ride's own distance and climb, plus the only two things it cannot know —
                the rider's weight and the speed they expect to hold — turned into a burn.

                It sits AFTER the route card rather than inside it, so it does not split the
                map from its elevation profile, and so a ride that has a distance but no
                uploaded route still gets the row. Distance and climb are not repeated inside
                it; they are already in the stat strip at the top of this page.

                The number is an estimate off a MET curve and is labelled as one. The component
                renders nothing without a usable distance, and nothing on a running/hiking ride
                — see app/CalorieEstimator.tsx. --------------------------------------------- */}
            <CalorieEstimator
              distanceKm={distanceKm}
              climbM={climbM}
              level={level}
              activityType={activityType}
            />

            {/* --- owner actions: Edit + Start/LIVE/Finish — the rest (Participants/Groups/Cancel)
                live in the "more" sheet opened from the hero's gear icon. Organizer mode only —
                in Rider mode the owner gets the rider LIVE entry below instead. ---------------- */}
            {showOrganizerUi && (
              <div className={styles.ownerActions}>
                {confirming ? (
                  <div className={styles.confirmBar}>
                    <span className={styles.confirmMessage}>
                      {confirming === "live"
                        ? "Go live now? Riders will see the ride as started."
                        : "Finish this event now? This can't be undone."}
                    </span>
                    <div className={styles.confirmActions}>
                      <button
                        type="button"
                        className={styles.confirmCancelBtn}
                        disabled={busy}
                        onClick={() => setConfirming(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={styles.confirmOkBtn}
                        data-tone={confirming === "finish" ? "danger" : undefined}
                        disabled={busy}
                        onClick={() => changeStatus(confirming === "live" ? "live" : "finished")}
                      >
                        {busy ? "…" : confirming === "live" ? "Go live" : "Finish event"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {canEditNow && (
                      <Link className={styles.editBtn} to={`/events/${event.id}/edit`}>
                        <Pencil width={16} height={16} aria-hidden="true" />
                        Edit
                      </Link>
                    )}
                    {displayStatus === "live" ? (
                      <>
                        <Link className={styles.startBtn} to={`/events/live/${event.id}`}>
                          LIVE
                        </Link>
                        <button
                          type="button"
                          className={styles.stopBtn}
                          disabled={busy}
                          onClick={() => setConfirming("finish")}
                        >
                          Finish
                        </button>
                      </>
                    ) : (
                      next && (
                        <button
                          type="button"
                          className={styles.startBtn}
                          disabled={busy}
                          onClick={() =>
                            next.status === "live"
                              ? setConfirming("live")
                              : changeStatus(next.status)
                          }
                        >
                          {next.label}
                        </button>
                      )
                    )}
                  </>
                )}
              </div>
            )}

            {/* Riders get the same LIVE button in the same slot as the organizer — asked for
                directly ("if ride start the riders/client also have to see LIVE button and see
                similar page live as we see for the creator"). It goes to the very same
                /events/live/:eventId page the owner's button does (LiveEventPage.tsx already
                serves both, with the owner-only extras kept inside it), so there is no separate
                second-class rider view to keep in sync. The full live map is never embedded here
                for anyone. */}
            {displayStatus === "live" && !showOrganizerUi && canSeeLive && (
              <div className={styles.ownerActions}>
                <Link className={styles.startBtn} to={`/events/live/${event.id}`}>
                  LIVE
                </Link>
              </div>
            )}

            {/* Only kept for the paused case now, where it explains why the markers on that map
                are standing still. The "live now" version of this card was redundant next to the
                button above. */}
            {displayStatus === "live" && !showOrganizerUi && canSeeLive && event.isPaused && (
              <LiveTracking eventId={event.id} isPaused={event.isPaused} />
            )}

            {/* "if riders are published we will see them" — the organizer's own "Riders list
                visible" switch (EventCreatePage.tsx) gates this for everyone else; the
                organizer still sees their own start list regardless, same as every other
                owner-only visibility rule on this page. See canSeeRiders above for the rule. */}
            {canSeeRiders && (
              <div className="card stack">
                <div className={styles.ridersHeader}>
                  <p className={styles.infoLabel}>
                    {/* A guest never gets the roster (it is requireAuth server-side), so "…"
                        would sit there spinning forever for them. The event's own
                        participantCount comes down with the public detail and answers the
                        question they actually have — how many people are riding — without
                        naming anyone. */}
                    Riders (
                    {visibleRealRoster
                      ? visibleRealRoster.length
                      : signedIn
                        ? "…"
                        : (event.participantCount ?? 0)}
                    )
                  </p>
                  {/* The pencil: organizer only, and gone entirely once the event is finished.
                      A shortcut for the event-day job of ticking riders off — the full
                      participants screen (add/remove/search/per-rider approve) is still one tap
                      away below. */}
                  {canQuickEdit && !editMode && (
                    <button
                      type="button"
                      className={styles.ridersEditBtn}
                      onClick={openQuickEdit}
                      aria-label="Edit rider approval and arrival"
                      title="Edit approval / arrival"
                    >
                      <Pencil width={15} height={15} aria-hidden="true" />
                    </button>
                  )}
                  {canQuickEdit && editMode && (
                    <div className={styles.ridersEditActions}>
                      <button
                        type="button"
                        className={styles.quickEditCancelBtn}
                        disabled={saveBusy}
                        onClick={cancelQuickEdit}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={styles.quickEditSaveBtn}
                        disabled={saveBusy}
                        onClick={() => void saveQuickEdit()}
                      >
                        {saveBusy ? "Saving…" : "Save"}
                      </button>
                    </div>
                  )}
                </div>

                {editMode && (
                  <p className="muted" style={{ margin: 0, fontSize: "0.78rem" }}>
                    Tap to set each rider, then Save. Clearing Approved rejects that rider.
                  </p>
                )}
                {saveError && (
                  <p className="banner banner--error" role="alert">
                    {saveError}
                  </p>
                )}
                <div
                  className="stack"
                  style={{
                    maxHeight: "60vh",
                    overflowY: "auto",
                    paddingRight: "2px",
                  }}
                >
                  {visibleRealRoster ? (
                    visibleRealRoster.length === 0 ? (
                      <p className="muted">No riders yet.</p>
                    ) : (
                      [...visibleRealRoster]
                        .sort((a, b) => {
                          const meId = event.myParticipant?.id ?? null;
                          if (meId === null) return 0;
                          if (a.id === meId) return -1;
                          if (b.id === meId) return 1;
                          return 0;
                        })
                        .map((rider) => {
                          const isMe = event.myParticipant?.id === rider.id;
                          // Approval/arrival are the organizer's view of the start list —
                          // asked for directly ("the organizer must see more than just the
                          // participant names"). Riders see the plain list they always saw;
                          // the approve/reject controls themselves stay on the Participants
                          // page, this is read-only status.
                          const approval = showOrganizerUi
                            ? approvalStatus(rider.registrationStatus)
                            : null;
                          const arrival = showOrganizerUi
                            ? arrivalLabel(rider.attendanceStatus, rider.attendanceSource)
                            : null;
                          // Undefined for a rider who joined after the pencil was opened —
                          // that row simply stays read-only until the next Save/Cancel reseeds.
                          const riderDraft = draft[rider.id];
                          return (
                            <div key={rider.id} className={styles.realRiderRow}>
                              <Avatar
                                className={styles.realRiderAvatar}
                                name={rider.name}
                                avatarUrl={rider.avatarUrl}
                                identity={rider.avatar}
                                seed={String(rider.id)}
                              />
                              <div className={styles.realRiderMain}>
                                <span className={styles.realRiderName}>
                                  {rider.name?.trim() || "Unnamed rider"}
                                  {isMe && <span className="muted"> (ME)</span>}
                                  {rider.bib && <span className="muted"> #{rider.bib}</span>}
                                </span>
                                {/* Edit mode swaps the read-only badges for controls, for the
                                    organizer only. Outside edit mode these statuses are exactly
                                    as read-only as they were before. */}
                                {editMode && riderDraft ? (
                                  <span className={styles.riderStatusRow}>
                                    <button
                                      type="button"
                                      className={styles.riderToggle}
                                      data-on={riderDraft.approved}
                                      aria-pressed={riderDraft.approved}
                                      disabled={saveBusy}
                                      onClick={() => toggleDraft(rider.id, "approved")}
                                    >
                                      {riderDraft.approved ? (
                                        <CheckCircle2 width={16} height={16} aria-hidden="true" />
                                      ) : (
                                        <Circle width={16} height={16} aria-hidden="true" />
                                      )}
                                      Approved
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.riderToggle}
                                      data-on={riderDraft.arrived}
                                      aria-pressed={riderDraft.arrived}
                                      disabled={saveBusy}
                                      onClick={() => toggleDraft(rider.id, "arrived")}
                                    >
                                      {riderDraft.arrived ? (
                                        <CheckCircle2 width={16} height={16} aria-hidden="true" />
                                      ) : (
                                        <Circle width={16} height={16} aria-hidden="true" />
                                      )}
                                      Arrived
                                      {riderDraft.arrived &&
                                        isAutoArrival(
                                          rider.attendanceStatus,
                                          rider.attendanceSource,
                                        ) && <span> · Auto</span>}
                                    </button>
                                  </span>
                                ) : (
                                  approval &&
                                  arrival && (
                                    <span className={styles.riderStatusRow}>
                                      <span
                                        className={styles.riderStatus}
                                        data-tone={approval.tone}
                                      >
                                        {approval.text}
                                      </span>
                                      <span className={styles.riderStatus} data-tone={arrival.tone}>
                                        {arrival.text}
                                      </span>
                                    </span>
                                  )
                                )}
                              </div>
                            </div>
                          );
                        })
                    )
                  ) : (
                    // Real list not visible/available to this viewer yet (still loading, or a
                    // permission this viewer doesn't have) — an honest placeholder, never a
                    // fabricated rider list (BUGS.md "Remove fake/mock riders"). For a guest the
                    // reason is known and worth saying: nothing is broken, they are simply not
                    // signed in.
                    <p className="muted">
                      {signedIn ? "Rider list unavailable." : "Sign in to see who's riding."}
                    </p>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* --- organizer -------------------------------------------------------------------
            The reference design gives the organizer their own card. It renders only when there
            is a real organizer to name: event.owner.name from the server, or the club/team the
            organizer typed on the create form. An event with neither shows no card at all —
            there used to be a third fallback that invented a club name from the event id, and
            a made-up organization on a real ride is indistinguishable from the truth to the
            rider reading it.

            The mock has a chevron suggesting the row opens something. There is no organizer
            profile anywhere in this app, so it is not drawn: an affordance that goes nowhere is
            worse than none.

            Moved to the very end of the page (asked for directly), with the ride chat button
            parked beside it again — same button, same rideId, as the one still up in the hero;
            a second entry point costs nothing and this is where a rider's eye lands once
            they've read everything else about the ride and are ready to talk to someone about
            it. --------------------------------------------------------------------------- */}
        {organizer && (
          <div className={styles.organizerCard}>
            <Avatar className={styles.organizerAvatar} name={organizer} {...organizerAvatarProps} />
            <div className={styles.organizerText}>
              <span className={styles.organizerLabel}>Organized by</span>
              <span className={styles.organizerName}>
                <ExpandableName text={organizer} lines={3} />
                <span className={styles.organizerBadge}>Organizer</span>
              </span>
            </div>
            {canChat && (
              <div className={styles.organizerChat}>
                <RideChatButton rideId={event.id} />
              </div>
            )}
          </div>
        )}

        {/* Bottom-bar CTA takes over the rider join flow below — this reserves its height so
            the last card never sits underneath the fixed bar. */}
        {showRiderCta && <div className={styles.bottomBarSpacer} aria-hidden="true" />}
      </div>

      {riderBar}

      {shareSheet}

      {connectOpen && (
        <Suspense fallback={null}>
          <ConnectRidesSheet
            event={{
              id: event.id,
              name: event.name,
              startsAt: event.startsAt,
              linkedRides: event.linkedRides,
            }}
            /* Refetch rather than patch state from the response: the ride's own linkedRides is
               what every surface here reads, and load() is the one path that writes it. */
            onSaved={() => void load()}
            onClose={() => setConnectOpen(false)}
          />
        </Suspense>
      )}

      {/* Bottom sheet, not a popover — "the organizer action not seen" (a small dropdown was
          getting clipped/missed); a full-width sheet sliding up ~1/3 of the screen is both
          more visible and consistent with every other action sheet in this app
          (CopyTrackSheet, ParticipantFormSheet, TracksPage's filter sheet). */}
      {menuOpen && showOrganizerUi && (
        <>
          <div
            className={styles.menuOverlay}
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className={styles.menu} role="menu">
            <div className={styles.menuHeader}>
              <span>
                Organizer actions
                {event.isCreator === false && (
                  <span className="badge" style={{ marginLeft: 8 }}>
                    You're a manager
                  </span>
                )}
              </span>
              <button
                type="button"
                className={styles.menuClose}
                onClick={() => setMenuOpen(false)}
                aria-label="Close"
              >
                <X width={18} height={18} aria-hidden="true" />
              </button>
            </div>
            {/* Edit and Start/LIVE/Finish both live in the owner action row above this sheet —
                this is just what's left over: Participants/Groups/Cancel. While live,
                "Participants" is relabeled "Manage": it's the same restricted page
                (add/remove/check-in riders, pause/stop), not a separate screen. */}
            <Link
              className={styles.menuItem}
              to={`/events/${event.id}/participants`}
              onClick={() => setMenuOpen(false)}
            >
              <Users width={16} height={16} aria-hidden="true" />
              {displayStatus === "live" ? "Manage" : "Participants"}
              {pendingCount > 0 && (
                <span
                  className="badge badge--live"
                  style={{ marginLeft: "auto" }}
                  title="Riders waiting on your approval"
                >
                  {pendingCount} pending
                </span>
              )}
            </Link>
            <Link
              className={styles.menuItem}
              to={`/events/${event.id}/groups`}
              onClick={() => setMenuOpen(false)}
            >
              <UsersRound width={16} height={16} aria-hidden="true" />
              Groups
            </Link>
            {/* People the creator lets run this ride with them (lib/ride-managers.ts). Offered
                to the creator only — the server's event:manage_members capability. */}
            {event.capabilities?.includes("event:manage_members") && (
              <Link
                className={styles.menuItem}
                to={`/events/${event.id}/managers`}
                onClick={() => setMenuOpen(false)}
              >
                <UserCog width={16} height={16} aria-hidden="true" />
                Managers
              </Link>
            )}
            {/* One link for several rides on the same day. Here rather than in the hero:
                it is a sharing decision an organizer makes once, not a per-visit action. It
                stays available while the ride is LIVE — the server's event:manage_link_group
                allows that deliberately, because the morning of the ride is exactly when a
                latecomer needs to be asked which group they are chasing. */}
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                setMenuOpen(false);
                setConnectOpen(true);
              }}
            >
              <Link2 width={16} height={16} aria-hidden="true" />
              Connect rides
              {(event.linkedRides?.length ?? 0) > 0 && (
                <span className="badge" style={{ marginLeft: "auto" }}>
                  {(event.linkedRides?.length ?? 0) + 1} linked
                </span>
              )}
            </button>
            {CANCELLABLE.includes(displayStatus) && (
              <button
                type="button"
                className={`${styles.menuItem} ${styles.menuItemDanger}`}
                disabled={busy}
                onClick={() => {
                  setMenuOpen(false);
                  cancelEvent();
                }}
              >
                <X width={16} height={16} aria-hidden="true" />
                Cancel event
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
