/**
 * Event create / edit — one component, two modes.
 *
 * Route:    /events/new (create) and /events/:eventId/edit (edit — same component, switches
 *           mode based on whether `:eventId` is present)
 * Loads:    nothing for create; GET /events/:eventId + this event's client-only extras
 *           (store/eventExtrasStore.ts) for edit, to prefill every field — "edit event take
 *           us to like the create so i change anything," confirmed directly. Route/track is
 *           the one thing never prefilled in edit mode: it was never persisted anywhere on
 *           create either (see the Track section's doc comment below), so there's nothing
 *           real to show back — picking a new one just replaces whatever the event has today.
 * Actions:  create: POST /events. Edit: PATCH /events/:eventId. Going live is deliberately not
 *           an action here — moved to EventDetailPage's header ("go live and start not at the
 *           edit mode it at the page afetr i edit," confirmed directly): this page is
 *           create/edit only, one of three modes an event's pages split into (create/edit,
 *           view, live — see App.tsx's routes), and starting the ride belongs to view/live,
 *           not edit.
 * State:    the form fields; `isEditing`/`loadingEvent` track edit-mode loading
 * Calls:    POST /events (create), PATCH /events/:eventId (edit)
 *
 * Race-only fields are hidden on this form on purpose, direct decision: this app is starting
 * with rides only, races come later (by converting a ride or adding real race support — not
 * decided yet). Kind is always sent as "RIDE," displayMode always "standard," requiresBib
 * always false — no Kind/Display-style/bib UI at all, not even a default-to-Ride selector,
 * since there is nothing else to choose right now. `07-api-contract.md` Part 1 is frozen and
 * still requires all three fields in the POST body, so they're still sent, just hardcoded.
 * Re-introduce the Kind/Display-style/bib fieldsets (see git history) once races come back.
 *
 * Activity type (Road/MTB/Gravel/Running — "Hiking" is hidden from the picker for now,
 * matching Find Tracks' SurfaceType) is
 * client-side only — deliberately NOT sent in the POST body. `07-api-contract.md` Part 1 is
 * frozen (the Android app is live against it) and has no field for this; the server has no
 * column to store it in yet either. See plan/server-tasks.md Part C for what real support
 * needs. Picking a value here is honest UI with nowhere to go until that's built — it's
 * shown, just not persisted past this page.
 *
 * Level (Beginner/Intermediate/Masters/Elite/World Tour) and the organizing team are the same
 * "no server column yet" story — but unlike Activity type, both need to actually show up again
 * later (Level so a browsing rider can see the hardness before joining; the team for "each
 * ride can be for group also created by"), so they're persisted client-side via
 * store/eventExtrasStore.ts (localStorage, keyed by the real event id, written right after
 * `POST /events` returns one) rather than just living in this page's local state. Level is
 * distinct from Activity type (what kind of riding) and from ride groups
 * (EventGroupsPage.tsx's actual split-into-groups feature) — this is one label for the whole
 * event, not a per-group thing.
 *
 * The Team field picks (or creates) a real team (store/teamsStore.ts) — a pro team runs
 * several rides a week and wants them gathered into one shared schedule its members can see
 * (TeamDetailPage.tsx), which a plain text label can't do. Picking "+ New team…" creates it on
 * the spot; picking none at all falls back to a plain text name (this ride just isn't part of
 * an ongoing schedule). Selecting a team both links this event into its schedule
 * (`addEventToTeam`) and sets the same display string the old text field did
 * (`organizerGroup`, via `setTeam`), so EventDetailPage's "Organized by" line doesn't need to
 * know which path was used.
 *
 * "Require my approval" (public events only) is the odd one out: same client-only storage as
 * Level/club name, but it can't actually do anything yet — `POST /events/join` always
 * registers a self-joiner immediately (`registration_status` defaults to `'registered'`
 * server-side), never `'waiting_approval'`. This checkbox previews the setting and records the
 * organizer's intent, but until the server makes joining a flagged event land as
 * `waiting_approval`, every self-joiner gets in regardless of what this says. See
 * plan/server-tasks.md for what real support needs.
 *
 * THE TRACK STEP is the one that decides whether a ride happens, and it is two buttons rather
 * than one. It used to be a single "Select map or upload track file" opening CopyTrackSheet,
 * a bottom sheet where the real choice was made from a list of ride NAMES with a
 * "Loading route…" line under each. That put the path almost nobody can use — having a Garmin
 * GPX file to hand — in front of the path almost everybody needs, and presented the second as
 * a file dialog when choosing a route is a visual decision.
 *
 *   Upload track   TrackUploadButton — opens the file picker directly. GPX or CSV, parsed
 *                  client-side (lib/track-gpx.ts, lib/track-csv.ts; no FIT, no Excel, see
 *                  those files). Small, because it serves the minority who have a file.
 *   Browse tracks  TrackGallerySheet — a full-screen, infinitely-scrolling gallery of rides
 *                  that already have a track, each card showing the route drawn, distance,
 *                  climb, the organizer's stated duration and how many riders rode it.
 *
 * Both end in the same two handlers they always did (handleUploadRoute / pickEventToCopy), and
 * a picked ride's route still comes from GET /events/:eventId/route — the same source
 * EventDetailPage uses; a ride with no saved route shows the missing-route state rather than a
 * fabricated one. CopyTrackSheet is untouched and still serves EventGroupsPage.
 *
 * Picking a track also copies the source event's Location/Level/organizing club over —
 * "copy all elements except the date," confirmed directly: the recurring-ride case (same
 * group, same route, new Saturday) shouldn't need retyping everything but the date. Only fills
 * in a field still at its default, so it never overwrites something already typed in by hand
 * before picking a track. `startsAt` is deliberately never touched here.
 *
 * Editing an existing event happens inline on EventDetailPage, owner-only — there is no
 * separate edit screen.
 *
 * The Description field doubles as a "quick add": typing something like "2 groups: strong
 * 50km, weak 20km, next Saturday" is scanned by lib/quick-add-parser.ts for a relative date
 * phrase, which fills in Start time automatically (defaulting to 06:00 when no time is
 * mentioned) — asked for directly, explicitly as keyword matching rather than any real model
 * ("if ther is not to much memory just sujest"), see that file's doc comment. Never overwrites
 * a start time the organizer already set by hand (see `startsAtEdited`).
 *
 * Visuals: redesigned from a neon "cockpit" skin to the app's normal clean light/dark theme
 * (tokens.css), matching EventDetailPage.tsx/EventTile.tsx's redesign — asked for directly.
 * The previous cockpit version is kept at
 * src/_backup-cockpit-design/EventCreatePage.tsx.bak. The readiness meter below the header is
 * a dopamine touch, not a validation gate — the submit button's disabled rule is unrelated
 * (see the mandatory-field check inside `submit`).
 */

import { AutomationFields } from "../app/AutomationFields";
import { MeetingPointSuggestion } from "../app/MeetingPointSuggestion";
import { type Automation, automationForCreate, NO_AUTOMATION } from "../lib/automation";
import {
  Accessibility,
  AlertTriangle,
  Bike,
  CalendarDays,
  Check,
  Clock,
  Coffee,
  Compass,
  Eye,
  FileText,
  Gauge,
  ImagePlus,
  LifeBuoy,
  LocateFixed,
  Medal,
  MessageCircle,
  Lock,
  MapPin,
  Mountain,
  Radio,
  Ruler,
  ShieldCheck,
  Sun,
  Target,
  Timer,
  Trash2,
  Truck,
  PenLine,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ElevationProfile } from "../app/ElevationProfile";
import { ErrorBoundary } from "../app/ErrorBoundary";
import { SafetySheet } from "../app/SafetySheet";
import { TrackGallerySheet } from "../app/TrackGallerySheet";
import { TrackUploadButton, type UploadedTrack } from "../app/TrackUploadButton";
import { TrackVideoField } from "../app/TrackVideoField";
import { useAuth } from "../auth/AuthContext";
import {
  BUILT_IN_RIDE_IMAGES_ENABLED,
  USER_RIDE_IMAGE_UPLOAD_VISIBLE,
} from "../config/ride-image-flags";
import { useMyIdentity } from "../app/useMyIdentity";
import { DEFAULT_PROMOTE_MESSAGE, organizerForRequest, promoteMessageOf } from "../lib/promote";
import { ApiError, apiRequest } from "../lib/api-client";
import { config } from "../lib/config";
import { COUNTRIES, flagEmoji, orderedCountries } from "../lib/countries";
import { defaultRideCountry } from "../lib/default-ride-country";
import { type EventRouteVideo, fetchEventRouteVideo, uploadRouteVideo } from "../lib/route-video";
import { effectiveLimits } from "../lib/entitlements";
import { createGenerationGuard } from "../lib/generation-guard";
import {
  DESCRIPTION_COUNTER_VISIBLE_FROM,
  DESCRIPTION_COUNTER_WARN_FROM,
  DESCRIPTION_MAX_CHARS,
  descriptionForRequest,
} from "../lib/event-limits";
import type { EventRoute } from "../lib/event-route";
import {
  type EventDetail,
  type EventSummary,
  getCachedEvent,
  putCachedEventDetail,
  viewerKey,
} from "../lib/local-db";
import { nextWeekdayStart, parseQuickAdd, toDatetimeLocalValue } from "../lib/quick-add-parser";
import { classifyRegion, IL_REGIONS } from "../lib/regions";
import {
  DURATION_HOUR_OPTIONS,
  DURATION_MINUTE_OPTIONS,
  formatDuration,
  joinDuration,
  splitDuration,
} from "../lib/ride-duration";
import { selectableFrom, useRideImages } from "../lib/ride-images-dynamic";
import { LEVEL_ICON, LEVEL_LABEL, LEVELS, type RiderLevel } from "../lib/rider-level";
import { SURFACE_TYPE_ICON, SURFACE_TYPE_LABEL, type SurfaceType } from "../lib/surface-types";
import type { TrackHandoff } from "../lib/track-handoff";
import { type TrackSource, trackCountry, trackFieldLocks } from "../lib/track-prefill";
import {
  asTerrainGrade,
  type TerrainGrade,
  terrainApplies,
  terrainOptionsFor,
  terrainScaleNameFor,
} from "../lib/terrain-grade";
import {
  asRouteDifficulty,
  asTrailSeason,
  asTrailShade,
  ROUTE_DIFFICULTIES,
  ROUTE_DIFFICULTY_LABEL,
  type RouteDifficulty,
  TRAIL_SEASON_LABEL,
  TRAIL_SEASONS,
  TRAIL_SHADE_LABEL,
  TRAIL_SHADES,
  type TrailSeason,
  type TrailShade,
  trailMetadataApplies,
} from "../lib/trail-metadata";
import { useMediaQuery } from "../lib/use-media-query";
import { useEventExtrasStore } from "../store/eventExtrasStore";
import { useEventRouteStore } from "../store/eventRouteStore";
import { useEventsStore } from "../store/eventsStore";
import { useLastEventDefaultsStore } from "../store/lastEventDefaultsStore";
import { useTeamsStore } from "../store/teamsStore";
import { emptyRequiredCreateFields, validateCreateEventForm } from "../validation/forms";
import { RideDateField } from "../app/RideDateField";
import { MedalBackgroundPicker } from "../app/medals/MedalBackgroundPicker";
import { MedalCard } from "../app/medals/MedalCard";
import { DEFAULT_MEDAL_COLOR, DEFAULT_MEDAL_STYLE } from "../lib/medal-backgrounds";
import medalStyles from "../app/medals/Medals.module.css";
import { countWords, MEDAL_TEXT_MAX_CHARS, MEDAL_TEXT_MAX_WORDS } from "../lib/medal";
import { formatRideStart } from "../lib/ride-date";
import { type BuilderRouteHandoff, RouteBuilderPage } from "../route-builder/RouteBuilderPage";
import { discardRouteBuilderDraft } from "../route-builder/store";
import styles from "./EventCreatePage.module.css";

const RouteMap = lazy(() => import("../app/RouteMap"));

interface ExistingEvent {
  id: string;
  /** An auto-finished ride its organizer never started — editable to fix the date. */
  canReschedule?: boolean;
  name: string;
  status: string;
  visibility: "public" | "private";
  startsAt: string | null;
  location: string | null;
  /** Optional — not yet in the frozen API contract; older/unmigrated events won't have it. */
  area?: string | null;
  /** Coarse region key (sql/030-country.sql), or null. Prefills the Area dropdown in edit. */
  region?: string | null;
  /** The ride's country, ISO 3166-1 alpha-2 (sql/030-country.sql). Prefills the Country
   *  dropdown in edit — without it an edit would silently re-stamp the ride with the
   *  organiser's OWN country and quietly move a Swedish ride back to Israel. */
  country?: string | null;
  description: string | null;
  requiresApproval: boolean;
  showParticipants: boolean;
  /** Real event columns (sql/010-event-profile.sql). Absent/null on an event created before
   *  the client started sending them; the edit form then falls back to the device-local copy. */
  activityType?: SurfaceType | null;
  level?: RiderLevel | null;
  /** How technical the ground is, 1-5 (sql/038-event-terrain-grade.sql). Absent on an older
   *  server or a ride created before this existed; edit mode then starts the picker unset. */
  terrainGrade?: number | null;
  /** How hard the track is, when it is pleasant, how shaded (sql/041). Absent on an older server
   *  or a road ride; edit mode then starts the three pickers unset. */
  routeDifficulty?: string | null;
  season?: string | null;
  shade?: string | null;
  /** EFFECTIVE elevation gain (m) the server persists — the organizer's manual/imported value,
   *  else the attached route's climb. Prefills the Climb field in edit mode. See
   *  sql/021-events-elevation-gain.sql. */
  elevationGain?: number | null;
  /** Organizer-set ride plan (sql/022-event-ride-plan.sql). Absent on an older server / event;
   *  edit mode then just starts these fields blank. */
  durationMin?: number | null;
  restStops?: number | null;
  isAccessible?: boolean;
  hasSupportVehicle?: boolean;
  /** PROMOTE (sql/053) — only meaningful to the System Admin. */
  promoteOnly?: boolean;
  /** PROMOTE registration text (sql/055); null/absent = the default message. */
  promoteRegistrationMessage?: string | null;
  /** Chat on/off (sql/056); absent = on. */
  chatEnabled?: boolean;
  /** Completion medal (sql/061); absent = off. */
  medalEnabled?: boolean;
  medalText?: string | null;
  /** Medal background (lib/medal-backgrounds.ts). Absent = the original look. */
  medalColorId?: string | null;
  medalStyleId?: string | null;
  /** The Organizer display name (events.organizer_group); null/absent = the creator's own name. */
  organizerGroup?: string | null;
  /** Auto check-in at the start (sql/040). Absent on an older server; edit mode then shows it on,
   *  which is the default a new ride gets. */
  autoCheckIn?: boolean;
  /** The organizer's expected head-count (sql/028), or null when they left it blank. Prefills
   *  the "Expected riders" field in edit mode. */
  expectedParticipants?: number | null;
  /** The organizer's meeting-point override (sql/050), or null/absent when there isn't one —
   *  edit mode then starts the picker showing the route's own start point. */
  meetingPoint?: { lat: number; lon: number } | null;
  meetingInstructions?: string | null;
  autoStart?: boolean;
  autoFinishAfterMin?: number | null;
  autoFinishAt?: string | null;
  /** The organizer's built-in ride-image pick (sql/051), or null/absent when none is chosen —
   *  edit mode then starts the gallery with nothing selected. */
  rideImageKey?: string | null;
}

const EVENT_ROUTE_MAX_POINTS = 5000;
const EVENT_ROUTE_MAX_PAYLOAD_BYTES = 900_000;

/**
 * The geometry actually sent to the server: the line, plus the per-point elevation series when
 * the file carried one. The two are kept together through every reduction below because they
 * MUST stay index-aligned — an elevation array that no longer matches its points would draw a
 * profile of the wrong ride, so lib/elevation-profile.ts rejects a mismatched pair outright.
 */
interface RoutePayloadGeometry {
  points: [number, number][];
  elevations: (number | null)[] | null;
}

/** Which point indices survive a reduction to `maxPoints`. Picked ONCE, then applied to both
 *  arrays, so the line and its elevation series can never drift apart. Same even-stride maths
 *  the points-only version used before the elevation series existed. */
function downsampleIndices(length: number, maxPoints: number): number[] {
  if (maxPoints <= 2) return [0, length - 1];

  const indices: number[] = [0];
  const interior = length - 2;
  const slots = maxPoints - 2;

  for (let i = 1; i <= slots; i += 1) {
    indices.push(Math.round((i * interior) / (slots + 1)));
  }

  indices.push(length - 1);
  return indices;
}

function downsampleRouteGeometry(
  geometry: RoutePayloadGeometry,
  maxPoints: number,
): RoutePayloadGeometry {
  if (geometry.points.length <= maxPoints) return geometry;

  const indices = downsampleIndices(geometry.points.length, maxPoints);
  return {
    points: indices.map((i) => geometry.points[i]),
    elevations: geometry.elevations ? indices.map((i) => geometry.elevations?.[i] ?? null) : null,
  };
}

function routePayloadBytes(
  geometry: RoutePayloadGeometry,
  distanceKm: number,
  elevationM: number | null,
): number {
  const body = JSON.stringify({
    points: geometry.points,
    distanceKm,
    elevationM,
    elevations: geometry.elevations ?? undefined,
  });
  return new TextEncoder().encode(body).length;
}

function capRoutePayload(
  points: [number, number][],
  elevations: (number | null)[] | null | undefined,
  distanceKm: number,
  elevationM: number | null,
): RoutePayloadGeometry {
  // A series that does not match the line is unusable — send the line alone rather than a
  // pairing the server would have to reject.
  const aligned = elevations && elevations.length === points.length ? elevations : null;

  let reduced = downsampleRouteGeometry({ points, elevations: aligned }, EVENT_ROUTE_MAX_POINTS);
  while (
    reduced.points.length > 2 &&
    routePayloadBytes(reduced, distanceKm, elevationM) > EVENT_ROUTE_MAX_PAYLOAD_BYTES
  ) {
    reduced = downsampleRouteGeometry(reduced, Math.max(2, Math.floor(reduced.points.length / 2)));
  }
  return reduced;
}

const ACTIVITY_TYPES: { value: SurfaceType; label: string }[] = [
  { value: "road", label: "Road" },
  { value: "mtb", label: "MTB" },
  { value: "gravel", label: "Gravel" },
  { value: "running", label: "Running" },
  // "hiking" intentionally hidden from the create/edit picker for now; the
  // SurfaceType and display mappings keep it so existing events still render.
];

/**
 * Below this the horizontal pickers stop fitting: the four Terrain chips need ~270px on one
 * un-wrapping row, the difficulty bars are 192px of fixed-width bars before their label, and
 * the two Visibility buttons split what is left in half. On a 320-340px phone all three ran
 * past the card's right edge. Under this width each becomes a native <select> instead — one
 * full-width control that cannot overflow, and a thumb-friendly wheel on iOS/Android.
 */
const NARROW_PICKER_QUERY = "(max-width: 349px)";

/** "Israel" for "IL" — the name shown on the track row when Country is not asked. */
function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

const NEW_TEAM_OPTION = "__new__";

// The three days group rides most often go out on. JS's own Date#getDay() numbering
// (0=Sunday..6=Saturday), which is what nextWeekdayStart expects.
const STARTS_AT_DAY_CHIPS: { label: string; day: number }[] = [
  { label: "Fri", day: 5 },
  { label: "Sat", day: 6 },
  { label: "Sun", day: 0 },
];

const STARTS_AT_TIME_CHIPS = [6, 7, 8];

/**
 * Keyed by the ride being edited ("new" when creating). /events/new and /events/:id/edit render
 * this same component, and React Router keeps a component's state across a navigation between
 * two routes that render the same element — so going from editing a ride to "new ride" used to
 * carry that ride's meeting point (and every other field) into the blank form. The key forces a
 * fresh form per ride.
 */
export function EventCreatePage() {
  const { eventId } = useParams();
  return <EventCreateForm key={eventId ?? "new"} />;
}

function EventCreateForm() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { eventId } = useParams();
  const isEditing = Boolean(eventId);
  const [searchParams] = useSearchParams();
  const setEventLevel = useEventExtrasStore((s) => s.setLevel);
  const setOrganizerGroup = useEventExtrasStore((s) => s.setOrganizerGroup);
  const setEventTeam = useEventExtrasStore((s) => s.setTeam);
  const setEventActivityType = useEventExtrasStore((s) => s.setActivityType);
  const setEventDistanceClimb = useEventExtrasStore((s) => s.setDistanceClimb);
  const setEventCoverImage = useEventExtrasStore((s) => s.setCoverImage);
  const extrasByEvent = useEventExtrasStore((s) => s.byEvent);
  const setEventRoute = useEventRouteStore((s) => s.setRoute);
  const clearEventRoute = useEventRouteStore((s) => s.clearRoute);
  const routerLocation = useLocation();
  // Built by lib/track-handoff.ts. Partial because an older link / bookmark may carry fewer
  // fields — each one missing is simply left for the organizer.
  const pickedTrack = (routerLocation.state ?? null) as Partial<TrackHandoff> | null;
  // Or a track drawn in the Route Builder (route-builder/RouteBuilderPage.tsx, "Ride it now").
  const builderHandoff = (routerLocation.state ?? null) as Partial<BuilderRouteHandoff> | null;
  const teams = useTeamsStore((s) => s.teams);
  const createTeam = useTeamsStore((s) => s.createTeam);
  const addEventToTeam = useTeamsStore((s) => s.addEventToTeam);
  const setLastDefaults = useLastEventDefaultsStore((s) => s.setDefaults);
  // Rides this organiser has ALREADY CREATED — the evidence behind the Country default (see the
  // `country` state below and lib/default-ride-country.ts). `myRides` is owned + joined merged,
  // so it is narrowed by ownerId here: a ride they joined tells us where someone else organises.
  // Empty while editing, where the ride's own stored country is the only right answer.
  const myRides = useEventsStore((s) => s.myRides);
  const ownedRides = useMemo(
    () => (isEditing || !profile ? [] : myRides.filter((ride) => ride.ownerId === profile.id)),
    [isEditing, myRides, profile],
  );

  // What the organizer will actually show up as on the start list. Mirrors the server's
  // PARTICIPANT_DISPLAY_COLUMNS — COALESCE(ep.name, first+last, nickname) — with ep.name NULL
  // for a joinAsRider row, so this is the real answer, not a guess. Shown read-only because
  // the create request has no name field to override it with.
  const riderDisplayName =
    [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
    profile?.nickname?.trim() ||
    null;

  const myTeams = Object.values(teams).filter((t) => profile != null && t.createdBy === profile.id);

  // Pre-fill from the last event this organizer created — "all data from my previous will
  // auto fill again but i can change" — so a recurring ride doesn't start from a blank form.
  // Only for create mode; edit mode prefills from the event being edited instead (see effect
  // below). Read once via getState() (not a subscribed hook) since this is only ever used to
  // seed initial state on mount, not to react to later changes.
  const lastDefaults = isEditing ? null : useLastEventDefaultsStore.getState().defaults;
  const initialTeamId =
    searchParams.get("team") ??
    (lastDefaults?.teamId && teams[lastDefaults.teamId] ? lastDefaults.teamId : "");

  const [name, setName] = useState("");
  // Terrain / Difficulty / Visibility collapse to dropdowns here — see NARROW_PICKER_QUERY.
  const narrowPickers = useMediaQuery(NARROW_PICKER_QUERY);

  const [activityType, setActivityType] = useState<SurfaceType>(
    lastDefaults?.activityType ?? "mtb",
  );
  const [level, setLevel] = useState<RiderLevel | null>(lastDefaults?.level ?? "intermediate");
  /**
   * How technical the ground is, 1-5 (sql/038) — mtb/gravel only.
   *
   * Starts unset rather than at a middle value, unlike `level` above: guessing a rider level
   * wrong is a mild mis-pitch, but guessing a terrain grade wrong sends someone onto rock
   * gardens on 32mm tyres. NOT carried over from the last ride's defaults for the same reason —
   * yesterday's gravel road says nothing about today's trail.
   */
  const [terrainGrade, setTerrainGrade] = useState<TerrainGrade | null>(null);
  // Route difficulty / season / shade (sql/041) — mtb and gravel only, like terrain. Server-only
  // state for the same reason: this device cannot know them for a ride it did not create.
  const [routeDifficulty, setRouteDifficulty] = useState<RouteDifficulty | null>(null);
  const [season, setSeason] = useState<TrailSeason | null>(null);
  const [shade, setShade] = useState<TrailShade | null>(null);
  // Distance/climb — near the difficulty picker below, same "no server column, persisted via
  // eventExtrasStore" story as Level. Plain strings (not numbers) since these are controlled
  // number inputs that need to hold "" while empty. Auto-filled from whatever route gets
  // picked/uploaded below (see pickEventToCopy/handleUploadRoute), but editable by hand at any
  // point — a route doesn't always carry real elevation, and this is the fallback for that.
  // `*Edited` mirrors `startsAtEdited`: once the organizer types a value in by hand, picking a
  // different route stops overwriting it.
  const [distanceKm, setDistanceKmInput] = useState("");
  const [climbM, setClimbMInput] = useState("");
  const [distanceEdited, setDistanceEdited] = useState(false);
  const [climbEdited, setClimbEdited] = useState(false);
  // Ride plan (sql/022). Duration is the organizer's estimate of how long the ride takes, held
  // as whole minutes — exactly what events.duration_min stores — and picked from two dropdowns
  // rather than typed. `null` is a real value here and means "not stated"; it is not zero.
  // Never derived from distance. `durationEdited` mirrors `climbEdited`: once set by hand,
  // copying a track stops overwriting it. Rest stops is a small count (0 = none, null = not
  // stated). Accessible is a marker the organizer sets for riders who need assistance /
  // adaptive equipment.
  const [durationMin, setDurationMin] = useState<number | null>(
    !isEditing ? (lastDefaults?.durationMin ?? null) : null,
  );
  const [durationEdited, setDurationEdited] = useState(false);
  const [restStops, setRestStops] = useState<number | null>(
    !isEditing ? (lastDefaults?.restStops ?? null) : null,
  );
  const [isAccessible, setIsAccessible] = useState(
    !isEditing ? (lastDefaults?.isAccessible ?? false) : false,
  );
  // Support / sag vehicle following the ride (sql/024). Same shape as isAccessible: a plain
  // boolean the organizer sets, false by default, and false means "none promised" — never a
  // maybe. Riders plan long and remote rides around this, so it is only ever what the organizer
  // actually ticked.
  // PROMOTE: keep the event visible as a card but locked for riders. The control only exists for
  // the System Admin (profile.canManagePromote); nobody else ever sends the field.
  const [promoteOnly, setPromoteOnly] = useState(false);
  // "Registration Information" - what a PROMOTE event shows instead of Join. Kept in the form
  // (and saved) whether or not PROMOTE is on, so switching PROMOTE off and on again loses nothing.
  const [promoteMessage, setPromoteMessage] = useState(DEFAULT_PROMOTE_MESSAGE);
  const [hasSupportVehicle, setHasSupportVehicle] = useState(
    !isEditing ? (lastDefaults?.hasSupportVehicle ?? false) : false,
  );
  // Auto check-in at the start (sql/040): a rider who opens the app near the start, around the
  // start time, is marked arrived automatically — shown to the organizer as "Auto", in its own
  // colour, next to the arrivals they tick by hand. ON by default and deliberately NOT remembered
  // from the last ride the way the switches above are: it is the safe, useful default, and an
  // organizer who wants it off says so per ride. The radius and time window are server config.
  const [autoCheckIn, setAutoCheckIn] = useState(true);
  // "Enable Chat" (sql/056). On by default, and for every existing ride. Independent of PROMOTE.
  const [chatEnabled, setChatEnabled] = useState(true);
  // Completion medal (sql/061). OFF by default and for every existing ride. medalLoadedOn = the
  // ride had it on when the edit form opened: only then (or when switched on now) are the medal
  // fields sent at all, so a medal-off ride's save is byte-for-byte what it was before.
  const [medalEnabled, setMedalEnabled] = useState(false);
  const [medalText, setMedalText] = useState("");
  const [medalLoadedOn, setMedalLoadedOn] = useState(false);
  const [invalidMedalText, setInvalidMedalText] = useState(false);
  // The medal's background: one of 20 colours × 10 styles (sql/061). Defaults to the original
  // medal look. Sent with the other medal fields, and snapshotted onto every awarded medal.
  const [medalColorId, setMedalColorId] = useState(DEFAULT_MEDAL_COLOR);
  const [medalStyleId, setMedalStyleId] = useState(DEFAULT_MEDAL_STYLE);
  // How many riders the organizer expects to turn up (sql/028). Held as text so the field can
  // be cleared back to empty; parsed to a positive int (or null) on submit. NOT a capacity —
  // the real cap is this account's plan limit, which the server enforces and which the plan
  // hint below the field shows the organizer.
  const [expectedParticipants, setExpectedParticipants] = useState<string>(
    !isEditing && lastDefaults?.expectedParticipants != null
      ? String(lastDefaults.expectedParticipants)
      : "",
  );
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [teamId, setTeamId] = useState<string>(initialTeamId);
  const [newTeamName, setNewTeamName] = useState("");
  // The Organizer display name. null = untouched, so the field shows (and saves as) the creator's
  // own name; see organizerForRequest. Display only: the owner is always the signed-in creator.
  const { displayName: creatorName } = useMyIdentity();
  const [organizerGroup, setOrganizerGroupInput] = useState<string | null>(null);
  const organizerValue = organizerGroup ?? creatorName;
  const [requiresApproval, setRequiresApproval] = useState(lastDefaults?.requiresApproval ?? false);
  const [ridersListVisible, setRidersListVisible] = useState(
    lastDefaults?.ridersListVisible ?? true,
  );
  const [visibility, setVisibility] = useState<"public" | "private">(
    lastDefaults?.visibility ?? "private",
  );
  // Deliberately blank on create, never a silent default: a pre-filled "next Saturday" looked
  // like a real, chosen value, so an organizer who forgot to touch it shipped a ride on the
  // wrong day with no error at any point (reported directly). The day/time quick-pick chips
  // below give the one-tap speed a default bought, without a value existing before anyone
  // asked for one — so the "start date/time are required" check above actually has something
  // to catch.
  const [startsAt, setStartsAt] = useState("");
  const [startsAtEdited, setStartsAtEdited] = useState(false);
  /** The day picked in RideDateField while its time is still empty ("YYYY-MM-DD"), else null. */
  const startsAtDraftDate = useRef<string | null>(null);
  /** The start the edit form loaded with — an unchanged start may stay in the past. */
  const [originalStartsAt, setOriginalStartsAt] = useState("");
  /** An auto-finished ride that never started (server `canReschedule`): editable to fix the
   *  date, and saving a future date reopens it. */
  const [reopening, setReopening] = useState(false);
  const [dateHint, setDateHint] = useState<string | null>(null);
  // The meeting point is per-ride: a new ride starts with none (it falls back to the route's
  // start). Never seeded from the previous ride — that was the stale meeting-point bug.
  const [location, setLocation] = useState("");
  const [area, setArea] = useState(lastDefaults?.area ?? "");
  // A coarse region key (src/lib/regions.ts) — the "Area" dropdown. Auto-suggested from the
  // route's start point once one is attached (see the effect below), then editable; the flag
  // stops that suggestion overwriting a choice the organiser made.
  const [region, setRegion] = useState<string>("");
  const [regionEdited, setRegionEdited] = useState(false);
  /**
   * The country the ride is IN — which is not always the country the organiser lives in.
   *
   * Until now this was never asked: create stamped events.country from `profile.country`
   * silently and edit never sent it at all, so an organiser running a ride abroad had no way
   * to say so and no way to correct it afterwards. Find Rides filters on this column, so a
   * wrong stamp is what puts a Swedish ride in front of every Israeli rider.
   *
   * Seeded from where this organiser ALREADY creates rides, else their own country — see
   * lib/default-ride-country.ts for the full order — and overridable either way.
   */
  const [country, setCountry] = useState<string>(() =>
    defaultRideCountry({
      // myRides is not read here: this runs once, before the store has necessarily loaded, and
      // the effect below is what applies it. The device-local memory of the last create is
      // available synchronously, so the field is right on first paint for a returning organiser.
      lastUsedCountry: lastDefaults?.country,
    }),
  );
  // Same "never clobber a value that is already settled" rule as regionEdited/startsAtEdited:
  // set once the organiser picks a country, or once an edit loads the ride's stored one.
  const [countrySettled, setCountrySettled] = useState(false);
  const [description, setDescription] = useState("");
  // Create: stays null → the event falls back to the organizer's own profile cover (see
  // app/useOwnerCover.ts). Edit: an event that already has a custom cover keeps it (the effect
  // below re-hydrates this and handleSubmit re-persists it) — the upload UI is just disabled.
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string | null>(null);
  // The organizer's built-in ride-image pick (events.rideImageKey, sql/051). null = none chosen
  // (falls back to the cover chain — owner's avatar/cover, then a generated placeholder). Create:
  // stays null unless the organizer taps one in the gallery. Edit: hydrated from the loaded
  // event below and re-sent on every save, same as every other simple field on this page.
  const [rideImageKey, setRideImageKey] = useState<string | null>(null);
  // The live, server-fetched ride-image catalog (GET /api/v1/ride-images) — a System Admin's
  // upload or disable shows up here with no rebuild. Falls back to the compiled static list
  // (lib/ride-images.ts) until the fetch resolves — see lib/ride-images-dynamic.ts.
  const rideImages = useRideImages();
  // "Am I also riding?" — asked for directly ("i need to be asked also if i am also ridewr and
  // what is my nick name"). Create-only (see the field's `!isEditing` guard below): re-asking
  // on every edit save risked adding a duplicate roster row each time.
  //
  // This rides along on the create request itself as `joinAsRider`, which is the ONLY way to
  // put the organizer on the start list as themselves: the server joins them by user_id
  // (event.service.ts's createEvent → upsertParticipant). The previous approach — creating the
  // event, then POSTing the organizer through the manual-add endpoint — wrote a row with
  // user_id NULL, an anonymous rider nobody could match against the signed-in account, so the
  // organizer never got marked "(ME)" and could rejoin as a second, duplicate row.
  //
  // A consequence of joining by account: the roster name comes from the account
  // (COALESCE(first+last, nickname), server-side), not from a per-event nickname. The free-text
  // nickname box that used to sit here is gone rather than kept as decoration — it fed only the
  // manual-add call, and `joinAsRider` carries no name field. Changing that name is an account
  // edit, which is what riderDisplayName below points at.
  //
  // Default CHECKED: the creator is assumed to be riding their own event, so a participant row
  // (and therefore event.myParticipant.id) exists by default — which is what LIVE location
  // sharing needs (LiveEventPage.tsx). Explicitly unticking it sends joinAsRider: false and the
  // organizer stays organizer-only, with no participant row. Nothing here forces every owner
  // into event_participants server-side — that stays gated on joinAsRider (event.service.ts).
  const [imRiding, setImRiding] = useState(true);

  // Edit-mode only, for the Danger Zone below — "ride that i create and didnt start i can
  // delete," asked for directly. Not read anywhere else; the live/finished check right after
  // the fetch below already redirects away before this would ever see those two statuses.
  const [eventStatus, setEventStatus] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createSuccess, setCreateSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mandatory-on-create fields (name/map/date) — asked for directly. Clicking Save with any
  // of these unfilled shows a red border instead of blocking the click outright; typing in
  // that field (or picking a route) clears its flag right away, not just on next submit.
  const [invalidStartsAt, setInvalidStartsAt] = useState(false);
  const [invalidRoute, setInvalidRoute] = useState(false);
  const [invalidDescription, setInvalidDescription] = useState(false);

  const [galleryOpen, setGalleryOpen] = useState(false);
  const [copiedFrom, setCopiedFrom] = useState<EventSummary | null>(null);
  const [copiedRoute, setCopiedRoute] = useState<EventRoute | null>(null);
  /**
   * A public route picked in Find Tracks (TrackCard's "Plan a ride with this track"), handed
   * over through router state. Held as an ID, not as geometry, because the server can attach
   * the existing library row directly — POST /events/:eventId/route accepts { routeId }, which
   * links this very route instead of storing a second copy of the same line. A fix to the
   * original then reaches every ride using it.
   *
   * Until this existed, that button was a bare <Link to="/events/new"> that passed nothing: the
   * picked track was dropped and the create form opened blank.
   */
  const [fromRouteId, setFromRouteId] = useState<number | null>(null);
  /**
   * The KNOWN track this ride is being built from (Find Tracks, the picker, a shared link) —
   * its name, country and terrain. null for an uploaded file or no track. While set, the form
   * takes terrain + country from it and hides those two fields (lib/track-prefill.ts); removing
   * the track clears it and they come back.
   */
  const [trackSource, setTrackSource] = useState<TrackSource | null>(null);
  const trackLocks = trackFieldLocks(trackSource);
  const [copyLoading, setCopyLoading] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedRestStops, setUploadedRestStops] = useState<[number, number][]>([]);
  /**
   * Edit mode: this event already has a route attached on the server, loaded below so the
   * organizer sees it (with a Remove button) instead of a form that looks route-less and
   * silently keeps the old track. Cleared the moment they upload/browse a replacement — the
   * server's POST /events/:id/route is a full replace — or hit Remove. `removeExistingRoute`
   * then remembers a Remove with no replacement so submit() fires DELETE /events/:id/route.
   */
  const [existingRouteAttached, setExistingRouteAttached] = useState(false);
  const [removeExistingRoute, setRemoveExistingRoute] = useState(false);
  /**
   * The track's flyover video (lib/route-video.ts, app/TrackVideoField.tsx). `trackVideo` is the
   * SAVED track's id/owner/video, loaded in edit mode — its owner manages the video live.
   * `pendingVideo` is a file picked for a NEW track uploaded in this form: that track has no id
   * until the ride is saved, so the file is uploaded right after saveExtras() creates it.
   */
  const [trackVideo, setTrackVideo] = useState<EventRouteVideo | null>(null);
  const [pendingVideo, setPendingVideo] = useState<File | null>(null);
  /**
   * The organizer's meeting-point override (events.meeting_lat/meeting_lon, sql/050), or null to
   * use the attached route's own start point — the default, and what almost every ride keeps.
   * Set only through the small map picker below ("Change meeting point"); never touched by
   * picking/uploading/removing a track, so switching tracks never silently discards a meeting
   * point the organizer chose on purpose.
   */
  const [meetingPoint, setMeetingPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [meetingPointEditing, setMeetingPointEditing] = useState(false);
  /** The pin's position while the picker is open, uncommitted until "Save meeting point". */
  const [meetingPointDraft, setMeetingPointDraft] = useState<[number, number] | null>(null);
  const [meetingInstructions, setMeetingInstructions] = useState("");
  const [automation, setAutomation] = useState<Automation>(NO_AUTOMATION);
  // Required fields that are empty RIGHT NOW — outlined red from the first render, lifted the
  // moment the field is valid, restored if cleared. Save-time errors (a past date, a missing
  // track after a failed copy) still come from the invalid* flags below.
  const emptyRequired = emptyRequiredCreateFields({
    name,
    startsAt,
    hasRoute: copiedRoute != null || fromRouteId != null,
    isEditing,
    medalEnabled,
    medalText,
  });
  const showInvalidName = emptyRequired.name;
  const showInvalidStartsAt = emptyRequired.startsAt || invalidStartsAt;
  const showInvalidRoute = emptyRequired.route || invalidRoute;
  const showInvalidMedalText = emptyRequired.medalText || invalidMedalText;
  /** A brand-new line (uploaded file / drawn) — the rider will own the track it creates, so a
   *  video can be picked now and uploaded after save. Library / copied tracks are not: their
   *  video belongs to whoever owns that track (managed from Manage Ride if that is this rider). */
  const newTrackInForm =
    !existingRouteAttached && copiedRoute != null && copiedFrom == null && fromRouteId == null;
  // A video picked for a track the rider then removed must not reappear on the next upload.
  useEffect(() => {
    if (!newTrackInForm) setPendingVideo(null);
  }, [newTrackInForm]);
  /** Any track on the form — a known one, an uploaded file, or (edit) the saved one. */
  const trackAttached =
    copiedFrom != null || fromRouteId != null || uploadedFileName != null || existingRouteAttached;
  /**
   * Set the moment the organizer uploads / browses / removes a track, so the edit-mode prefill
   * effect below — which is still finishing its fetches after the form goes interactive — can't
   * land on top of that choice and put the old distance/climb back.
   */
  const trackChoiceTouchedRef = useRef(false);
  /**
   * Bumped every time the organizer settles on a track (upload, copy-from-ride, clear, or the
   * Find Tracks deep-link effect below) — each of those also kicks off an async fetch of the
   * FULL geometry for a nicer preview. Without this, an organizer who briefly considered an old
   * track and then uploaded their own GPX before that first fetch resolved would have the old
   * track's points silently land on top of the new upload the moment it finally came back — a
   * real bug reported directly ("i create ride and upload track but somehow as other user i see
   * the meeting point of a few weeks old [ride]"): the "meeting point" is just points[0] of
   * whatever route got saved, so the stale geometry looked like a wrong meeting point. Every
   * such fetch captures a generation token at the moment it starts and checks it's still
   * current (lib/generation-guard.ts) before applying its result.
   */
  const trackGenerationRef = useRef(createGenerationGuard());
  /** History entries whose router-state hand-off (Find Tracks / Route Builder) was already
   *  applied. Going back to an entry re-reads its state as a new object; without this, closing
   *  the builder would re-apply an old hand-off over the route the organizer just drew. */
  const appliedHandoffKeysRef = useRef(new Set<string>());
  /** The route that came from the Route Builder, so a saved ride can retire the builder draft. */
  const builderRouteRef = useRef<EventRoute | null>(null);
  /** The builder was opened from this page (so closing it is a Back, not a replace). */
  const builderOpenedHereRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const descriptionInputRef = useRef<HTMLTextAreaElement>(null);

  const [loadingEvent, setLoadingEvent] = useState(isEditing);

  // Create mode only: this rider's fresh weekly-ride usage + limit, straight from the server.
  // The cached `profile` can be stale (it's only refreshed on cold start / profile edit), and
  // "how many rides have I made this week" changes every time they create one. Falls back to
  // profile.usage / effectiveLimits(profile) when the fetch fails — see ridesUsed/ridesMax
  // below. Client-side this only disables Save; the server 409s (PLAN_LIMIT) on the real cap.
  const [weekRides, setWeekRides] = useState<{ used: number; max: number } | null>(null);

  // Edit mode — load the existing event + its client-only extras and prefill every field,
  // "edit event take us to like the create so i change anything." Route/track is
  // deliberately not prefilled: it was never persisted anywhere on create either (see the
  // Track section's doc comment above), so there's nothing real to show back.
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    setLoadingEvent(true);
    (async () => {
      // Set true once the server answers for difficulty / activity type, so the device-local
      // extras below don't overwrite a real server value with a stale one.
      let serverHasLevel = false;
      let serverHasActivity = false;
      let serverHasElevation = false;
      let serverHasOrganizer = false;
      const cached = await getCachedEvent(eventId);
      if (cached && !cancelled) {
        setName(cached.name);
        setLocation(cached.location ?? "");
        setArea(cached.area ?? "");
        setVisibility(cached.visibility);
        if (cached.startsAt) setStartsAt(toDatetimeLocalValue(new Date(cached.startsAt)));
      }
      try {
        const found = await apiRequest<ExistingEvent>(`/events/${eventId}`);
        if (cancelled) return;
        // The server rejects PATCH /events/:eventId once live/finished (Manage mode is
        // add/remove riders + pause/stop only, not general details) — redirect here rather
        // than let the save button fail after a full form load.
        if ((found.status === "live" || found.status === "finished") && !found.canReschedule) {
          navigate(`/events/${eventId}`, {
            replace: true,
            state: {
              message:
                found.status === "live"
                  ? "This event is live — use Manage to add/remove riders or stop it."
                  : "This event has finished and can no longer be edited.",
            },
          });
          return;
        }
        setEventStatus(found.status);
        setName(found.name);
        setLocation(found.location ?? "");
        setArea(found.area ?? "");
        if (found.region) {
          setRegion(found.region);
          setRegionEdited(true);
        }
        // The ride's stored country, not the organiser's. An older event (or a server without
        // sql/030) sends nothing, and the profile seed below stands.
        if (found.country) setCountry(found.country);
        // Settled either way: on an edit the organiser's own country must never overwrite what
        // the ride already says, and for a pre-030 event with no country the safest thing is to
        // leave the locale guess alone rather than re-stamp it from whoever is editing.
        setCountrySettled(true);
        setDescription(found.description ?? "");
        setVisibility(found.visibility);
        if (found.startsAt) {
          const loaded = toDatetimeLocalValue(new Date(found.startsAt));
          setStartsAt(loaded);
          setOriginalStartsAt(loaded);
        }
        setReopening(found.canReschedule === true);
        setRequiresApproval(found.requiresApproval);
        setRidersListVisible(found.showParticipants);
        // Server value wins for difficulty / activity type — it is the same for every device
        // now. The device-local extras below only fill a gap for an event created before the
        // client sent these (or edited on a different device).
        if (found.level) {
          setLevel(found.level);
          serverHasLevel = true;
        }
        if (found.activityType) {
          setActivityType(found.activityType);
          serverHasActivity = true;
        }
        // Server-only: a terrain grade is not something this device can know about a ride it
        // did not create, so there is no local-extras fallback for it.
        setTerrainGrade(asTerrainGrade(found.terrainGrade));
        setRouteDifficulty(asRouteDifficulty(found.routeDifficulty));
        setSeason(asTrailSeason(found.season));
        setShade(asTrailShade(found.shade));
        // Server-only, same as terrainGrade above: no local-extras fallback for a ride this
        // device did not create.
        setRideImageKey(found.rideImageKey ?? null);
        // Server-persisted effective elevation wins — it survives logout/login and is the
        // same on every device, and `serverHasElevation` keeps the stale local extras below
        // off it. NOT marked "edited": a prefilled value is what the ride currently says, not
        // something the organizer typed this session, and latching it here was what left the
        // old climb standing after the track it came from was replaced or removed.
        if (found.elevationGain != null) {
          serverHasElevation = true;
          if (!trackChoiceTouchedRef.current) setClimbMInput(String(found.elevationGain));
        }
        // Ride plan — server is the only source (no local-extras fallback for these).
        if (found.durationMin != null) {
          setDurationMin(found.durationMin);
          setDurationEdited(true);
        }
        if (found.restStops != null) setRestStops(found.restStops);
        setIsAccessible(found.isAccessible ?? false);
        setHasSupportVehicle(found.hasSupportVehicle ?? false);
        setPromoteOnly(found.promoteOnly ?? false);
        setPromoteMessage(promoteMessageOf(found.promoteRegistrationMessage));
        if (found.organizerGroup?.trim()) {
          serverHasOrganizer = true;
          setOrganizerGroupInput(found.organizerGroup);
        }
        setAutoCheckIn(found.autoCheckIn ?? true);
        setChatEnabled(found.chatEnabled !== false);
        setMedalEnabled(found.medalEnabled === true);
        setMedalLoadedOn(found.medalEnabled === true);
        setMedalText(found.medalText ?? "");
        setMedalColorId(found.medalColorId ?? DEFAULT_MEDAL_COLOR);
        setMedalStyleId(found.medalStyleId ?? DEFAULT_MEDAL_STYLE);
        setExpectedParticipants(
          found.expectedParticipants != null ? String(found.expectedParticipants) : "",
        );
        setMeetingPoint(found.meetingPoint ?? null);
        setMeetingInstructions(found.meetingInstructions ?? "");
        setAutomation({
          autoStart: found.autoStart === true,
          autoFinishAfterMin: found.autoFinishAfterMin ?? null,
          autoFinishAt: found.autoFinishAt ?? null,
        });
      } catch {
        // Cached summary (if any) is already on screen — a failed refresh isn't fatal here.
      } finally {
        if (!cancelled) setLoadingEvent(false);
      }

      // The route already attached to this event, so the edit form shows it (with a Remove
      // button) rather than an empty Upload / Browse choice that hides the real track. The
      // organizer replaces it by uploading/browsing (server POST is a full replace) or drops
      // it with Remove (submit() then fires DELETE). Best-effort — a failed fetch just leaves
      // the choices showing, same as before this loaded anything.
      try {
        const attached = await apiRequest<EventRoute | null>(`/events/${eventId}/route`);
        if (!cancelled && attached?.points?.length) {
          setCopiedRoute(attached);
          setExistingRouteAttached(true);
          // Who owns this track and whether it has a video — best-effort, like the route.
          void fetchEventRouteVideo(eventId)
            .then((info) => {
              if (!cancelled) setTrackVideo(info);
            })
            .catch(() => undefined);
        }
      } catch {
        // No route, offline, or an older server — the Upload / Browse choices show instead.
      }

      // Read imperatively (not the reactive `extrasByEvent` above): this must stay out of
      // the effect's dependency array, see comment below.
      const existingExtras = useEventExtrasStore.getState().byEvent[eventId];
      if (existingExtras && !cancelled) {
        if (!serverHasLevel && existingExtras.level) setLevel(existingExtras.level);
        if (!serverHasActivity && existingExtras.activityType)
          setActivityType(existingExtras.activityType);
        if (existingExtras.teamId) setTeamId(existingExtras.teamId);
        else if (existingExtras.organizerGroup && !serverHasOrganizer)
          setOrganizerGroupInput(existingExtras.organizerGroup);
        // Same rule as the server values above: prefilled, not hand-typed, so an explicit
        // track action can still replace or clear them.
        if (existingExtras.distanceKm != null && !trackChoiceTouchedRef.current) {
          setDistanceKmInput(String(existingExtras.distanceKm));
        }
        if (
          !serverHasElevation &&
          existingExtras.climbM != null &&
          !trackChoiceTouchedRef.current
        ) {
          setClimbMInput(String(existingExtras.climbM));
        }
        if (existingExtras.coverImageDataUrl) {
          setCoverImageDataUrl(existingExtras.coverImageDataUrl);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Deliberately only [eventId, navigate]: this must run once on mount for a given event, not
    // every time extras change afterward (e.g. from picking a team mid-edit), or it would stomp
    // on what the organizer just typed. Extras are read via getState() above specifically so
    // they aren't a reactive dependency here. `navigate` is referentially stable (react-router),
    // so including it doesn't change when this effect actually re-runs.
  }, [eventId, navigate]);

  // Create mode: pull fresh entitlements + usage so "rides used this week" is current, not
  // whatever the cached profile last held. Best-effort — a failed fetch just leaves weekRides
  // null and the render falls back to profile.usage / effectiveLimits(profile).
  useEffect(() => {
    if (isEditing) return;
    let cancelled = false;
    apiRequest<{
      entitlements?: { maxEventsPerWeek: number };
      usage?: { eventsThisWeek: number };
    }>("/users/me")
      .then((me) => {
        if (cancelled || !me.entitlements || !me.usage) return;
        setWeekRides({
          used: me.usage.eventsThisWeek,
          max: me.entitlements.maxEventsPerWeek,
        });
      })
      .catch(() => {
        // Offline / server error — the fallback in ridesUsed/ridesMax covers it.
      });
    return () => {
      cancelled = true;
    };
  }, [isEditing]);

  // Default to the organizer's own team once it's loaded — asked for directly ("if i alredy
  // have my team it bee as default"). Only when nothing was already picked (no ?team= param,
  // nothing chosen by hand yet) and there's exactly one candidate — with more than one, a
  // silent guess would be as likely to pick the wrong squad as the right one.
  useEffect(() => {
    if (teamId || myTeams.length !== 1) return;
    setTeamId(myTeams[0].id);
  }, [myTeams, teamId]);

  // Readiness meter: a dopamine touch, not a gate — the submit button below is still only
  // disabled on an empty name, same rule as before this page had a cockpit skin.
  const readinessFields = [
    activityType,
    name.trim(),
    location.trim(),
    area.trim(),
    startsAt,
    description.trim(),
    copiedFrom || fromRouteId != null || uploadedFileName || existingRouteAttached ? "route" : "",
  ];
  const readinessCount = readinessFields.filter(Boolean).length;
  const readinessPct = Math.round((readinessCount / readinessFields.length) * 100);
  const armed = readinessPct === 100;

  // "Rides used this week" — the fresh server fetch wins; the cached profile is the fallback,
  // then the offline defaults. Only gates create mode (editing an existing ride never counts
  // against the weekly create limit). The message frames it as a rolling window because the
  // server's `eventsThisWeek` is "created in the last 7 days".
  const ridesUsed = weekRides?.used ?? profile?.usage?.eventsThisWeek ?? 0;
  const ridesMax = weekRides?.max ?? effectiveLimits(profile).maxEventsPerWeek;
  // The organizer's own per-event rider cap — shown next to "Expected riders" so they know the
  // ceiling, but it is never sent to viewers (it is not the "/ N" on the ride page).
  const planMaxParticipants = effectiveLimits(profile).maxParticipantsPerEvent;
  // Where this organiser actually puts rides, once My Rides and the profile have resolved —
  // asked for directly ("if he already created rides at some country that country will have to
  // be the default"). The rule itself is lib/default-ride-country.ts; only rides they OWN are
  // passed, because a ride they merely joined says where someone ELSE organises.
  //
  // It RE-DERIVES as inputs arrive rather than settling on the first one, and this matters:
  // /users/me and My Rides land independently, and the profile usually wins that race. An
  // effect that stopped after its first run would therefore stamp the organiser's HOME country
  // on a cold start and then ignore the ten Swedish rides that arrived a moment later —
  // exactly the case this was asked for. Re-running is free: setCountry with the value it
  // already holds is a no-op in React.
  //
  // `countrySettled` is what makes it stop, and it means what it always did — the organiser
  // picked a country for this ride, or an edit loaded the ride's own. Neither is ever
  // overwritten by a late-arriving list.
  useEffect(() => {
    if (countrySettled) return;
    if (ownedRides.length === 0 && !profile?.country) return;
    setCountry(
      defaultRideCountry({
        ownRides: ownedRides,
        lastUsedCountry: lastDefaults?.country,
        profileCountry: profile?.country,
      }),
    );
  }, [countrySettled, ownedRides, lastDefaults?.country, profile?.country]);

  const hasRidesUsage = weekRides != null || profile?.usage != null;
  const ridesLimitReached = !isEditing && hasRidesUsage && ridesUsed >= ridesMax;
  const weeklyLimitMessage = `You've reached your ${ridesMax} rides this week — it frees up 7 days after your earliest one.`;

  // Auto-fills Distance/Climb from a picked/uploaded route's own numbers — only while the
  // organizer hasn't typed something in by hand (`*Edited`), same "never clobber a hand-typed
  // value" rule startsAtEdited already follows for the quick-add date guess.
  function applyRouteDistanceClimb(route: EventRoute) {
    if (!distanceEdited) setDistanceKmInput(String(route.distanceKm));
    if (!climbEdited) setClimbMInput(route.elevationM != null ? String(route.elevationM) : "");
    // Same rule for the Area dropdown: classify the route's start point into a region and
    // pre-select it, unless the organiser has already chosen one.
    // IL_REGIONS and classifyRegion cover Israel only, so this guess is meaningless for a ride
    // anywhere else — a Swedish route's start point would either match nothing or, worse, land
    // in a bounding box it has no business in.
    if (!regionEdited && country === "IL") {
      const start = route.points?.[0];
      const guess = start ? classifyRegion(start[0], start[1]) : null;
      if (guess) setRegion(guess);
    }
  }

  /**
   * Take what a KNOWN track already says (asked for directly: "reuse as much track information
   * as possible"). Name, terrain and country always follow the track; the rest fills only a
   * field still empty, so nothing typed by hand is overwritten. A value the track does not carry
   * is left alone — never guessed. Functional setters: the Find Tracks handoff calls this from a
   * mount effect, before any of this render's values are current.
   */
  function applyTrackFacts(facts: {
    name: string | null | undefined;
    country: string | null | undefined;
    region: string | null | undefined;
    activityType: SurfaceType | null | undefined;
    terrainGrade: number | null | undefined;
    routeDifficulty: string | null | undefined;
    season: string | null | undefined;
    shade: string | null | undefined;
    durationMin: number | null | undefined;
  }) {
    const trackName = facts.name?.trim() || null;
    const code = trackCountry(facts.country);
    setTrackSource({ name: trackName, country: code, activityType: facts.activityType ?? null });
    if (trackName) {
      setName((current) => current || trackName);
    }
    if (facts.activityType) setActivityType(facts.activityType);
    if (code) {
      setCountry(code);
      setCountrySettled(true);
      if (code === "IL" && facts.region && !regionEdited) setRegion(facts.region);
    }
    const grade = asTerrainGrade(facts.terrainGrade);
    if (grade != null) setTerrainGrade((current) => current ?? grade);
    const difficulty = asRouteDifficulty(facts.routeDifficulty);
    if (difficulty) setRouteDifficulty((current) => current ?? difficulty);
    const trackSeason = asTrailSeason(facts.season);
    if (trackSeason) setSeason((current) => current ?? trackSeason);
    const trackShade = asTrailShade(facts.shade);
    if (trackShade) setShade((current) => current ?? trackShade);
    if (!durationEdited && facts.durationMin != null) {
      const minutes = facts.durationMin;
      setDurationMin((current) => current ?? minutes);
    }
  }

  async function pickEventToCopy(event: EventSummary) {
    trackChoiceTouchedRef.current = true;
    const generation = trackGenerationRef.current.next();
    setCopiedFrom(event);
    // A replacement track — the server POST is a full replace, so an already-attached route
    // needs no separate detach.
    setExistingRouteAttached(false);
    setRemoveExistingRoute(false);
    // Whatever track was chosen before, this replaces it. Without this, a rider who arrived
    // from Find Tracks (fromRouteId set) and then picked a ride here would still SAVE the Find
    // Tracks route: saveExtras checks fromRouteId first, and nothing ever cleared it. They got
    // a track they did not choose, and the copy would have been counted against it too.
    setFromRouteId(null);
    setUploadedFileName(null);
    setUploadedRestStops([]);
    setGalleryOpen(false);
    setCopyLoading(true);
    setInvalidRoute(false);
    applyTrackFacts({
      name: event.name,
      country: event.country,
      region: event.region,
      activityType: event.activityType,
      terrainGrade: event.terrainGrade,
      routeDifficulty: event.routeDifficulty,
      season: event.season,
      shade: event.shade,
      durationMin: event.durationMin,
    });

    // "Copy all elements except the date" — everything about the source event carries over
    // except startsAt, which stays whatever the organizer already set (or leaves blank to set
    // next). Only fills in fields still at their default, so it never clobbers something typed
    // in by hand before picking a track.
    if (!location.trim()) setLocation(event.location ?? "");
    if (!area.trim()) setArea(event.area ?? "");
    // Ride plan carries over as the default too — "if user copy track from other you may copy
    // this also as default time". Same rule as everything else here: only when the organizer
    // hasn't already set it by hand.
    if (!durationEdited && durationMin === null && event.durationMin != null) {
      setDurationMin(event.durationMin);
    }
    if (restStops === null && event.restStops != null) setRestStops(event.restStops);
    if (event.isAccessible) setIsAccessible(true);
    if (event.hasSupportVehicle) setHasSupportVehicle(true);
    if (!expectedParticipants.trim() && event.expectedParticipants != null) {
      setExpectedParticipants(String(event.expectedParticipants));
    }
    const sourceExtras = extrasByEvent[event.id];
    if (level === null && sourceExtras?.level) setLevel(sourceExtras.level);
    if (!teamId && sourceExtras?.teamId) {
      setTeamId(sourceExtras.teamId);
    } else if (!teamId && organizerGroup === null && sourceExtras?.organizerGroup) {
      setOrganizerGroupInput(sourceExtras.organizerGroup);
    }

    try {
      const route = await apiRequest<EventRoute | null>(`/events/${event.id}/route`);
      // The organizer moved on to a different track (or uploaded their own) while this was in
      // flight — applying it now would silently overwrite their newer, real choice.
      if (!trackGenerationRef.current.isCurrent(generation)) return;
      if (!route) {
        // The source event has no saved route — never fabricate one (BUGS.md: never show
        // mock/fake route). The invalidRoute flag surfaces the missing-route state.
        setCopiedFrom(null);
        setCopiedRoute(null);
        setTrackSource(null);
        setInvalidRoute(true);
        return;
      }
      setCopiedRoute(route);
      applyRouteDistanceClimb(route);
    } finally {
      setCopyLoading(false);
    }
  }

  function clearCopiedTrack() {
    trackChoiceTouchedRef.current = true;
    trackGenerationRef.current.next();
    // Edit mode: if the track being removed is the one already saved on the server, remember
    // to detach it on Save (DELETE /events/:id/route). Picking a replacement afterwards clears
    // this again — the replacement's POST is a full replace and needs no separate delete.
    if (existingRouteAttached) setRemoveExistingRoute(true);
    setExistingRouteAttached(false);
    setCopiedFrom(null);
    setCopiedRoute(null);
    // Removing the track has to remove ALL of it. Leaving fromRouteId set meant the ride still
    // saved with the Find Tracks route the rider had just cleared off the form.
    setFromRouteId(null);
    // Terrain + Country come back on screen, with Upload / See other rides, so another track
    // can be chosen.
    setTrackSource(null);
    setUploadedFileName(null);
    setUploadedRestStops([]);
    // Only clears values that came from the route being removed — a hand-typed distance/climb
    // stays put, same "never clobber a hand-typed value" rule as everywhere else here.
    if (!distanceEdited) setDistanceKmInput("");
    if (!climbEdited) setClimbMInput("");
  }

  function handleUploadRoute(uploaded: UploadedTrack) {
    trackChoiceTouchedRef.current = true;
    trackGenerationRef.current.next();
    // A replacement track — the server POST is a full replace, so no separate detach is owed
    // even if this event already had a route.
    setExistingRouteAttached(false);
    setRemoveExistingRoute(false);
    setCopiedFrom(null);
    // Same reason as pickEventToCopy: an uploaded file replaces any previously picked track,
    // and a stale fromRouteId would otherwise win in saveExtras and attach that route instead.
    setFromRouteId(null);
    // A file says nothing about country or terrain — the organizer answers both.
    setTrackSource(null);
    setCopyLoading(false);
    setGalleryOpen(false);
    setCopiedRoute(uploaded.route);
    setUploadedFileName(uploaded.fileName);
    setUploadedRestStops(uploaded.restStops);
    setInvalidRoute(false);
    applyRouteDistanceClimb(uploaded.route);
    // Uploading (or replacing) a GPX is an explicit action: the new file's own numbers win
    // even over values the organizer typed earlier, and the "edited" latches are cleared so
    // they can still override them before Save. Distance always comes with the file; a file
    // with no elevation data leaves the climb alone — never wiped, never invented.
    setDistanceKmInput(String(uploaded.route.distanceKm));
    setDistanceEdited(false);
    if (uploaded.route.elevationM != null) {
      setClimbMInput(String(uploaded.route.elevationM));
      setClimbEdited(false);
    }
  }

  // Day/time quick-pick chips — the one-tap replacement for the old silent "next Saturday"
  // default (see the startsAt state's own comment). A day chip keeps whatever hour is already
  // set (defaulting to 07:00 when nothing is); a time chip keeps whatever day is already set
  // (defaulting to the next Saturday when nothing is) — so either order of tapping lands on a
  // sensible combined value in exactly two taps.
  function pickStartsAtDay(day: number) {
    const hour = startsAt ? Number(startsAt.slice(11, 13)) : 7;
    setStartsAt(toDatetimeLocalValue(nextWeekdayStart(day, hour)));
    setStartsAtEdited(true);
    setDateHint(null);
    setInvalidStartsAt(false);
  }

  function pickStartsAtTime(hour: number) {
    // A day picked in the date fields while the time is still empty counts: the chip completes
    // it rather than jumping to next Saturday.
    const base = startsAt
      ? new Date(startsAt)
      : startsAtDraftDate.current
        ? new Date(`${startsAtDraftDate.current}T00:00`)
        : nextWeekdayStart(6, hour);
    base.setHours(hour, 0, 0, 0);
    setStartsAt(toDatetimeLocalValue(base));
    setStartsAtEdited(true);
    setDateHint(null);
    setInvalidStartsAt(false);
  }

  function handleDescriptionChange(value: string) {
    setDescription(value);
    if (startsAtEdited) return; // never override a start time the organizer set by hand
    const found = parseQuickAdd(value);
    if (!found) {
      setDateHint(null);
      return;
    }
    setStartsAt(toDatetimeLocalValue(found.date));
    setDateHint(
      `Detected "${found.label}" → ${formatRideStart(toDatetimeLocalValue(found.date))}. Edit Start time above to change it.`,
    );
  }

  // Creates the team right away instead of waiting for the whole event to save — asked for
  // directly. Switches the dropdown over to the real team the moment it exists, same as
  // picking any other team, so "New team name" and its Save button both disappear.
  /**
   * Apply a track picked in Find Tracks. Runs once, on create only — never in edit mode, where
   * the form is already showing a saved ride and a stale router state would quietly overwrite
   * it. Every value comes from the route row the rider actually chose; a field the route does
   * not carry (its own name, place, distance, climb, type are all nullable server-side) is left
   * for the organizer to fill rather than defaulted.
   */
  useEffect(() => {
    if (isEditing) return;
    const picked = pickedTrack;
    if (!picked?.fromRouteId) return;
    if (appliedHandoffKeysRef.current.has(`pick:${routerLocation.key}`)) return;
    appliedHandoffKeysRef.current.add(`pick:${routerLocation.key}`);
    const generation = trackGenerationRef.current.next();
    setFromRouteId(picked.fromRouteId);
    applyTrackFacts({
      name: picked.fromRouteName,
      country: picked.fromRouteCountry,
      region: picked.fromRouteRegion,
      activityType: picked.fromRouteSurface,
      terrainGrade: picked.fromRouteTerrainGrade,
      routeDifficulty: picked.fromRouteDifficulty,
      season: picked.fromRouteSeason,
      shade: picked.fromRouteShade,
      durationMin: picked.fromRouteDurationMin,
    });
    if (picked.fromRoutePlace?.trim()) {
      setLocation((current: string) => current || picked.fromRoutePlace!);
    }
    if (picked.fromRouteDistanceKm != null) {
      setDistanceKmInput((current: string) => current || String(picked.fromRouteDistanceKm));
    }
    if (picked.fromRouteClimbM != null) {
      setClimbMInput((current: string) => current || String(picked.fromRouteClimbM));
    }
    // Full geometry for the preview map. Best-effort: the attach below works from the id
    // alone, so a failed preview fetch costs a thumbnail, not the route.
    void apiRequest<{
      trackPoints?: [number, number][];
      /** Parallel to trackPoints, absent when the stored route carried no elevation. Kept so a
       *  track picked here draws the same profile under the map as an uploaded one. */
      elevations?: (number | null)[] | null;
      distanceKm: number | null;
      elevationM: number | null;
    }>(`/routes/${picked.fromRouteId}`)
      .then((route) => {
        // The organizer already moved on (uploaded their own file, picked a different ride to
        // copy, or cleared the track) while this preview fetch was in flight — applying it now
        // would silently overwrite their newer choice with this stale one.
        if (!trackGenerationRef.current.isCurrent(generation)) return;
        if (route.trackPoints?.length && route.distanceKm != null) {
          setCopiedRoute({
            points: route.trackPoints,
            distanceKm: route.distanceKm,
            elevationM: route.elevationM,
            elevations: route.elevations ?? null,
          });
        }
      })
      .catch(() => undefined);
    // Once only — re-running on every render would fight the organizer's own edits.
  }, [isEditing, pickedTrack]);

  /**
   * Apply a track drawn in the Route Builder. It arrives as geometry, exactly like an uploaded
   * GPX, and goes the same way: posted inline with the ride (POST /events/:id/route), never
   * added to the organizer's library. Router state survives a refresh, so this re-applies then.
   */
  useEffect(() => {
    if (isEditing) return;
    const handoff = builderHandoff;
    if (!handoff?.builderRoute || handoff.builderRoute.points.length < 2) return;
    if (appliedHandoffKeysRef.current.has(`build:${routerLocation.key}`)) return;
    appliedHandoffKeysRef.current.add(`build:${routerLocation.key}`);
    applyBuilderRoute(handoff);
  }, [isEditing, builderHandoff]);

  function applyBuilderRoute(handoff: Partial<BuilderRouteHandoff>) {
    if (!handoff.builderRoute || handoff.builderRoute.points.length < 2) return;
    builderRouteRef.current = handoff.builderRoute;
    handleUploadRoute({
      route: handoff.builderRoute,
      restStops: [],
      fileName: handoff.builderName?.trim() || "Route Builder track",
    });
    const trackName = handoff.builderName?.trim();
    if (trackName) {
      setName((current: string) => current || trackName);
    }
    if (handoff.builderProfile) setActivityType(handoff.builderProfile);
  }

  /**
   * "Create a New Route": the Route Builder opens OVER this form (?build=1), so every field
   * already typed stays exactly where it is — the form never unmounts. Back (the browser's or
   * the builder's own) closes it with nothing attached; "Use this route" attaches the line the
   * same way an uploaded GPX is attached. A refresh keeps the builder and its draft open.
   */
  const builderOpen = searchParams.get("build") === "1";

  function openRouteBuilder() {
    const next = new URLSearchParams(searchParams);
    next.set("build", "1");
    builderOpenedHereRef.current = true;
    navigate(`${routerLocation.pathname}?${next.toString()}`);
  }

  function closeRouteBuilder() {
    if (builderOpenedHereRef.current) {
      builderOpenedHereRef.current = false;
      navigate(-1);
      return;
    }
    // Opened by a refresh or a link: there is no entry of ours to go back to.
    const next = new URLSearchParams(searchParams);
    next.delete("build");
    const query = next.toString();
    navigate(`${routerLocation.pathname}${query ? `?${query}` : ""}`, { replace: true });
  }

  function saveNewTeam() {
    if (!newTeamName.trim() || !profile) return;
    const team = createTeam(newTeamName, profile.id);
    setTeamId(team.id);
    setNewTeamName("");
  }

  /**
   * Stores geometry as a NEW route row — POST /events/:id/route with { points }.
   *
   * Extracted unchanged from saveExtras so the uploaded-file path and the copy-from-a-ride
   * fallback send byte-identical bodies. This is the only branch that still forks a row, and
   * for an uploaded file that is correct: there is no existing track to attach.
   */
  async function postRoutePoints(
    id: string,
    route: EventRoute,
    typedDistance: number | null,
    typedClimb: number | null,
  ) {
    const geometry = capRoutePayload(
      route.points,
      route.elevations,
      route.distanceKm,
      route.elevationM,
    );
    await apiRequest(`/events/${id}/route`, {
      method: "POST",
      body: {
        points: geometry.points,
        distanceKm: typedDistance ?? route.distanceKm,
        elevationM: typedClimb ?? route.elevationM,
        // Omitted entirely for a route with no elevation, so the body stays exactly what it
        // was before the profile existed.
        ...(geometry.elevations ? { elevations: geometry.elevations } : {}),
      },
    });
  }

  /**
   * After the ride (and so its new track) is saved: upload the video picked for that new track.
   * Never fails the save — the ride is already stored — it just says so and the rider can add the
   * video from Manage Ride.
   */
  async function uploadPendingVideo(id: string) {
    if (!pendingVideo || !newTrackInForm) return;
    try {
      const info = await fetchEventRouteVideo(id);
      if (!info || info.ownerId !== profile?.id) return;
      await uploadRouteVideo(info.routeId, pendingVideo);
    } catch (err) {
      window.alert(
        `Ride saved, but the track video was not uploaded${
          err instanceof Error && err.message ? `: ${err.message}` : ""
        }. You can add it from Manage Ride.`,
      );
    }
  }

  async function saveExtras(id: string) {
    if (level) setEventLevel(id, level);
    setEventActivityType(id, activityType);

    // The organizer's hand-typed distance/climb win over whatever the route file carried —
    // a GPX often has no elevation at all (elevationM null), and the Climb field is exactly
    // the fallback for that. Computed here so the same numbers go BOTH to the server route
    // (below, so every viewer and a post-logout reload still see them) and to the local
    // extras store (further down, for instant same-device display).
    const parsedDistanceNum = distanceKm.trim() ? Number(distanceKm) : null;
    const parsedClimbNum = climbM.trim() ? Number(climbM) : null;
    const typedDistance =
      parsedDistanceNum != null && !Number.isNaN(parsedDistanceNum) ? parsedDistanceNum : null;
    const typedClimb =
      parsedClimbNum != null && !Number.isNaN(parsedClimbNum) ? parsedClimbNum : null;

    if (existingRouteAttached) {
      // Edit mode, the saved track was left untouched — it is already on the server. Keep the
      // local copy fresh for the detail page's instant preview, but never re-POST it: that
      // would fork or needlessly rewrite the route on every save.
      if (copiedRoute) setEventRoute(id, copiedRoute);
    } else if (removeExistingRoute && !copiedRoute && fromRouteId == null) {
      // Edit mode: the organizer removed the saved track and picked no replacement — detach it.
      // A replacement instead falls into the branches below, whose POST is a full replace.
      await apiRequest(`/events/${id}/route`, { method: "DELETE" });
      clearEventRoute(id);
    } else if (fromRouteId != null) {
      // A route picked from the public library: attach the EXISTING row by id. The server's
      // attachLibraryRouteToEvent links it, so the ride runs on the real route rather than on a
      // second copy of the same line — and a later fix to the original reaches every ride using
      // it. Sending its geometry back as new points would fork it instead.
      if (copiedRoute) setEventRoute(id, copiedRoute);
      await apiRequest(`/events/${id}/route`, {
        method: "POST",
        body: { routeId: fromRouteId },
      });
    } else if (copiedFrom && copiedRoute) {
      // A track copied from another RIDE. Send the source ride's id and let the server attach
      // that ride's own route row (copyTrackFromEvent).
      //
      // This used to fall into the `points` branch below: we re-POSTed the geometry we had just
      // fetched from the source ride, which made the server store a SECOND routes row. The two
      // rides then shared nothing — a fix to the original never reached the copy, and the
      // original track had no way to know it had been used, so it could never be counted.
      // Sending the id instead makes it one shared row, which is what
      // ELNINO_AGENT_SOURCE_OF_TRUTH_SHORT.md always said a copy was.
      //
      // Instant, same-device feedback (and an offline fallback) — see eventRouteStore.ts.
      setEventRoute(id, copiedRoute);
      try {
        await apiRequest(`/events/${id}/route`, {
          method: "POST",
          body: { sourceEventId: copiedFrom.id },
        });
      } catch {
        // A server that predates the { sourceEventId } body rejects it. Fall back to the old
        // way — the ride still saves with its track, it just forks the geometry exactly as it
        // did before. This is only about deploy order: it lets the client ship ahead of the
        // server without anyone losing a ride, and it stops being reached once both are up.
        await postRoutePoints(id, copiedRoute, typedDistance, typedClimb);
      }
    } else if (copiedRoute) {
      // An uploaded or drawn line — there is no existing row to attach, so this genuinely does
      // store new geometry. Instant, same-device feedback first (eventRouteStore.ts), then the
      // server so every viewer sees the same route. Awaited so navigation never races ahead of
      // route persistence.
      setEventRoute(id, copiedRoute);
      await postRoutePoints(id, copiedRoute, typedDistance, typedClimb);
    }
    setEventDistanceClimb(id, typedDistance, typedClimb);
    setEventCoverImage(id, coverImageDataUrl);

    if (teamId === NEW_TEAM_OPTION && newTeamName.trim() && profile) {
      const team = createTeam(newTeamName, profile.id);
      setEventTeam(id, team.id, team.name);
      addEventToTeam(team.id, id);
    } else if (teamId && teams[teamId]) {
      setEventTeam(id, teamId, teams[teamId].name);
      addEventToTeam(teamId, id);
    } else if (organizerForRequest(organizerValue, creatorName)) {
      setOrganizerGroup(id, organizerValue);
    }
  }

  // Enter in any single-line field (name, location, team name, …) would otherwise submit the
  // form natively and jump the page — asked to require an explicit button click instead.
  // Textarea is exempt: Enter there is just a newline, never a submit trigger to begin with.
  function blockEnterSubmit(keyEvent: KeyboardEvent<HTMLFormElement>) {
    if (keyEvent.key === "Enter" && (keyEvent.target as HTMLElement).tagName !== "TEXTAREA") {
      keyEvent.preventDefault();
    }
  }

  async function submit(formEvent: FormEvent) {
    formEvent.preventDefault();

    // Weekly create limit (create mode only) — UX gate mirroring the server, which is the real
    // authority and returns a 409 (PLAN_LIMIT) if this is somehow bypassed. Return early so the
    // create request is never even attempted once the rider is at their cap.
    if (ridesLimitReached) {
      setError(weeklyLimitMessage);
      return;
    }

    // Mandatory on create: name, map/route, and date — asked for directly. Edit mode only
    // ever requires a name, same as before: route is never prefilled back in edit (see the
    // Track section's doc comment above), so demanding one there would trap every edit behind
    // re-picking a track it already has.
    // Rules live in src/validation/forms.ts — same rules as before, readable in one place.
    const { ok, errors } = validateCreateEventForm({
      name,
      startsAt,
      // A Find Tracks track is attached by id, so it counts even while (or if) its preview
      // geometry has not loaded.
      hasRoute: copiedRoute != null || fromRouteId != null,
      isEditing,
      description,
      originalStartsAt: isEditing ? originalStartsAt : undefined,
      mustBeFuture: reopening,
      medalEnabled,
      medalText,
    });
    setInvalidMedalText(errors.medalText != null);
    setInvalidStartsAt(errors.startsAt != null);
    setInvalidRoute(errors.route != null);
    setInvalidDescription(errors.description != null);
    if (!ok) {
      // A too-long description is the one failure here the generic sentence cannot explain —
      // the field is filled in, it is filled in too far, and the counter is the only other
      // clue. Say the actual rule instead.
      setError(
        errors.description ??
          errors.medalText ??
          (startsAt && errors.startsAt) ??
          "Fill in the highlighted fields before saving.",
      );
      return;
    }

    // The Climb field's value, parsed — the ONE effective elevation gain the organizer is
    // publishing for this ride (auto-filled from a GPX import, then freely editable). Sent on
    // the create/edit request itself so the server persists it as the authoritative value
    // (events.elevation_gain_m); `null` when the field is empty — never a fabricated number.
    const parsedClimb = climbM.trim() ? Number(climbM) : Number.NaN;
    const elevationGainM = Number.isFinite(parsedClimb) && parsedClimb >= 0 ? parsedClimb : null;

    // Expected riders — a positive whole number, or null when the field is blank / not a
    // sensible number. `null` on a PATCH clears it, so emptying the field on an edit removes
    // the "/ N" from the event page.
    const parsedExpected = expectedParticipants.trim()
      ? Math.floor(Number(expectedParticipants))
      : Number.NaN;
    const expectedParticipantsValue =
      Number.isFinite(parsedExpected) && parsedExpected > 0 ? parsedExpected : null;

    // Ride plan, all sent on the create/edit request itself so the server persists them
    // (events.duration_min / rest_stops / is_accessible). `null` = not stated. `durationMin` is
    // already whole minutes clamped to the server's bound (lib/ride-duration.ts), so there is
    // nothing to parse or validate here — the picker cannot produce anything else.

    setBusy(true);
    setError(null);
    try {
      if (isEditing && eventId) {
        const updated = await apiRequest<ExistingEvent>(`/events/${eventId}`, {
          method: "PATCH",
          // The frozen PATCH /events/:eventId contract only documents name/location/
          // description — visibility/startsAt are sent too since this form collects them and
          // the server should reasonably accept them; flag in server-tasks.md if it doesn't.
          body: {
            name,
            location: location || undefined,
            area: area || undefined,
            // Coarse region key (sql/030-country.sql) — the "Area" dropdown. Sent so an edit
            // that changes it reaches every viewer and the "Browse tracks" filter. Forced to
            // null outside Israel: IL_REGIONS is Israel-only, so a region left over from
            // before the country was changed would be a key no filter can ever match.
            region: country === "IL" ? region || null : null,
            // The ride's country. updateEventSchema has always accepted this and the service
            // has always written it — the client simply never sent it, which is why a ride
            // stamped with the wrong country could not be corrected without SQL.
            country,
            // null, never undefined, when the organizer has emptied the field — see the helper.
            description: descriptionForRequest(description),
            visibility,
            startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
            requiresApproval,
            showParticipants: ridersListVisible,
            // Same as create: real event columns, updateEventSchema accepts them. Sent so an
            // edited difficulty / activity type reaches every viewer, not just this device.
            activityType,
            ...(level ? { level } : {}),
            // The organizer's effective elevation gain — authoritative, server-persisted,
            // survives logout/login and shows the same on every device. `null` clears it
            // (falls back to the attached route's climb).
            elevationGainM,
            // The organizer's meeting-point override (sql/050). `null` clears it (falls back to
            // the attached route's own start point); never touches the route/GPX itself.
            meetingPoint,
            // sql/064 and sql/065: always sent, so clearing them on an edit really does.
            meetingInstructions: meetingInstructions.trim() || null,
            ...automation,
            // Ride plan — server columns (sql/022). `null` clears duration / rest stops.
            durationMin,
            restStops,
            isAccessible,
            // Support / sag vehicle (sql/024). Always sent, so unticking it on an edit turns
            // the badge back off rather than leaving the old claim standing.
            hasSupportVehicle,
            ...(profile?.canManagePromote ? { promoteOnly, promoteRegistrationMessage: promoteMessage } : {}),
            // The Organizer display name (events.organizer_group). null = the creator's own name.
            // Never touches ownership.
            organizerGroup: organizerForRequest(organizerValue, creatorName),
            // Auto check-in (sql/040). Always sent, so switching it off on an edit really does.
            autoCheckIn,
            // Chat on/off (sql/056). Always sent, so switching it off - or back on - on an edit
            // really does; the messages are never touched either way.
            chatEnabled,
            // Completion medal (sql/061) — only when it is on, or was on when the form opened
            // (so switching it off really does). A ride that never had one sends nothing new.
            ...(medalEnabled || medalLoadedOn
              ? {
                  medalEnabled,
                  ...(medalEnabled
                    ? { medalText: medalText.trim(), medalColorId, medalStyleId }
                    : {}),
                }
              : {}),
            // Expected riders (sql/028). Always sent, so clearing the field on an edit clears
            // the stored number too.
            expectedParticipants: expectedParticipantsValue,
            // Terrain grade (sql/038). Always sent, and null when the picker is cleared OR the
            // ride is no longer off-road — switching an MTB ride to road must not leave an S3
            // claim standing on a ride that no longer has a scale to read it against.
            terrainGrade: terrainApplies(activityType) ? terrainGrade : null,
            // Route difficulty / season / shade (sql/041) — same rule as the grade: always sent,
            // null once the ride is no longer mtb / gravel so no stale claim stays on a road ride.
            routeDifficulty: trailMetadataApplies(activityType) ? routeDifficulty : null,
            season: trailMetadataApplies(activityType) ? season : null,
            shade: trailMetadataApplies(activityType) ? shade : null,
            // The organizer's built-in ride-image pick (sql/051). Always sent, so choosing
            // another image or clearing back to "No image" on an edit really does.
            rideImageKey,
          },
        });
        await saveExtras(eventId);
        await uploadPendingVideo(eventId);
        // Same id, mutated in place — never a new event. Merge the server's updated fields
        // into the list caches so the card shows the new values without waiting for a refetch;
        // EventDetailPage re-fetches GET /events/:id on arrival for the rest.
        useEventsStore.getState().upsertRide(updated as unknown as EventSummary);
        navigate(`/events/${eventId}?view=details`);
        return;
      }

      // The one and only request that creates an event. The server returns it already
      // published, so there is deliberately no follow-up PATCH to /status here: creating is a
      // single step, and the share code is usable the moment this resolves. If a freshly
      // created event ever fails to resolve by its code, that is a server-side inconsistency
      // to report, not something for this page to paper over with a retry or a local
      // "published" guess.
      const created = await apiRequest<EventSummary>("/events", {
        method: "POST",
        body: {
          name,
          // Kind/bib/display-mode are hidden on this form on purpose — see the doc comment
          // above. Still sent, since 07-api-contract.md Part 1 is frozen and requires them;
          // just always the RIDE-only defaults for now.
          type: "RIDE",
          requiresBib: false,
          displayMode: "standard",
          visibility,
          startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
          location: location || undefined,
          area: area || undefined,
          // The ride's coarse region key + country (sql/030-country.sql) — stamps
          // events.region / events.country, which BOTH the "Browse tracks" picker and the Find
          // Rides list filter on. Country now comes from the form's own dropdown rather than
          // being read off the profile here: a ride abroad is stamped where the ride is, not
          // where the organiser lives. Region only applies in Israel (IL_REGIONS).
          ...(country === "IL" && region ? { region } : {}),
          country,
          // Same shape as the edit request above, so one schema describes both.
          description: descriptionForRequest(description),
          requiresApproval,
          showParticipants: ridersListVisible,
          // Difficulty + activity type are REAL event columns (sql/010-event-profile.sql) and
          // createEventSchema accepts them — the client just never sent them, so every rider
          // fell back to a device-local copy in eventExtrasStore that only the creator's
          // browser had (and that logout now wipes). Sent here so the card and detail show
          // them for every viewer, on every device, after any relogin. `level` is omitted when
          // the organizer cleared the picker.
          activityType,
          ...(level ? { level } : {}),
          // The initial effective elevation gain — from the imported GPX, or typed by hand, or
          // null when neither. Server persists it as events.elevation_gain_m; every viewer and
          // a post-logout reload then see this exact number.
          elevationGainM,
          // The organizer's meeting-point override (sql/050), if they set one before saving.
          // null on every ride that never touched the picker — the default, route.points[0].
          meetingPoint,
          ...(meetingInstructions.trim()
            ? { meetingInstructions: meetingInstructions.trim() }
            : {}),
          ...automationForCreate(automation),
          // Ride plan — server columns (sql/022). Persisted, so every viewer's card fills its
          // "Est. Time" slot and shows the accessibility marker without a device-local copy.
          durationMin,
          restStops,
          isAccessible,
          // Support / sag vehicle (sql/024), on the create request itself for the same reason.
          hasSupportVehicle,
          ...(profile?.canManagePromote ? { promoteOnly, promoteRegistrationMessage: promoteMessage } : {}),
          // The Organizer display name; null = the creator's own name. Display only.
          organizerGroup: organizerForRequest(organizerValue, creatorName),
          // Auto check-in (sql/040) — sent on create too, so an organizer who switched it off
          // is never silently given the server default (on).
          autoCheckIn,
          // Chat on/off (sql/056) - sent explicitly so an organizer who switched it off is never
          // given the default.
          chatEnabled,
          // Completion medal (sql/061) — only when switched on; off is the server default.
          ...(medalEnabled
            ? { medalEnabled: true, medalText: medalText.trim(), medalColorId, medalStyleId }
            : {}),
          // Expected riders (sql/028) — null when the organizer left the field blank.
          expectedParticipants: expectedParticipantsValue,
          // Terrain grade (sql/038) — off-road rides only, null otherwise.
          terrainGrade: terrainApplies(activityType) ? terrainGrade : null,
          // Route difficulty / season / shade (sql/041) — off-road rides only, null otherwise.
          routeDifficulty: trailMetadataApplies(activityType) ? routeDifficulty : null,
          season: trailMetadataApplies(activityType) ? season : null,
          shade: trailMetadataApplies(activityType) ? shade : null,
          // The organizer's built-in ride-image pick (sql/051), if they chose one before
          // saving. null on every ride that never touched the gallery.
          rideImageKey,
          // "I'm riding too" — part of THIS request on purpose, never a follow-up call. See
          // the imRiding state's doc comment above. Always sent, so an unticked box is an
          // explicit false and the organizer stays off the start list.
          joinAsRider: imRiding,
        },
      });
      // The server's response is the authoritative state for this event — file it into both
      // My Rides and the IndexedDB cache before anything else, so the home screen and an
      // offline reopen both see the real event (status included) without waiting for a
      // refetch.
      useEventsStore.getState().upsertRide(created);
      // The POST /events reply is a full EventDetail (owner, isOwner, myParticipant, capacity).
      // Cache it as the detail too — not just the list summary — so opening the new event
      // paints it immediately as the owner's own event, before any refetch.
      void putCachedEventDetail(
        created.id,
        viewerKey(profile?.id),
        created as unknown as EventDetail,
      );
      await saveExtras(created.id);
      // A track from the Route Builder ("Ride it now" or "Create a New Route") is now this ride's route — the builder's
      // draft has done its job. Only when the ride really used it (not replaced by a file or a
      // library pick on this form).
      if (builderRouteRef.current && copiedRoute === builderRouteRef.current) {
        discardRouteBuilderDraft();
      }
      await uploadPendingVideo(created.id);
      setLastDefaults({
        location,
        area,
        activityType,
        level,
        teamId: teamId === NEW_TEAM_OPTION ? "" : teamId,
        organizerGroup: "",
        visibility,
        requiresApproval,
        ridersListVisible,
        durationMin,
        restStops,
        isAccessible,
        hasSupportVehicle,
        expectedParticipants: expectedParticipantsValue,
        // Where they just created a ride — the next create opens on it even before My Rides
        // has been refetched. See lib/default-ride-country.ts.
        country,
      });
      // Small delayed success state before redirecting home: requested as a short green
      // confirmation moment, not an instant route jump right after tapping Save.
      setCreateSuccess(true);
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 1500);
      });
      // Land back on the home screen instead of the new event's own page — asked for
      // directly. The event id/name ride along in router state so the home screen can point
      // straight at it (a banner linking to it) instead of making the organizer hunt for it
      // in the list.
      navigate("/", {
        state: { createdEventId: created.id, createdEventName: name },
      });
    } catch (err) {
      // A 409 naming the weekly plan limit (PLAN_LIMIT / a "week" token) → show the same
      // friendly message the pre-submit gate uses, not the raw server string.
      const weekLimit409 =
        err instanceof ApiError &&
        err.status === 409 &&
        /PLAN_LIMIT|week/i.test(`${err.code ?? ""} ${err.message}`);
      setError(
        weekLimit409
          ? weeklyLimitMessage
          : err instanceof ApiError
            ? err.message
            : "Could not save. Try again.",
      );
      setCreateSuccess(false);
    } finally {
      setBusy(false);
    }
  }

  // Danger Zone — "ride that i create and didnt start i can delete... are you sure and delete
  // it will remove from db so other riser at next pull will delete," asked for directly. Real
  // DELETE /events/:eventId (same endpoint EventDetailPage.tsx's "Cancel event" already uses)
  // — the server marks it cancelled, which is is_active = false per
  // 02-database-schema.md, so it stops surfacing in anyone's list on their next fetch, same
  // practical effect as being gone. Inline confirm (`confirmDelete`), not window.confirm — same
  // "not just simple alert" rule this page and EventDetailPage's go-live/finish already follow.
  async function deleteEvent() {
    if (!eventId) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await apiRequest(`/events/${eventId}`, { method: "DELETE" });
      navigate("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete this event.");
      setConfirmDelete(false);
    } finally {
      setDeleteBusy(false);
    }
  }

  // Redirect above already sends live/finished events away before this component keeps
  // rendering, so in practice this just excludes cancelled (nothing left to delete twice).
  const canDelete =
    isEditing &&
    eventStatus != null &&
    eventStatus !== "live" &&
    eventStatus !== "finished" &&
    eventStatus !== "cancelled";

  return (
    <section className={styles.page}>
      {builderOpen && (
        <RouteBuilderPage
          forRide={{
            onUse: (handoff) => {
              applyBuilderRoute(handoff);
              closeRouteBuilder();
            },
            onCancel: closeRouteBuilder,
          }}
        />
      )}
      <div className={styles.deck}>
        <header className={styles.header}>
          <div className={styles.headerIcon}>
            {(() => {
              const TerrainIcon = SURFACE_TYPE_ICON[activityType];
              return <TerrainIcon aria-hidden="true" />;
            })()}
          </div>
          <div>
            <h1 className={styles.title}>{isEditing ? "Manage Ride" : "Create new event"}</h1>
            <p className={styles.subtitle}>
              {isEditing
                ? "Change anything, then save."
                : "Set the ride plan — riders join with your code."}
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => navigate(-1)}
            aria-label="Cancel"
            title="Cancel"
          >
            <X aria-hidden="true" />
          </button>
        </header>

        {!isEditing && hasRidesUsage && (
          <p
            className={styles.hint}
            role="status"
            style={{ margin: "0 0 var(--space-2)" }}
            data-at-limit={ridesLimitReached}
          >
            {ridesUsed} / {ridesMax} rides used this week
          </p>
        )}

        {ridesLimitReached && (
          <div className={styles.errorBanner} role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{weeklyLimitMessage}</p>
          </div>
        )}

        <div className={styles.readiness}>
          <div className={styles.readinessTrack}>
            <div
              className={styles.readinessFill}
              data-armed={armed}
              style={{ width: `${readinessPct}%` }}
            />
          </div>
        </div>

        {error && (
          <div className={styles.errorBanner} role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        {createSuccess && (
          <div className={styles.successBanner} role="status" aria-live="polite">
            <Check aria-hidden="true" />
            <p>Event created successfully.</p>
          </div>
        )}

        {loadingEvent && (
          <p className={styles.hint}>
            <span className="spinner" aria-hidden="true" style={{ marginRight: 6 }} />
            Loading event…
          </p>
        )}

        <form onSubmit={submit} onKeyDown={blockEnterSubmit}>
          {/* Terrain is the TRACK's when the ride is built from a known one — not asked again
              (lib/track-prefill.ts). It is named on the track row below instead. */}
          {!trackLocks.hideTerrain && (
            <fieldset
              className={styles.panel}
              style={{ border: "none", marginBottom: "var(--space-4)" }}
            >
              <legend className={styles.fieldLabel} style={{ marginBottom: 4 }}>
                <Compass aria-hidden="true" />
                Terrain
              </legend>
              {narrowPickers ? (
                <select
                  className={styles.input}
                  aria-label="Terrain"
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as SurfaceType)}
                >
                  {ACTIVITY_TYPES.map((activity) => (
                    <option key={activity.value} value={activity.value}>
                      {activity.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className={`${styles.chipGroup} ${styles.chipGroupRow}`}>
                  {ACTIVITY_TYPES.map((activity) => (
                    <label key={activity.value} className={styles.chip}>
                      <input
                        type="radio"
                        name="activityType"
                        className={styles.chipInput}
                        checked={activityType === activity.value}
                        onChange={() => setActivityType(activity.value)}
                      />
                      {activity.label}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          <div className={styles.field} style={{ marginBottom: "var(--space-4)" }}>
            <label className={styles.fieldLabel} htmlFor="name">
              <Target aria-hidden="true" />
              Event name
            </label>
            <div className={styles.clearableWrap}>
              <input
                ref={nameInputRef}
                id="name"
                className={`${styles.input} ${styles.clearableInput} ${showInvalidName ? styles.inputInvalid : ""}`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                placeholder="e.g. Saturday ride"
                required
              />
              {name && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  aria-label="Clear event name"
                  title="Clear"
                  onClick={() => {
                    setName("");
                    nameInputRef.current?.focus();
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <fieldset className={styles.routeFieldset} data-invalid={showInvalidRoute}>
            {trackAttached ? (
              <div className={styles.trackPicked}>
                <div>
                  {/* The TRACK's own name — never "Copied from …": where a track came from is
                      bookkeeping, not something the organizer or a rider needs to read. */}
                  <div className={styles.trackPickedName}>
                    {trackSource?.name
                      ? trackSource.name
                      : uploadedFileName
                        ? `Uploaded ${uploadedFileName}`
                        : "Current track"}
                  </div>
                  {trackSource && (trackLocks.hideTerrain || trackLocks.hideCountry) && (
                    <div className={styles.trackPickedMeta}>
                      {[
                        trackLocks.hideTerrain && trackSource.activityType
                          ? SURFACE_TYPE_LABEL[trackSource.activityType]
                          : null,
                        trackLocks.hideCountry && trackSource.country
                          ? `${flagEmoji(trackSource.country)} ${countryName(trackSource.country)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                  <div className={styles.trackPickedMeta}>
                    {copyLoading
                      ? "Loading route…"
                      : copiedRoute &&
                        `${copiedRoute.distanceKm} km${copiedRoute.elevationM != null ? ` · ${copiedRoute.elevationM} m climb` : ""}${uploadedRestStops.length > 0 ? ` · ${uploadedRestStops.length} rest stop${uploadedRestStops.length === 1 ? "" : "s"}` : ""}`}
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.trackRemove}
                  onClick={clearCopiedTrack}
                  aria-label="Remove track"
                >
                  Remove
                </button>
              </div>
            ) : null}
            {/* Track flyover video — owner manages it; a new track's video uploads on save. */}
            {existingRouteAttached && trackVideo && profile && trackVideo.ownerId === profile.id ? (
              <TrackVideoField
                mode="live"
                routeId={trackVideo.routeId}
                video={trackVideo.video}
                onChange={(video) => setTrackVideo({ ...trackVideo, video })}
              />
            ) : existingRouteAttached && trackVideo?.video ? (
              <TrackVideoField mode="readonly" video={trackVideo.video} />
            ) : newTrackInForm ? (
              <TrackVideoField mode="pending" file={pendingVideo} onPick={setPendingVideo} />
            ) : null}
            {copiedRoute && (
              <div className={styles.mapFrame}>
                <Suspense fallback={<div className={styles.mapLoading}>Scanning route…</div>}>
                  <RouteMap
                    points={copiedRoute.points}
                    heightPx={160}
                    restStops={uploadedRestStops}
                    // The meeting-point picker reuses THIS map rather than opening a second one —
                    // the draft pin is only wired up while the picker is actually open.
                    draftPoint={meetingPointEditing ? meetingPointDraft : null}
                    onDraftMoved={(lat, lng) => setMeetingPointDraft([lat, lng])}
                    onMapTap={
                      meetingPointEditing ? (lat, lng) => setMeetingPointDraft([lat, lng]) : undefined
                    }
                  />
                </Suspense>
                <ElevationProfile points={copiedRoute.points} elevations={copiedRoute.elevations} />
              </div>
            )}
            {/* Meeting point (sql/050): defaults to the route's own start point, which is what
                almost every ride keeps — "so normally the rider does NOTHING," confirmed
                directly. The override never touches the route/GPX, only where the pin (and
                Waze/Google Maps) point to. The description reuses the form's own `location`
                field — the same text the event page already shows under "Meeting Point" — so
                setting a custom pin is also the moment to say what's actually there ("parking
                lot behind the gas station"), not just leave whatever text happened to be
                sitting in that field from an old copied ride. */}
            {copiedRoute && (
              <div className={styles.meetingPointRow}>
                {meetingPointEditing ? (
                  <>
                    <label className={styles.fieldLabel} htmlFor="meetingPointLocation">
                      Meeting point description
                    </label>
                    <input
                      id="meetingPointLocation"
                      className={styles.input}
                      dir="auto"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Parking lot behind the gas station"
                      maxLength={255}
                    />
                    <p className={styles.hint}>Tap the map, or drag the pin, to place it.</p>
                    <div className={styles.meetingPointActions}>
                      <button
                        type="button"
                        className={styles.meetingPointBtn}
                        onClick={() => setMeetingPointEditing(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={styles.meetingPointBtn}
                        disabled={!meetingPointDraft}
                        onClick={() => {
                          if (!meetingPointDraft) return;
                          setMeetingPoint({ lat: meetingPointDraft[0], lon: meetingPointDraft[1] });
                          setMeetingPointEditing(false);
                        }}
                      >
                        Save meeting point
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className={styles.hint}>
                      Meeting point:{" "}
                      {meetingPoint ? location.trim() || "Custom (no description yet)" : "same as route start"}
                    </p>
                    <div className={styles.meetingPointActions}>
                      {meetingPoint && (
                        <button
                          type="button"
                          className={styles.meetingPointBtn}
                          onClick={() => setMeetingPoint(null)}
                        >
                          Use route default
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.meetingPointBtn}
                        onClick={() => {
                          const start = meetingPoint
                            ? ([meetingPoint.lat, meetingPoint.lon] as [number, number])
                            : copiedRoute.points[0];
                          setMeetingPointDraft(start);
                          setMeetingPointEditing(true);
                        }}
                      >
                        Change meeting point
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {copiedRoute?.points[0] && (
              <MeetingPointSuggestion
                point={copiedRoute.points[0]}
                value={location}
                onUse={setLocation}
              />
            )}
            <label className={styles.fieldLabel} htmlFor="meetingInstructions">
              Meeting instructions (optional)
            </label>
            <textarea
              id="meetingInstructions"
              className={styles.input}
              dir="auto"
              rows={2}
              maxLength={500}
              value={meetingInstructions}
              onChange={(e) => setMeetingInstructions(e.target.value)}
              placeholder="e.g. Park behind the petrol station"
            />
            {/* Two ways to get a track, side by side and deliberately NOT equal in weight.
                They used to be one button ("Select map or upload track file") that opened a
                sheet where the choice was actually made — which put the path almost nobody can
                use (having a Garmin GPX file to hand) in front of the path almost everybody
                needs. Now the browser is the big one, and uploading is a small, honest button
                next to it for the riders who do have a file. */}
            {/* In edit mode a track already on the event shows above with its own Remove
                button — the organizer removes it first, then these reappear to attach a new
                one. Same "one active route, replace or remove" rule create mode already had. */}
            {!trackAttached && (
              <div className={styles.trackChoices}>
                <TrackUploadButton
                  onUploadRoute={handleUploadRoute}
                  className={styles.trackUploadBtn}
                >
                  <Upload aria-hidden="true" size={18} className={styles.trackBtnIcon} />
                  <span className={styles.trackUploadLabel}>Upload track</span>
                  <span className={styles.trackUploadHint}>GPX or CSV</span>
                </TrackUploadButton>

                <button
                  type="button"
                  className={styles.trackBrowseBtn}
                  onClick={() => setGalleryOpen(true)}
                >
                  {/* A drawn route rather than an icon: this button's whole job is to say
                      "there are maps behind here", and a generic pin does not. */}
                  <svg
                    className={styles.trackBrowsePreview}
                    viewBox="0 0 120 52"
                    aria-hidden="true"
                  >
                    <polyline
                      className={styles.trackBrowsePreviewLine}
                      points="8,42 24,20 40,30 58,10 76,26 94,16 112,34"
                    />
                    <circle className={styles.trackBrowsePreviewStart} cx="8" cy="42" r="4" />
                    <circle className={styles.trackBrowsePreviewEnd} cx="112" cy="34" r="4" />
                  </svg>
                  <span className={styles.trackBrowseLabel}>See other rides</span>
                  <span className={styles.trackBrowseHint}>From rides people have ridden</span>
                </button>

                {/* Third way: draw it. Opens the Route Builder over this form (see
                    openRouteBuilder) — nothing typed here is lost. */}
                <button type="button" className={styles.trackCreateBtn} onClick={openRouteBuilder}>
                  <PenLine aria-hidden="true" size={18} className={styles.trackBtnIcon} />
                  <span className={styles.trackUploadLabel}>Create a New Route</span>
                  <span className={styles.trackUploadHint}>Draw it on the map · יצירת מסלול חדש</span>
                </button>
              </div>
            )}
          </fieldset>

          <div className={styles.grid}>
            <div className={styles.colMain}>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="team">
                  <Users aria-hidden="true" />
                  Squad / team (optional)
                </label>
                {/* A dropdown, not a row of chips — asked for directly: "no team"/"new team"
                    as chips wasn't clear, and a chip row doesn't scale once an organizer
                    belongs to several teams. Every choice (none / each team / start a new one)
                    lives in the one list. */}
                <div className={styles.teamRow}>
                  <select
                    id="team"
                    className={`${styles.input} ${styles.teamRowInput}`}
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                  >
                    <option value="">No team</option>
                    {myTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                    <option value={NEW_TEAM_OPTION}>+ Start a new team…</option>
                  </select>
                  {teamId === NEW_TEAM_OPTION && (
                    <>
                      <input
                        className={`${styles.input} ${styles.teamRowInput}`}
                        value={newTeamName}
                        onChange={(e) => setNewTeamName(e.target.value)}
                        placeholder="New team name"
                        required
                      />
                      <button
                        type="button"
                        className={styles.trackBtn}
                        onClick={saveNewTeam}
                        disabled={!newTeamName.trim()}
                      >
                        <Check aria-hidden="true" size={14} />
                        Save team
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Organizer - what riders see as "Organized by". Defaults to the creator's own
                  name; replace it to run the ride under a club or municipality. Display only:
                  the ride stays owned by (and editable only by) the account that created it. */}
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="organizer">
                  <Users aria-hidden="true" />
                  Organizer
                </label>
                <input
                  id="organizer"
                  className={styles.input}
                  value={organizerValue}
                  maxLength={200}
                  onChange={(e) => setOrganizerGroupInput(e.target.value)}
                  placeholder={creatorName}
                />
              </div>

              {/* "Am I also riding?" — asked for directly. Create-only: re-asking on every edit
                  save would risk adding a duplicate roster row each time. Checking it sends
                  joinAsRider on the create request, so the server puts the organizer on the
                  start list linked to their own account. */}
              {!isEditing && (
                <div className={styles.field}>
                  <label className={styles.switchRow}>
                    <input
                      type="checkbox"
                      className={styles.switchInput}
                      checked={imRiding}
                      onChange={(e) => setImRiding(e.target.checked)}
                    />
                    <span className={styles.switchTrack}>
                      <span className={styles.switchThumb} />
                    </span>
                    <span
                      className={`${styles.switchState} ${imRiding ? styles.switchStateOn : ""}`}
                    >
                      {imRiding ? "Yes" : "No"}
                    </span>
                    <span className={styles.switchLabel}>
                      <Bike aria-hidden="true" />
                      I'm riding too
                    </span>
                  </label>
                  {imRiding && (
                    <p className="muted" style={{ margin: "var(--space-2) 0 0" }}>
                      {riderDisplayName
                        ? `You'll appear on the start list as "${riderDisplayName}".`
                        : "You'll appear on the start list under your account name."}{" "}
                      <Link to="/account">Change it in your account.</Link>
                    </p>
                  )}
                </div>
              )}

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="startsAt">
                  <Clock aria-hidden="true" />
                  Date/time
                </label>
                <RideDateField
                  id="startsAt"
                  inputClassName={`${styles.input} ${showInvalidStartsAt ? styles.inputInvalid : ""}`}
                  value={startsAt}
                  onChange={(value, draftDate) => {
                    setStartsAt(value);
                    startsAtDraftDate.current = draftDate;
                    setStartsAtEdited(true);
                    setDateHint(null);
                    if (value) setInvalidStartsAt(false);
                  }}
                />
                {reopening && (
                  <p className={`${styles.hint} ${styles["hint--active"]}`}>
                    This ride closed automatically because its date passed before it started. Pick
                    a new date and save to reopen it.
                  </p>
                )}
                {!isEditing && (
                  <div className={styles.quickPickRow}>
                    {STARTS_AT_DAY_CHIPS.map(({ label, day }) => (
                      <button
                        key={label}
                        type="button"
                        className={styles.quickPickBtn}
                        data-active={
                          (startsAt !== "" && new Date(startsAt).getDay() === day) || undefined
                        }
                        onClick={() => pickStartsAtDay(day)}
                      >
                        {label}
                      </button>
                    ))}
                    {STARTS_AT_TIME_CHIPS.map((hour) => (
                      <button
                        key={hour}
                        type="button"
                        className={styles.quickPickBtn}
                        data-active={
                          (startsAt !== "" && Number(startsAt.slice(11, 13)) === hour) || undefined
                        }
                        onClick={() => pickStartsAtTime(hour)}
                      >
                        {String(hour).padStart(2, "0")}:00
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Country is the TRACK's when it has one (see Terrain above); an old track with no
                  country still asks. */}
              {!trackLocks.hideCountry && (
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="country">
                    <MapPin aria-hidden="true" />
                    Country
                  </label>
                  <select
                    id="country"
                    className={styles.input}
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setCountrySettled(true);
                      // Israeli regions cannot describe a ride anywhere else — drop the area
                      // rather than carry a stale key (and its Hebrew label) into another country.
                      if (e.target.value !== "IL") {
                        setRegion("");
                        setArea("");
                      }
                    }}
                  >
                    {orderedCountries(country).map((c) => (
                      <option key={c.code} value={c.code}>
                        {flagEmoji(c.code)} {c.name}
                      </option>
                    ))}
                  </select>
                  <p className={styles.hint}>Riders searching this country will find your ride.</p>
                </div>
              )}

              {/* Area is Israel-only — src/lib/regions.ts holds Israeli regions and nothing
                  else — so it is hidden rather than shown empty for a ride abroad. */}
              {country === "IL" && (
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="area">
                    <MapPin aria-hidden="true" />
                    Area
                  </label>
                  <select
                    id="area"
                    className={styles.input}
                    value={region}
                    onChange={(e) => {
                      setRegion(e.target.value);
                      setRegionEdited(true);
                      const label = IL_REGIONS.find((r) => r.key === e.target.value)?.he ?? "";
                      setArea(label);
                    }}
                  >
                    <option value="">Select an area</option>
                    {IL_REGIONS.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.he}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="description">
                  <FileText aria-hidden="true" />
                  Description
                </label>
                <div className={styles.clearableWrap}>
                  <textarea
                    ref={descriptionInputRef}
                    id="description"
                    rows={3}
                    className={`${styles.textarea} ${styles.clearableInput} ${invalidDescription ? styles.inputInvalid : ""}`}
                    placeholder={'e.g. "2 groups: strong 50km, weak 20km, next Saturday"'}
                    value={description}
                    maxLength={DESCRIPTION_MAX_CHARS}
                    /* Not the dominant-script detection the event page uses: this text is being
                     typed. Re-deciding the whole field's direction on a keystroke moves the
                     caret under the organizer's hands, so the browser's own per-paragraph
                     "auto" — which settles on the first strong character and then stays put —
                     is the right behaviour in an input. */
                    dir="auto"
                    onChange={(e) => handleDescriptionChange(e.target.value)}
                  />
                  {description && (
                    <button
                      type="button"
                      className={styles.clearBtn}
                      aria-label="Clear description"
                      title="Clear"
                      onClick={() => {
                        handleDescriptionChange("");
                        descriptionInputRef.current?.focus();
                      }}
                    >
                      <X aria-hidden="true" />
                    </button>
                  )}
                </div>
                {description.length >= DESCRIPTION_COUNTER_VISIBLE_FROM && (
                  <p
                    className={`${styles.counter} ${
                      description.length >= DESCRIPTION_COUNTER_WARN_FROM ? styles.counterWarn : ""
                    }`}
                    aria-live="polite"
                  >
                    {description.length} / {DESCRIPTION_MAX_CHARS}
                  </p>
                )}
                {dateHint && (
                  <p className={`${styles.hint} ${styles["hint--active"]}`}>{dateHint}</p>
                )}
              </div>
            </div>

            <div className={styles.colSide}>
              <div className={styles.field}>
                {/* "Rider level", not "Difficulty": an off-road ride now also carries a
                    terrain grade below, and two fields both called difficulty is exactly the
                    confusion that field exists to remove. This one is who the ride is pitched
                    at; Terrain is what the ground is. Matches the "Level" tile on every card
                    (lib/rider-level.ts levelHeadingFor). */}
                <span className={styles.fieldLabel} id="levelLabel">
                  <Gauge aria-hidden="true" />
                  Rider level
                </span>
                {/* Signal-bars picker, not a dropdown — asked for directly: short stair-step
                    bars like a phone's cellular reception icon, colored like a storm-intensity
                    map (green → purple) as the level climbs toward World Tour. Only one bar
                    lights up at a time — the picked level, not a cumulative fill — with its
                    name written out to the right, large; tapping the already-lit bar again
                    clears back to "not specified," same escape hatch the old dropdown's blank
                    option gave. */}
                {narrowPickers ? (
                  <select
                    className={styles.input}
                    aria-labelledby="levelLabel"
                    value={level ?? ""}
                    onChange={(e) =>
                      setLevel(e.target.value === "" ? null : (e.target.value as RiderLevel))
                    }
                  >
                    <option value="">Not specified</option>
                    {LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className={styles.levelRow}>
                    <div className={styles.levelBars} role="group" aria-labelledby="levelLabel">
                      {LEVELS.map((l, i) => (
                        <button
                          key={l.value}
                          type="button"
                          aria-pressed={level === l.value}
                          aria-label={l.label}
                          title={l.label}
                          className={styles.levelBar}
                          data-level={l.value}
                          data-filled={level === l.value}
                          style={{ height: `${10 + i * 6}px` }}
                          onClick={() => setLevel(level === l.value ? null : l.value)}
                        />
                      ))}
                    </div>
                    <span className={styles.levelName} data-level={level ?? undefined}>
                      {level ? (
                        <>
                          {(() => {
                            const LevelIcon = LEVEL_ICON[level];
                            return <LevelIcon aria-hidden="true" size={16} />;
                          })()}
                          {LEVEL_LABEL[level]}
                        </>
                      ) : (
                        "Not specified"
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* TERRAIN GRADE — off-road rides only (sql/038).
                  
                  A plain <select> on every screen width, unlike the bar picker above: each
                  option's value is its DESCRIPTION ("S3 — Tight switchbacks, drops, rock
                  sections"), and that is the part an organizer needs in order to choose
                  honestly. Five bars with no words would make them guess what S3 means, which
                  is how a grade ends up wrong.

                  Rendered only for mtb/gravel — the surface of a road ride is the road. The
                  stored value survives a discipline switch (the server keeps it; see sql/038),
                  so flipping to road and back restores what was set, while the payload sends
                  null for a road ride so no stale claim is shown. */}
              {terrainApplies(activityType) && (
                <div className={styles.field}>
                  <span className={styles.fieldLabel} id="terrainLabel">
                    <Mountain aria-hidden="true" />
                    Terrain — {terrainScaleNameFor(activityType)}
                  </span>
                  <select
                    className={styles.input}
                    aria-labelledby="terrainLabel"
                    value={terrainGrade ?? ""}
                    onChange={(e) =>
                      setTerrainGrade(
                        e.target.value === "" ? null : asTerrainGrade(Number(e.target.value)),
                      )
                    }
                  >
                    <option value="">Not specified</option>
                    {terrainOptionsFor(activityType).map((option) => (
                      <option key={option.grade} value={option.grade}>
                        {option.label} — {option.terrain}
                      </option>
                    ))}
                  </select>
                  <p className={styles.hint}>
                    What the ground is like, not how fit you need to be — riders use it to pick
                    tyres.
                  </p>
                </div>
              )}

              {/* ROUTE DIFFICULTY / SEASON / SHADE — mtb and gravel only (sql/041). Three plain
                  selects in the same style as Terrain above, and rendered ONLY for off-road
                  rides so a road ride carries no empty MTB fields. Route difficulty is how hard
                  the TRACK is: not the Level above (who the ride is pitched at) and not Terrain
                  (the ground). Values are kept through a discipline switch, like the grade. */}
              {trailMetadataApplies(activityType) && (
                <>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="routeDifficulty">
                      <Gauge aria-hidden="true" />
                      Route difficulty
                    </label>
                    <select
                      id="routeDifficulty"
                      className={styles.input}
                      value={routeDifficulty ?? ""}
                      onChange={(e) => setRouteDifficulty(asRouteDifficulty(e.target.value))}
                    >
                      <option value="">Not specified</option>
                      {ROUTE_DIFFICULTIES.map((key) => (
                        <option key={key} value={key}>
                          {ROUTE_DIFFICULTY_LABEL[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="trailSeason">
                      <CalendarDays aria-hidden="true" />
                      Season
                    </label>
                    <select
                      id="trailSeason"
                      className={styles.input}
                      value={season ?? ""}
                      onChange={(e) => setSeason(asTrailSeason(e.target.value))}
                    >
                      <option value="">Not specified</option>
                      {TRAIL_SEASONS.map((key) => (
                        <option key={key} value={key}>
                          {TRAIL_SEASON_LABEL[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="trailShade">
                      <Sun aria-hidden="true" />
                      Shade
                    </label>
                    <select
                      id="trailShade"
                      className={styles.input}
                      value={shade ?? ""}
                      onChange={(e) => setShade(asTrailShade(e.target.value))}
                    >
                      <option value="">Not specified</option>
                      {TRAIL_SHADES.map((key) => (
                        <option key={key} value={key}>
                          {TRAIL_SHADE_LABEL[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* Distance/climb, near the difficulty picker above — auto-filled from whatever
                  route gets picked/uploaded (see applyRouteDistanceClimb), editable by hand at
                  any time — a route doesn't always carry real elevation, and this is the
                  fallback for that ("track length + climb shown on cards near difficulty,
                  editable at create if missing," asked for directly). */}
              <div className={styles.metricsRow}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="distanceKm">
                    <Ruler aria-hidden="true" />
                    Distance (km)
                  </label>
                  <input
                    id="distanceKm"
                    type="number"
                    min="0"
                    step="0.1"
                    className={styles.input}
                    value={distanceKm}
                    onChange={(e) => {
                      setDistanceKmInput(e.target.value);
                      setDistanceEdited(true);
                    }}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="climbM">
                    <Mountain aria-hidden="true" />
                    Climb (m)
                  </label>
                  <input
                    id="climbM"
                    type="number"
                    min="0"
                    step="1"
                    className={styles.input}
                    value={climbM}
                    onChange={(e) => {
                      setClimbMInput(e.target.value);
                      setClimbEdited(true);
                    }}
                  />
                </div>
              </div>

              <AutomationFields value={automation} onChange={setAutomation} startsAt={startsAt} />

              {/* Ride plan — how long the ride runs and how many rest/regroup stops it has.
                  Shown in the card / detail "Est. Time" slot. Never derived from distance.

                  DURATION, not a start time: how long the group expects to be out, which is a
                  different field from startsAt above and must never be confused with it. Hence
                  "Ride duration", the hours/minutes units printed inside the options, and the
                  "How long the ride takes" hint under the control.

                  Two dropdowns rather than the free-text box + four preset chips this replaced.
                  The old box asked the organizer to type "1", "1.5" or "2:45" and guess what
                  the app would make of it — a bare "1" silently meant an hour, "90" meant
                  ninety HOURS, and anything it could not read raised an error message under a
                  field that had looked fine while typing. On a phone it also opened a keyboard
                  for what is a choice from a short list. A native <select> is a scroll wheel on
                  iOS and Android: thumb-sized targets, no keyboard, nothing unparseable to
                  type, and the value is whole minutes at every moment (lib/ride-duration.ts) so
                  there is no parse step left to fail.

                  Both halves carry a "—" option because "not stated" is a real, common answer
                  for this field and has to stay reachable after a value has been picked. */}
              <div className={styles.ridePlanRow}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="durationHours">
                    <Timer aria-hidden="true" />
                    Ride duration
                  </label>
                  {(() => {
                    const { hours, mins } = splitDuration(durationMin);
                    // A duration saved before this picker existed (the old free-text field
                    // accepted any minute) can land off the 5-minute grid. Its exact value is
                    // added to the list rather than snapped, so opening Edit and saving again
                    // cannot silently change a ride the organizer never touched.
                    const minuteOptions = DURATION_MINUTE_OPTIONS.includes(mins ?? 0)
                      ? DURATION_MINUTE_OPTIONS
                      : [...DURATION_MINUTE_OPTIONS, mins as number].sort((a, b) => a - b);
                    return (
                      <div className={styles.duration}>
                        <select
                          id="durationHours"
                          className={`${styles.input} ${styles.durationSelect}`}
                          aria-label="Ride duration — hours"
                          value={hours ?? ""}
                          onChange={(e) => {
                            const next = e.target.value === "" ? null : Number(e.target.value);
                            setDurationMin(joinDuration(next, mins));
                            setDurationEdited(true);
                          }}
                        >
                          <option value="">— h</option>
                          {DURATION_HOUR_OPTIONS.map((h) => (
                            <option key={h} value={h}>
                              {h} h
                            </option>
                          ))}
                        </select>
                        <select
                          className={`${styles.input} ${styles.durationSelect}`}
                          aria-label="Ride duration — minutes"
                          value={mins ?? ""}
                          onChange={(e) => {
                            const next = e.target.value === "" ? null : Number(e.target.value);
                            setDurationMin(joinDuration(hours, next));
                            setDurationEdited(true);
                          }}
                        >
                          <option value="">— m</option>
                          {minuteOptions.map((m) => (
                            <option key={m} value={m}>
                              {String(m).padStart(2, "0")} m
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })()}
                  {/* Reads back the stored value in the same words the ride card and the
                      detail page will use, so what the organizer picked and what riders will
                      read are visibly the same thing. */}
                  <p className={styles.hint}>
                    {durationMin == null
                      ? "How long the ride takes. Optional."
                      : `Riders will see “${formatDuration(durationMin)}”.`}
                  </p>
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="restStops">
                    <Coffee aria-hidden="true" />
                    Rest stops
                  </label>
                  <input
                    id="restStops"
                    type="number"
                    min="0"
                    max="20"
                    step="1"
                    className={styles.input}
                    value={restStops ?? ""}
                    placeholder="none"
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      if (!v) {
                        setRestStops(null);
                        return;
                      }
                      const n = Math.max(0, Math.min(20, Math.round(Number(v))));
                      setRestStops(Number.isFinite(n) ? n : null);
                    }}
                  />
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="expectedParticipants">
                  <Users aria-hidden="true" />
                  Expected riders
                </label>
                <input
                  id="expectedParticipants"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  className={styles.input}
                  value={expectedParticipants}
                  placeholder="optional"
                  onChange={(e) => setExpectedParticipants(e.target.value)}
                />
                <p className={styles.hint}>
                  How many riders you expect — for your own planning. Optional, and never shown on
                  the ride: riders (you included) only ever see the joined count, with no “out of”
                  figure next to it. Your plan allows up to {planMaxParticipants} riders per ride.
                </p>
              </div>

              <fieldset className={styles.panel} style={{ border: "none" }}>
                <legend className={styles.fieldLabel} style={{ marginBottom: 4 }}>
                  <Radio aria-hidden="true" />
                  Visibility
                </legend>
                {narrowPickers ? (
                  <select
                    className={styles.input}
                    aria-label="Visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as "public" | "private")}
                  >
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                ) : (
                  <div className={styles.comms}>
                    <button
                      type="button"
                      className={styles.commsOption}
                      data-active={visibility === "private"}
                      onClick={() => setVisibility("private")}
                    >
                      <Lock aria-hidden="true" />
                      Private
                    </button>
                    <button
                      type="button"
                      className={styles.commsOption}
                      data-tone="broadcast"
                      data-active={visibility === "public"}
                      onClick={() => setVisibility("public")}
                    >
                      <Radio aria-hidden="true" />
                      Public
                    </button>
                  </div>
                )}
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={requiresApproval}
                    onChange={(e) => setRequiresApproval(e.target.checked)}
                  />
                  <span className={styles.switchTrack}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${requiresApproval ? styles.switchStateOn : ""}`}
                  >
                    {requiresApproval ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <ShieldCheck aria-hidden="true" />
                    {visibility === "public"
                      ? "Approve riders before they join"
                      : "Approve invites too"}
                  </span>
                </label>
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={ridersListVisible}
                    onChange={(e) => setRidersListVisible(e.target.checked)}
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${ridersListVisible ? styles.switchStateOnPositive : ""}`}
                  >
                    {ridersListVisible ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <Eye aria-hidden="true" />
                    Riders list visible
                  </span>
                </label>
                {/* The switch reads as "hide the riders", which sounds like it hides them from
                    the organizer too — it never has. Say whose view it governs, so turning it
                    off on a private ride is not a decision made in the dark. The rule itself
                    lives on the ride page (EventDetailPage.tsx's canSeeRiders) and is enforced
                    server-side (participant.service.ts). */}
                <p className={styles.hint}>
                  {ridersListVisible
                    ? "Everyone who can open this ride sees who is riding."
                    : "Only you see who is riding — the list is hidden from riders and visitors. You always see your own start list on the ride page, private ride or not."}
                </p>
                {/* Accessibility marker — the organizer's claim that the ride is planned for
                    riders who need assistance or adaptive equipment. A browsing rider who needs
                    that sees it as a chip on the card / detail. */}
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={isAccessible}
                    onChange={(e) => setIsAccessible(e.target.checked)}
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${isAccessible ? styles.switchStateOnPositive : ""}`}
                  >
                    {isAccessible ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <Accessibility aria-hidden="true" />
                    Suitable for riders who need assistance
                  </span>
                </label>
                {/* Support / sag vehicle (sql/024) — a vehicle following the group that can
                    pick up a rider who punctures out, cracks or gets hurt. Optional, off by
                    default, and the same switch shape as the accessibility marker above
                    because it is the same kind of thing: a claim only the organizer can make,
                    which a rider then plans a long or remote ride around. Off therefore means
                    "none promised", never "unknown" — see sql/024-event-support-vehicle.sql. */}
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={hasSupportVehicle}
                    onChange={(e) => setHasSupportVehicle(e.target.checked)}
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${hasSupportVehicle ? styles.switchStateOnPositive : ""}`}
                  >
                    {hasSupportVehicle ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <Truck aria-hidden="true" />
                    Support vehicle
                  </span>
                </label>
                {/* PROMOTE — System Admin only. The event is built and saved exactly like any
                    other; this just keeps it a locked card until it is switched off again. */}
                {profile?.canManagePromote && (
                  <label className={styles.switchRow}>
                    <input
                      type="checkbox"
                      className={styles.switchInput}
                      checked={promoteOnly}
                      onChange={(e) => setPromoteOnly(e.target.checked)}
                    />
                    <span className={styles.switchTrack}>
                      <span className={styles.switchThumb} />
                    </span>
                    <span className={styles.switchState}>{promoteOnly ? "On" : "Off"}</span>
                    <span className={styles.switchLabel}>
                      PROMOTE — show event but keep it locked
                    </span>
                  </label>
                )}
                {profile?.canManagePromote && promoteOnly && (
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="promote-message">
                      Registration Information
                    </label>
                    <textarea
                      id="promote-message"
                      className={styles.input}
                      rows={4}
                      maxLength={1000}
                      value={promoteMessage}
                      onChange={(e) => setPromoteMessage(e.target.value)}
                      placeholder={DEFAULT_PROMOTE_MESSAGE}
                    />
                  </div>
                )}
                {/* Auto check-in (sql/040) — riders who open the app near the start, around the
                    start time, are marked "arrived" automatically, in their own colour so the
                    organizer can tell it from a tick they made themselves. On by default. The hint
                    quotes the real radius/window from config, and says what it needs: a track
                    (the start point) and a start time — without either there is nothing to be
                    near, and the server answers "no start point". */}
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={autoCheckIn}
                    onChange={(e) => setAutoCheckIn(e.target.checked)}
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${autoCheckIn ? styles.switchStateOnPositive : ""}`}
                  >
                    {autoCheckIn ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <LocateFixed aria-hidden="true" />
                    Auto check-in at start
                  </span>
                </label>
                <p className={styles.hint}>
                  {autoCheckIn
                    ? `Riders are marked as arrived (Auto) when they open the app within ${config.autoCheckInRadiusM} m of the start point, up to ${config.autoCheckInWindowMin} min before or after the start time. Needs a track and a start time. You can still tick riders by hand.`
                    : "Off — you tick riders as arrived yourself."}
                </p>
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={chatEnabled}
                    onChange={(e) => setChatEnabled(e.target.checked)}
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${chatEnabled ? styles.switchStateOnPositive : ""}`}
                  >
                    {chatEnabled ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <MessageCircle aria-hidden="true" />
                    Enable Chat
                  </span>
                </label>
                <p className={styles.hint}>
                  {chatEnabled
                    ? "Riders on this ride and you can chat. Independent of PROMOTE."
                    : "Off — no chat button or messages for this ride. Earlier messages are kept if you turn it back on."}
                </p>
                {/* Completion medal (sql/061). OFF by default. When on, every rider who rides it
                    receives a permanent medal with this dedication once the ride is finished.
                    The ride's name and date are printed by the medal itself. */}
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    className={styles.switchInput}
                    checked={medalEnabled}
                    onChange={(e) => {
                      setMedalEnabled(e.target.checked);
                      if (!e.target.checked) setInvalidMedalText(false);
                    }}
                    data-testid="medal-switch"
                  />
                  <span className={`${styles.switchTrack} ${styles.switchTrackPositive}`}>
                    <span className={styles.switchThumb} />
                  </span>
                  <span
                    className={`${styles.switchState} ${medalEnabled ? styles.switchStateOnPositive : ""}`}
                  >
                    {medalEnabled ? "Yes" : "No"}
                  </span>
                  <span className={styles.switchLabel}>
                    <Medal aria-hidden="true" />
                    Give participants a completion medal
                  </span>
                </label>
                <p className={styles.hint}>
                  {medalEnabled
                    ? "Participants will receive this medal after the event is completed."
                    : "Off — no medal for this ride."}
                </p>
                {medalEnabled && (
                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="medal-text">
                      Medal dedication
                    </label>
                    <textarea
                      id="medal-text"
                      dir="auto"
                      className={`${styles.input} ${showInvalidMedalText ? styles.inputInvalid : ""}`}
                      data-invalid={showInvalidMedalText || undefined}
                      rows={3}
                      maxLength={MEDAL_TEXT_MAX_CHARS}
                      value={medalText}
                      onChange={(e) => {
                        setMedalText(e.target.value);
                        if (invalidMedalText) setInvalidMedalText(false);
                      }}
                      placeholder="e.g. Thank you for riding with us — well done!"
                    />
                    <p
                      className={styles.hint}
                      data-testid="medal-word-count"
                      style={
                        countWords(medalText) > MEDAL_TEXT_MAX_WORDS
                          ? { color: "var(--status-danger)" }
                          : undefined
                      }
                    >
                      Maximum {MEDAL_TEXT_MAX_WORDS} words · {countWords(medalText)} /{" "}
                      {MEDAL_TEXT_MAX_WORDS}
                    </p>
                    <MedalBackgroundPicker
                      colorId={medalColorId}
                      styleId={medalStyleId}
                      onChange={(next) => {
                        setMedalColorId(next.colorId);
                        setMedalStyleId(next.styleId);
                      }}
                    />
                    {/* Live preview — exactly the card every rider of this ride will receive. */}
                    <p className={styles.fieldLabel} style={{ marginTop: "var(--space-3)" }}>
                      Preview
                    </p>
                    <div className={medalStyles.formPreview} aria-label="Medal preview">
                      <MedalCard
                        medal={{
                          eventId: "preview",
                          eventTitle: name.trim() || "Your ride",
                          eventDate: startsAt
                            ? new Date(startsAt).toISOString()
                            : new Date().toISOString(),
                          medalText: medalText.trim() || "Your dedication will appear here.",
                          awardedAt: new Date().toISOString(),
                          seen: true,
                          cursor: "",
                          medalColorId,
                          medalStyleId,
                        }}
                      />
                    </div>
                  </div>
                )}
              </fieldset>
            </div>
          </div>

          {/* Safety checklist — a small link, opens a sheet with the basic pre-ride kit. Not a
              form field: it disturbs nothing, it's just there for the organizer (and shown
              again on the event page for riders). */}
          <button type="button" className={styles.safetyLink} onClick={() => setSafetyOpen(true)}>
            <LifeBuoy aria-hidden="true" size={15} />
            Safety checklist
          </button>

          {/* Ride image — a fixed set of built-in photos the organizer picks from. No upload:
              see the "no upload in V1" plan. Not mandatory; "No image" clears the pick and the
              event falls back to the existing cover chain (owner's own profile cover, then a
              generated placeholder — app/useOwnerCover.ts / eventCoverBackground). */}
          {BUILT_IN_RIDE_IMAGES_ENABLED && (
            <div className={styles.field}>
              <span className={styles.fieldLabel}>
                <ImagePlus aria-hidden="true" />
                Ride image
              </span>
              <div className={styles.rideImageGrid}>
                <button
                  type="button"
                  data-active={rideImageKey === null}
                  className={styles.rideImageSwatch}
                  aria-label="No image"
                  aria-pressed={rideImageKey === null}
                  title="No image"
                  onClick={() => setRideImageKey(null)}
                >
                  <span className={styles.rideImageNone}>No image</span>
                </button>
                {selectableFrom(rideImages).map((image) => (
                  <button
                    key={image.key}
                    type="button"
                    data-active={rideImageKey === image.key}
                    className={styles.rideImageSwatch}
                    aria-label={image.label}
                    aria-pressed={rideImageKey === image.key}
                    title={image.label}
                    onClick={() => setRideImageKey(image.key)}
                  >
                    <img src={image.src} alt="" />
                  </button>
                ))}
              </div>
              <p className={styles.hint}>Optional — pick one of our built-in ride photos.</p>
            </div>
          )}

          {/* Event cover — disabled for now, kept as-is: the built-in ride image above is the
              new, additional option, not a replacement. See USER_RIDE_IMAGE_UPLOAD_VISIBLE. */}
          {USER_RIDE_IMAGE_UPLOAD_VISIBLE && (
            <div className={styles.field} aria-disabled="true">
              <span className={styles.fieldLabel}>
                <ImagePlus aria-hidden="true" />
                Event cover
              </span>
              <button type="button" className={styles.trackBtn} disabled>
                <span className={styles.trackBtnLabel}>
                  <ImagePlus aria-hidden="true" size={18} className={styles.trackBtnIcon} />
                  Upload cover image — coming soon
                </span>
              </button>
              <p className={styles.hint}>
                Your profile cover photo is used automatically. Custom event covers coming soon.
              </p>
            </div>
          )}

          <button
            className={styles.launchBtn}
            type="submit"
            disabled={busy || createSuccess || ridesLimitReached}
          >
            <Bike aria-hidden="true" />
            {createSuccess
              ? "Saved"
              : busy
                ? "Saving…"
                : ridesLimitReached
                  ? "Weekly ride limit reached"
                  : "Save event"}
          </button>
        </form>

        {canDelete && (
          <div className={styles.dangerZone}>
            <div className={styles.dangerZoneHeader}>
              <AlertTriangle aria-hidden="true" />
              Danger zone
            </div>
            {!confirmDelete ? (
              <button
                type="button"
                className={styles.dangerZoneBtn}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 aria-hidden="true" size={15} />
                Delete this event
              </button>
            ) : (
              <div className={styles.dangerZoneConfirm}>
                <p>
                  Are you sure? This removes it for every rider — it stops showing up anywhere the
                  next time anyone's app checks.
                </p>
                <div className={styles.dangerZoneConfirmRow}>
                  <button
                    type="button"
                    className={styles.dangerZoneBtn}
                    disabled={deleteBusy}
                    onClick={deleteEvent}
                  >
                    {deleteBusy ? "Deleting…" : "Yes, delete it"}
                  </button>
                  <button
                    type="button"
                    className="button button--quiet"
                    disabled={deleteBusy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Boundaried: a crash in the gallery must not take the half-filled ride form
            with it, and on a phone the error text rendered here is the only diagnostic
            that can ever come back — there is no console to open. */}
        {galleryOpen && (
          <ErrorBoundary
            title="The track browser hit a problem"
            onDismiss={() => setGalleryOpen(false)}
          >
            <TrackGallerySheet
              onPick={pickEventToCopy}
              onClose={() => setGalleryOpen(false)}
              initialSurface={activityType}
            />
          </ErrorBoundary>
        )}

        {safetyOpen && <SafetySheet onClose={() => setSafetyOpen(false)} />}
      </div>
    </section>
  );
}
