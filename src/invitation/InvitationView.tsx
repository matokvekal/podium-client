/**
 * The default face of a ride (/events/:id): the invitation, then what a rider needs to decide and
 * get there. Presentation only — the event page loads the data, decides every permission and hands
 * down its own blocks (stats, conditions, route and weather, join bar), so this face cannot drift
 * from the full page or show a viewer more than it would.
 */

import { Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AgentConnectNote } from "../app/AgentConnectNote";
import { automationSummary } from "../lib/automation";
import type { EventRoute } from "../lib/event-route";
import { savedInvitationFor } from "./api";
import { type InvitationSource, invitationFacts } from "./facts";
import styles from "./InvitationView.module.css";
import { resolveInvitation } from "./resolve";
import { InvitationPreview } from "./StitchInvitation";
import { useDepartureWeather } from "./useDepartureWeather";
import { useGallery } from "./useGallery";

interface InvitationViewProps {
  ride: InvitationSource & {
    description?: string | null;
    durationMin?: number | null;
    meetingInstructions?: string | null;
    autoStart?: boolean;
    autoFinishAfterMin?: number | null;
    autoFinishAt?: string | null;
  };
  /** Set once the ride is over or cancelled: there is nothing left to join or share. */
  over?: "finished" | "cancelled" | null;
  route: EventRoute | null;
  greeting: string | null;
  isOwner: boolean;
  liveHref: string | null;
  detailsHref: string;
  onShare: (() => void) | null;
  /** The ride chat button, for those who may open it. */
  chat?: ReactNode;
  /** Stats, chips, start/area/meeting point/participants, conditions. */
  summary?: ReactNode;
  /** Route map, elevation, hourly wind, route weather, calories, organizer. */
  routeSection?: ReactNode;
  /** The page's own sticky join / leave bar, or null. */
  riderBar: ReactNode;
}

export function InvitationView({
  ride,
  route,
  greeting,
  isOwner,
  liveHref,
  detailsHref,
  onShare,
  chat,
  summary,
  routeSection,
  riderBar,
  over = null,
}: InvitationViewProps) {
  const gallery = useGallery();
  const distanceKm = ride.distanceKm ?? route?.distanceKm ?? null;
  const climbM = ride.elevationGain ?? route?.elevationM ?? null;
  const weather = useDepartureWeather(over ? null : { ...ride, distanceKm }, route?.points ?? null);
  const invitation = resolveInvitation(
    invitationFacts({ ...ride, distanceKm, elevationGain: climbM, weather }),
    savedInvitationFor(ride.id, ride.invitationConfig),
    gallery,
  );

  return (
    <section className={styles.page} data-testid="invitation-view">
      {over && (
        <p className={styles.greeting} role="status">
          {over === "cancelled" ? "This ride was cancelled." : "This ride has finished."}
        </p>
      )}
      {greeting && !over && <p className={styles.greeting}>{greeting}</p>}

      {/* The poster is a picture of the invitation: one labelled image, so its own headings do
          not compete with the page's. */}
      <div
        role="img"
        aria-label={[invitation.headline, invitation.description, invitation.weatherText]
          .filter(Boolean)
          .join(". ")}
      >
        <div aria-hidden="true">
          <InvitationPreview inv={invitation} />
        </div>
      </div>

      <h1 className={styles.title} dir="auto">
        {ride.name}
      </h1>

      <div className={styles.actions}>
        {onShare && (
          <button type="button" className={styles.share} onClick={onShare}>
            <Share2 width={20} height={20} aria-hidden="true" />
            Share ride
          </button>
        )}
        {liveHref && (
          <Link className="button" to={liveHref}>
            LIVE
          </Link>
        )}
        <Link className="button button--quiet" to={detailsHref}>
          {isOwner ? "Edit" : "Ride details & riders"}
        </Link>
        {chat}
      </div>

      {isOwner &&
        !over &&
        automationSummary(ride, ride.startsAt ?? null).map((line) => (
          <p key={line} className={styles.note} data-testid="automation-status">
            {line}
          </p>
        ))}

      {ride.meetingInstructions && (
        <p className={styles.note} dir="auto" data-testid="meeting-instructions">
          {ride.meetingInstructions}
        </p>
      )}

      {summary}

      {ride.description && (
        <div className="card">
          <p className={styles.description} dir="auto">
            {ride.description}
          </p>
        </div>
      )}

      {routeSection}

      <Link className="button button--quiet" to="/">
        Browse more rides
      </Link>

      <AgentConnectNote />

      {riderBar && <div className={styles.barSpacer} aria-hidden="true" />}
      {riderBar}
    </section>
  );
}
