/**
 * The default face of a ride (/events/:id): the invitation, then what a rider needs to decide and
 * get there. Presentation only — the event page loads the data, decides every permission and hands
 * down the join bar, so nothing here can show a viewer more than the full page would.
 */

import { Download, MapPin, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AgentConnectNote } from "../app/AgentConnectNote";
import { ElevationProfile } from "../app/ElevationProfile";
import { RideStopsSection } from "../app/RideStopsSection";
import { automationSummary } from "../lib/automation";
import type { EventRoute } from "../lib/event-route";
import type { LinkedRide } from "../lib/local-db";
import { savedInvitationFor } from "./api";
import { type InvitationSource, invitationFacts } from "./facts";
import styles from "./InvitationView.module.css";
import { resolveInvitation } from "./resolve";
import { InvitationPreview } from "./StitchInvitation";
import { useGallery } from "./useGallery";

interface InvitationViewProps {
  ride: InvitationSource & {
    description?: string | null;
    linkedRides?: LinkedRide[];
    meetingInstructions?: string | null;
    autoStart?: boolean;
    autoFinishAfterMin?: number | null;
    autoFinishAt?: string | null;
  };
  /** Set once the ride is over or cancelled: there is nothing left to join or share. */
  over?: "finished" | "cancelled" | null;
  route: EventRoute | null;
  rideStops: Parameters<typeof RideStopsSection>[0]["stopsState"];
  wazeHref: string | null;
  organizer: string | null;
  greeting: string | null;
  isOwner: boolean;
  liveHref: string | null;
  detailsHref: string;
  onShare: (() => void) | null;
  onDownloadGpx: () => void;
  /** The page's own sticky join / leave bar, or null. */
  riderBar: ReactNode;
}

export function InvitationView({
  ride,
  route,
  rideStops,
  wazeHref,
  organizer,
  greeting,
  isOwner,
  liveHref,
  detailsHref,
  onShare,
  onDownloadGpx,
  riderBar,
  over = null,
}: InvitationViewProps) {
  const gallery = useGallery();
  const distanceKm = ride.distanceKm ?? route?.distanceKm ?? null;
  const climbM = ride.elevationGain ?? route?.elevationM ?? null;
  const invitation = resolveInvitation(
    invitationFacts({ ...ride, distanceKm, elevationGain: climbM }),
    savedInvitationFor(ride.id, ride.invitationConfig),
    gallery,
  );
  const starts = ride.startsAt ? new Date(ride.startsAt) : null;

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
      <div role="img" aria-label={`${invitation.headline}. ${invitation.description}`}>
        <div aria-hidden="true">
          <InvitationPreview inv={invitation} />
        </div>
      </div>

      <h1 className={styles.title} dir="auto">
        {ride.name}
      </h1>
      {organizer && (
        <p className={styles.organizer}>
          Organized by <bdi>{organizer}</bdi>
        </p>
      )}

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
      </div>

      {isOwner &&
        !over &&
        automationSummary(ride, ride.startsAt ?? null).map((line) => (
          <p key={line} className={styles.organizer} data-testid="automation-status">
            {line}
          </p>
        ))}

      <dl className={styles.facts}>
        {starts && (
          <>
            <Fact
              label="Date"
              value={starts.toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            />
            <Fact
              label="Departure"
              value={starts.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            />
          </>
        )}
        {distanceKm != null && <Fact label="Distance" value={`${distanceKm} km`} />}
        {climbM != null && <Fact label="Climb" value={`${climbM} m`} />}
      </dl>

      {(ride.location || ride.meetingInstructions || wazeHref) && (
        <div className="card stack">
          <p className={styles.label}>
            <MapPin width={14} height={14} aria-hidden="true" /> Meeting point
          </p>
          {ride.location && <p dir="auto">{ride.location}</p>}
          {ride.meetingInstructions && (
            <p className={styles.description} dir="auto" data-testid="meeting-instructions">
              {ride.meetingInstructions}
            </p>
          )}
          {wazeHref && (
            <a className="button button--quiet" href={wazeHref} target="_blank" rel="noreferrer">
              Navigate with Waze
            </a>
          )}
        </div>
      )}

      {ride.description && (
        <div className="card">
          <p className={styles.description} dir="auto">
            {ride.description}
          </p>
        </div>
      )}

      {route && (
        <div className="card stack">
          <div className={styles.routeHeader}>
            <p className={styles.label}>Route</p>
            <button type="button" className="button button--quiet" onClick={onDownloadGpx}>
              <Download width={14} height={14} aria-hidden="true" />
              GPX
            </button>
          </div>
          <RideStopsSection eventId={ride.id} points={route.points} stopsState={rideStops} />
          <ElevationProfile points={route.points} elevations={route.elevations} showEmpty />
        </div>
      )}

      {ride.linkedRides && ride.linkedRides.length > 0 && (
        <div className="card stack">
          <p className={styles.label}>Also that day</p>
          {ride.linkedRides.map((other) => (
            <Link key={other.eventId} to={`/events/${other.eventId}`} dir="auto">
              {other.name}
            </Link>
          ))}
        </div>
      )}

      <Link className="button button--quiet" to="/">
        Browse more rides
      </Link>

      <AgentConnectNote />

      {riderBar && <div className={styles.barSpacer} aria-hidden="true" />}
      {riderBar}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
