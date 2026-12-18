/**
 * A ride card in the My Rides / Find Rides lists.
 *
 * Rebuilt to the "all-events" reference design supplied directly (all-events.jpg). The previous
 * version is kept at src/_backup-pre-newui/EventCard.tsx.bak — same convention as the earlier
 * cockpit backup, and it stays until asked to delete it.
 *
 * Layout, top to bottom:
 *   row 1   date block (AUG / 29 / FRI) · thumbnail · chips (status, surface, visibility, ...)
 *           · chat stacked above the favourite heart at the side
 *   row 2   title, full card width
 *   row 3   four stats — distance, elevation, est. time, difficulty
 *   row 4   footer — date + time, location, participants
 *
 * WHERE THE DATA COMES FROM, and what is deliberately blank:
 *
 *   real, server        name, status, visibility, startsAt, location, activityType, level,
 *                       organizerGroup, plus distance / elevation / rider count — the last
 *                       three now come from GET /events (server's toEventSummary), so a fresh
 *                       login populates them with no Event Detail visit.
 *   real, this device   cover image, and a fallback copy of distance / elevation from
 *                       store/eventExtrasStore.ts (only on the ride's creator device). Server
 *                       values win; nothing is invented when neither exists.
 *   client-only         the favourite heart (lib/local-db.ts's toggleFavorite — no server
 *                       column for it)
 *   NOT AVAILABLE       est. time and "Approval Required" on a list card — the list endpoint
 *                       returns neither. They render as "soon" / are omitted rather than being
 *                       computed, guessed, or silently dropped — see NOT_YET below. The
 *                       participant CAPACITY is not shown at all any more — every card,
 *                       your own included, prints the bare rider count.
 */

import {
  Accessibility,
  Clock,
  Coffee,
  Heart,
  Link2,
  MapPin,
  MapPinned,
  Mountain,
  Timer,
  Truck,
  UsersRound,
  Share2,
} from "lucide-react";
import type { MouseEvent } from "react";
import { lazy, Suspense, useState } from "react";
import { MedalBadge } from "./medals/MedalBadge";
import medalStyles from "./medals/Medals.module.css";
import { Link, useNavigate } from "react-router-dom";
import type { EventSummary } from "../lib/local-db";
import { medalHref } from "../lib/medal";
import { wazeUrl } from "../lib/nav-links";
import { estimateDurationMin, formatDuration, formatEstimatedDuration } from "../lib/ride-duration";
import { resolveRideImage, useRideImagePending, useRideImages } from "../lib/ride-images-dynamic";
import { LEVELS, levelHeadingFor, levelLabelFor } from "../lib/rider-level";
import { SURFACE_TYPE_ICON, SURFACE_TYPE_LABEL } from "../lib/surface-types";
import {
  asTerrainGrade,
  TERRAIN_GRADES,
  terrainApplies,
  terrainDescriptionFor,
  terrainLabelFor,
} from "../lib/terrain-grade";
import { formatLocalTime } from "../lib/time";
import { getEventExtras, useEventExtrasStore } from "../store/eventExtrasStore";
import { useEventsStore } from "../store/eventsStore";
import { distanceIconFor } from "./ActivityIcons";
import { isRideChatEnabled } from "../lib/ride-chat";
import { useRideChatStore } from "../store/rideChatStore";
import styles from "./EventCard.module.css";
import { RideChatButton } from "./RideChatButton";
import {
  eventCoverBackground,
  FIGMA_TAG_LABEL,
  figmaStatus,
  recordOpenedEvent,
} from "./event-visuals";
import { useOwnerCover } from "./useOwnerCover";

/**
 * The placeholder for a stat the API genuinely cannot answer yet. One shared constant so every
 * such cell reads the same, and so a grep for it lists exactly what is still owed — rather than
 * each gap being papered over differently (or, worse, filled with a plausible-looking number).
 */
const NOT_YET = "soon";

// Only loaded when a PROMOTE card's Share is tapped — same lazy import EventDetailPage uses.
const ShareEventSheet = lazy(() =>
  import("./ShareEventSheet").then((m) => ({ default: m.ShareEventSheet })),
);

const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });

function dateParts(iso: string | null): { month: string; day: string; weekday: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    month: monthFormat.format(date).toUpperCase(),
    day: String(date.getDate()),
    weekday: weekdayFormat.format(date).toUpperCase(),
  };
}

function EventCardLink({
  event,
  isNew,
  justOpened,
  onShare,
}: {
  event: EventSummary;
  isNew?: boolean;
  justOpened?: boolean;
  onShare: () => void;
}) {
  const status = figmaStatus(event.status);
  const extrasByEvent = useEventExtrasStore((s) => s.byEvent);
  const extras = getEventExtras(extrasByEvent, event.id);

  // Written through eventsStore.toggleFavoriteRide, which updates BOTH IndexedDB and the
  // in-memory My Rides list — so the See-All view's favourites-only filter agrees with the
  // heart immediately. The local mirror exists for the Find Rides list, whose events are not
  // in myRides and so would otherwise not repaint until the next load.
  const toggleFavoriteRide = useEventsStore((s) => s.toggleFavoriteRide);
  const [favorite, setFavorite] = useState(event.favorite === true);

  // Server first, this device's copy second. No third fallback: a ride whose organizer never
  // set a difficulty shows no difficulty scale at all, because an empty scale reads as "easiest".
  const level = event.level ?? extras.level ?? null;
  const levelIndex = level ? LEVELS.findIndex((l) => l.value === level) : -1;
  const activityType = event.activityType ?? extras.activityType ?? null;
  const TypeIcon = activityType ? SURFACE_TYPE_ICON[activityType] : null;
  // The distance stat is labelled with the BIKE this ride is ridden on — a road bike for a
  // road ride, an MTB for an MTB ride (app/ActivityIcons.tsx). A ruler again only when the
  // organizer set no activity type, or the distance is run/walked rather than ridden.
  const DistanceIcon = distanceIconFor(activityType);

  // Server list value is the source of truth now — GET /events sends distanceKm / elevationGain
  // (server's toEventSummary), so a fresh login shows these immediately with no Event Detail
  // visit. The device-local copy (extras, only on the ride's creator device) is a fallback for
  // an older server / cached row; a dash when neither has it — never a guessed number.
  const distanceKm = event.distanceKm ?? extras.distanceKm ?? null;
  const climbM = event.elevationGain ?? extras.climbM ?? event.climbM ?? null;
  const riderCount = event.participantCount ?? null;
  // Ride plan (sql/022) — server-only, no local fallback.
  const restStops = event.restStops ?? null;

  /**
   * How technical the ground is (sql/038). Shown only where a scale exists to read it against:
   * on a road ride the surface is the road, and "3" would be noise. Server-only — a grade is
   * not something this device can know about someone else's ride.
   */
  const terrainGrade = terrainApplies(activityType) ? asTerrainGrade(event.terrainGrade) : null;

  /**
   * "Est. Time": the organizer's own figure, else the app's estimate, else "soon".
   *
   * The order is the rule — an organizer who stated a time is never second-guessed, and the
   * estimate only fills a blank. `formatEstimatedDuration` is what marks it as a guess, and it
   * is the ONLY way a derived time reaches a screen. See lib/ride-duration.ts.
   */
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
  const durationTitle = statedDuration
    ? undefined
    : estimatedMin
      ? "Estimated from distance, climb and terrain — the organizer hasn't stated a time yet"
      : undefined;

  const when = dateParts(event.startsAt);
  // The organizer's own cover when they have one, else this event's local cover, else the
  // built-in scene — one chain, in lib/user-identity.ts. See useOwnerCover.
  const ownerCover = useOwnerCover(event.ownerId, event.ownerCover);
  const rideImages = useRideImages();
  const rideCoverPending = useRideImagePending(event.rideImageKey);
  const coverBackground = eventCoverBackground(event.id, extras.coverImageDataUrl, {
    ...ownerCover,
    builtInRideImageUrl: resolveRideImage(rideImages, event.rideImageKey)?.src ?? null,
    coverPending: rideCoverPending,
  });

  // The ride chat icon appears only on a ride this rider can chat in — the rides the list's one
  // unread request (useRideChatUnread in EventsListPage) got an answer for. A Find Rides card
  // for someone else's ride therefore shows none.
  const hasChat =
    useRideChatStore((s) => s.summaries[event.id] != null) && isRideChatEnabled(event);

  // PROMOTE only changes how a rider registers, never whether the ride can be shared. Scoped to
  // PROMOTE rides on purpose: ordinary cards keep their existing actions. A finished/cancelled
  // ride has no joinable code, so it gets no Share (same rule as the Event Details page).
  const canShare = event.promoteOnly === true && status !== "finished";

  function handleShare(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    onShare();
  }

  // The rider's completion medal for this ride (sql/061) — only when the server says this rider
  // actually received it (one batched lookup for the whole list, never per card). Tapping it opens
  // that medal in Achievements; it must not also open the ride, so the card link is stopped.
  const navigate = useNavigate();
  const hasMedal = event.myMedal === true && status === "finished";
  function handleMedal(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    navigate(medalHref(event.id));
  }

  function handleFavorite(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setFavorite((previous) => !previous);
    void toggleFavoriteRide(event.id);
  }

  function handleNavigate(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const href = wazeUrl(event.location, null);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  }

  return (
    <Link
      to={`/events/${event.id}`}
      className={styles.card}
      data-status={status}
      data-new={isNew || justOpened || undefined}
      onClick={() => recordOpenedEvent(event.id)}
    >
      <div className={styles.head}>
        {/* The date block. Rendered only for a ride that actually has a start date — an
            empty slot is better than a placeholder date nobody set. */}
        {when ? (
          <div className={styles.dateBlock}>
            <span className={styles.dateMonth}>{when.month}</span>
            <span className={styles.dateDay}>{when.day}</span>
            <span className={styles.dateWeekday}>{when.weekday}</span>
          </div>
        ) : (
          <div className={styles.dateBlock} data-empty="true">
            <span className={styles.dateMonth}>—</span>
          </div>
        )}

        {/* Cover art: the organizer's uploaded image when this device has one, otherwise one of
            the ten built-in abstract scenes, picked deterministically from the event id (see
            event-visuals.ts's generatedCoverUrl). */}
        <div
          className={styles.thumb}
          style={{
            background: coverBackground,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />

        <div className={styles.headMain}>
          <div className={styles.chipRow}>
            {/* Status first, in the same row as the surface / visibility chips. */}
            <span className={styles.tag} data-status={status}>
              {status === "live" && <span className={styles.liveDot} aria-hidden="true" />}
              {FIGMA_TAG_LABEL[status]}
            </span>
            {/* This ride shares one share-link with another of the organizer's rides that day
                (server: sql/037). On the card so the "Created" list shows at a glance which
                rides are connected, instead of the organizer having to open each one to find
                out. Deliberately just a marker: WHICH rides it is connected to is the ride
                page's business (EventDetail.linkedRides), and a list card has no use for it. */}
            {event.linkGroupId && (
              <span
                className={styles.chip}
                data-kind="linked"
                title="Shares one link with another of your rides"
              >
                <Link2 width={12} height={12} aria-hidden="true" />
                Linked
              </span>
            )}
            {activityType && TypeIcon && (
              <span className={styles.chip} data-kind="surface" data-surface={activityType}>
                <TypeIcon width={12} height={12} aria-hidden="true" />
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
                <Accessibility width={12} height={12} aria-hidden="true" />
                Accessible
              </span>
            )}
            {/* Only ever rendered when the organizer actually ticked it. There is deliberately
                no "no support vehicle" chip: absence is the default for every ride ever
                created, so drawing it would put a claim on thousands of cards nobody made. */}
            {event.hasSupportVehicle && (
              <span
                className={styles.chip}
                data-kind="support"
                title="The organizer states a support vehicle follows this ride"
              >
                <Truck width={12} height={12} aria-hidden="true" />
                Support vehicle
              </span>
            )}
            {/* "Approval Required" belongs here in the design, but requiresApproval is only on
                the DETAIL response — the list endpoint does not send it, so a card cannot know.
                Left out entirely rather than defaulted: rendering "Approval Required" (or its
                absence) from a guess would be a claim about how to join this ride. */}
          </div>
        </div>

        {/* Chat stacked on top of the heart, at the card's side. */}
        <div className={styles.sideActions}>
          {hasMedal && (
            <button
              type="button"
              className={medalStyles.cardMedalButton}
              onClick={handleMedal}
              aria-label={`View your medal for ${event.name}`}
              title="Your completion medal"
              data-testid="card-medal"
            >
              <MedalBadge size={22} />
            </button>
          )}
          {canShare && (
            <button
              type="button"
              className={styles.heartBtn}
              onClick={handleShare}
              aria-label="Share this event"
              title="Share — code, QR, link"
            >
              <Share2 width={18} height={18} aria-hidden="true" />
            </button>
          )}
          {hasChat && <RideChatButton rideId={event.id} />}
          <button
            type="button"
            className={styles.heartBtn}
            data-on={favorite}
            onClick={handleFavorite}
            aria-pressed={favorite}
            aria-label={favorite ? "Remove from favourites" : "Add to favourites"}
          >
            <Heart
              width={18}
              height={18}
              aria-hidden="true"
              fill={favorite ? "currentColor" : "none"}
            />
          </button>
        </div>
      </div>

      {/* The name gets the card's full width under the date and image — beside them a long
          Hebrew name ("טרומן מודיעין לטרון") broke into three-letter fragments. */}
      <span className={styles.title}>{event.name}</span>

      {/* Four tiles normally; five when the ride has a terrain grade, and then the grid drops
          to three columns so it wraps cleanly as 3 + 2 (Distance/Elevation/Est.Time, then
          Level/Terrain) rather than squeezing "Intermediate" into a fifth of the card. */}
      <div className={styles.stats} data-tiles={terrainGrade ? 5 : 4}>
        <div className={styles.stat}>
          <DistanceIcon className={styles.statIcon} aria-hidden="true" />
          <span className={styles.statValue}>{distanceKm != null ? `${distanceKm} km` : "—"}</span>
          <span className={styles.statLabel}>Distance</span>
        </div>
        <div className={styles.stat}>
          <Mountain className={styles.statIcon} aria-hidden="true" />
          <span className={styles.statValue}>{climbM != null ? `${climbM} m` : "—"}</span>
          <span className={styles.statLabel}>Elevation</span>
        </div>
        {/* Est. time: the organizer's own estimate (events.duration_min, sql/022), never
            derived from distance. "soon" only while the organizer left it blank. */}
        <div
          className={styles.stat}
          data-pending={durationText ? undefined : "true"}
          title={durationTitle}
        >
          <Timer className={styles.statIcon} aria-hidden="true" />
          <span className={styles.statValue}>{durationText || NOT_YET}</span>
          <span className={styles.statLabel}>Est. Time</span>
        </div>
        <div className={styles.stat}>
          {level ? (
            <>
              <span className={styles.levelBars} aria-hidden="true">
                {LEVELS.map((l, i) => (
                  <span
                    key={l.value}
                    className={styles.levelBar}
                    data-level={l.value}
                    data-filled={i <= levelIndex}
                    style={{ height: `${5 + i * 3}px` }}
                  />
                ))}
              </span>
              <span className={styles.statValue}>{levelLabelFor(level, activityType)}</span>
              <span className={styles.statLabel}>{levelHeadingFor(activityType)}</span>
            </>
          ) : (
            <>
              <span className={styles.statValue}>—</span>
              <span className={styles.statLabel}>{levelHeadingFor(activityType)}</span>
            </>
          )}
        </div>
        {/* TERRAIN — what the ground is, which the Level tile above does not answer. Rendered
            only for mtb/gravel, and only once the organizer has stated a grade: an empty
            five-bar scale reads as "easiest", which is the one wrong answer. */}
        {terrainGrade && (
          <div className={styles.stat} title={terrainDescriptionFor(terrainGrade, activityType)}>
            <span className={styles.levelBars} aria-hidden="true">
              {TERRAIN_GRADES.map((grade, i) => (
                <span
                  key={grade}
                  className={styles.terrainBar}
                  data-filled={grade <= terrainGrade}
                  style={{ height: `${5 + i * 3}px` }}
                />
              ))}
            </span>
            <span className={styles.statValue}>{terrainLabelFor(terrainGrade, activityType)}</span>
            <span className={styles.statLabel}>Terrain</span>
          </div>
        )}
      </div>

      <div className={styles.footer}>
        {event.startsAt && (
          <span className={styles.footerItem}>
            {/* Date is already the big block top-left of the card — the footer only needs the
                time of day, not a second copy of the date. */}
            <Clock className={styles.footerIcon} aria-hidden="true" />
            {formatLocalTime(event.startsAt)}
          </span>
        )}
        {event.location && (
          <button
            type="button"
            className={styles.footerLink}
            onClick={handleNavigate}
            aria-label={`Navigate to ${event.location}`}
            title="Open in Waze"
          >
            <MapPin className={styles.footerIcon} aria-hidden="true" />
            {event.location}
          </button>
        )}
        {event.area && (
          <span className={styles.footerItem} title={`Area: ${event.area}`}>
            <MapPinned className={styles.footerIcon} aria-hidden="true" />
            Area: {event.area}
          </span>
        )}
        {/* Rider count — approved + pending, from GET /events (server's toEventSummary). The
            bare count ("7") for every viewer, the ride's own creator included: "we will see
            participants only and not how many from total places". Falls back to "soon" only
            for an older server / cached row that omits the count. */}
        <span className={styles.footerItem} data-pending={riderCount == null || undefined}>
          <UsersRound className={styles.footerIcon} aria-hidden="true" />
          {riderCount != null ? riderCount : NOT_YET}
        </span>
        {restStops != null && (
          <span
            className={styles.footerItem}
            title={`${restStops} rest ${restStops === 1 ? "stop" : "stops"}`}
          >
            <Coffee className={styles.footerIcon} aria-hidden="true" />
            {restStops === 0 ? "No stops" : `${restStops} ${restStops === 1 ? "stop" : "stops"}`}
          </span>
        )}
      </div>
    </Link>
  );
}

export function EventCard(props: {
  event: EventSummary;
  isNew?: boolean;
  justOpened?: boolean;
}) {
  const { event } = props;
  const [shareOpen, setShareOpen] = useState(false);
  return (
    <>
      <EventCardLink {...props} onShare={() => setShareOpen(true)} />
      {/* A sibling of the card link, not a child: a tap inside the sheet must not reach it. */}
      {shareOpen && (
        <Suspense fallback={null}>
          <ShareEventSheet
            eventName={event.name}
            eventCode={event.code}
            startsAt={event.startsAt}
            location={event.location}
            invitation={{ ride: event, canEdit: event.myRole === "owner" || event.myRole === "operator" }}
            onClose={() => setShareOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
