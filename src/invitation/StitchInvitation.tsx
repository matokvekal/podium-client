/**
 * The four approved Stitch invitation templates (see StitchInvitation.module.css), filled with the
 * ride's own data. Markup follows each template's code.html element for element; optional fields
 * (day/time, meeting point) collapse with their separators when the ride has no value.
 *
 * `StitchInvitation` is the fixed 1080×1350 canvas — the thing rasterised to the shared PNG.
 * `InvitationPreview` shows it scaled into any column at 4:5.
 */

import { forwardRef, useEffect, useRef, useState } from "react";
import { AGENT_CONNECT_DISPLAY } from "../lib/agent-connect";
import { galleryImageUrl } from "./gallery";
import type { ResolvedInvitation } from "./resolve";
import styles from "./StitchInvitation.module.css";

const COPY = {
  en: {
    invited: "YOU ARE INVITED",
    cta: "BE PART OF THE EXPERIENCE",
    meeting: "Meeting Point:",
    departure: "DEPARTURE",
    gathering: "GATHERING",
    connect: "Create your own ride",
    forecast: "Forecast at departure",
    rsvp: "RSVP →",
    join: "JOIN US →",
    personal: "PERSONAL INVITATION",
    distance: "DISTANCE",
    climb: "CLIMB",
  },
  he: {
    invited: "הזמנה אישית",
    cta: "הצטרפו לחוויה",
    meeting: "נקודת מפגש:",
    departure: "יציאה",
    gathering: "מפגש",
    connect: "צרו רכיבה משלכם",
    forecast: "תחזית ליציאה",
    rsvp: "אשרו הגעה ←",
    join: "הצטרפו אלינו ←",
    personal: "הזמנה אישית",
    distance: "מרחק",
    climb: "טיפוס",
  },
} as const;

function Crest({ filled, size = 32 }: { filled?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        fill={filled ? "#FFFFFF" : "none"}
        stroke="#B69158"
        strokeWidth="1.4"
      />
      <path
        d="M9 24L15.5 12L21 20L27 12"
        stroke="#76592D"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Brand({ filled, size = 48 }: { filled?: boolean; size?: number }) {
  return (
    <div className={styles.brand}>
      <Crest filled={filled} size={size} />
      <span className={`${styles.label} ${styles.brandName}`}>EL-NINO</span>
    </div>
  );
}

/** The picture, or — until a file is supplied — the entry's own painted scene. */
function Photo({ inv, alt }: { inv: ResolvedInvitation; alt: string }) {
  const url = galleryImageUrl(inv.image);
  return url ? (
    <img className={styles.cover} src={url} alt={alt} draggable={false} />
  ) : (
    <div className={styles.cover} style={{ background: inv.image.scene }} />
  );
}

export const StitchInvitation = forwardRef<HTMLDivElement, { inv: ResolvedInvitation }>(
  function StitchInvitation({ inv }, ref) {
    const c = COPY[inv.locale];
    const dir = inv.locale === "he" ? "rtl" : "ltr";
    const dayTimeText = [inv.day, inv.time].filter(Boolean).join(" · ");
    // <bdi>: a Latin place name inside Hebrew text must not scramble the colon/word order.
    const meeting = inv.place ? (
      <>
        {c.meeting} <bdi>{inv.place}</bdi>
      </>
    ) : null;
    const id = inv.template.id;
    const common = {
      ref,
      dir,
      "data-template": id,
      "data-testid": "invitation-canvas",
    } as const;
    const rtl = dir === "rtl" ? styles.rtl : "";
    const hasMetrics = Boolean(inv.distanceText || inv.climbText);
    const metricsInline = hasMetrics ? (
      <div className={`${styles.body} ${styles.metrics}`} data-testid="invitation-metrics">
        {inv.distanceText && <span>{inv.distanceText}</span>}
        {inv.distanceText && inv.climbText && <span className={styles.dot}>·</span>}
        {inv.climbText && (
          <span>
            {inv.climbText} {c.climb.toLowerCase()}
          </span>
        )}
      </div>
    ) : null;
    const H = ({ cls }: { cls?: string }) => (
      <h1
        className={`${styles.display} ${styles.headline} ${cls ?? ""}`}
        data-long={inv.headline.length > 40 ? (inv.headline.length > 100 ? "very" : "yes") : null}
      >
        <bdi>{inv.headline}</bdi>
      </h1>
    );
    const subtitle = (
      <span className={`${styles.label} ${styles.kicker}`} data-testid="invitation-subtitle">
        <bdi>{inv.subtitle}</bdi>
      </span>
    );
    const weather = inv.weatherText ? (
      <p className={`${styles.body} ${styles.weather}`} data-testid="invitation-weather">
        {c.forecast}: <bdi>{inv.weatherText}</bdi>
      </p>
    ) : null;
    const connect = (
      <p className={`${styles.body} ${styles.connect}`} data-testid="invitation-connect">
        {c.connect}: <bdi>{AGENT_CONNECT_DISPLAY}</bdi>
      </p>
    );
    const Story = ({ cls }: { cls: string }) => (
      <p className={`${styles.display} ${styles.story} ${cls}`}>{inv.description}</p>
    );

    if (id === "golden_morning")
      return (
        <div {...common} className={`${styles.root} ${styles.golden} ${rtl}`}>
          <div className={styles.bg}>
            <Photo inv={inv} alt={inv.headline} />
          </div>
          <div className={styles.veil} />
          <header className={styles.mast}>
            <Brand filled />
            <span className={`${styles.label} ${styles.tag}`}>{c.invited}</span>
          </header>
          <section className={styles.lower}>
            <div className={styles.copy}>
              {subtitle}
              <H />
              <Story cls="" />
            </div>
            <div className={styles.rule} />
            {(dayTimeText || meeting || hasMetrics) && (
              <div className={styles.facts}>
                <div className={styles.cols}>
                  {dayTimeText && (
                    <div className={styles.col}>
                      <span className={`${styles.label} ${styles.colLabel}`}>{c.departure}</span>
                      <span className={`${styles.body} ${styles.colValue} ${styles.tabular}`}>
                        {dayTimeText}
                      </span>
                    </div>
                  )}
                  {dayTimeText && meeting && <div className={styles.vr} />}
                  {meeting && (
                    <div className={styles.col}>
                      <span className={`${styles.label} ${styles.colLabel}`}>{c.gathering}</span>
                      <span className={`${styles.body} ${styles.colValue}`}>{meeting}</span>
                    </div>
                  )}
                </div>
                {hasMetrics && (
                  <div
                    className={`${styles.cols} ${styles.metrics}`}
                    data-testid="invitation-metrics"
                  >
                    {inv.distanceText && (
                      <div className={styles.metric}>
                        <span className={`${styles.label} ${styles.metricLabel}`}>
                          {c.distance}
                        </span>
                        <span className={`${styles.body} ${styles.metricValue}`}>
                          {inv.distanceText}
                        </span>
                      </div>
                    )}
                    {inv.climbText && (
                      <div className={styles.metric}>
                        <span className={`${styles.label} ${styles.metricLabel}`}>{c.climb}</span>
                        <span className={`${styles.body} ${styles.metricValue}`}>
                          {inv.climbText}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {weather}
            <div className={styles.ctaWrap}>
              <div className={styles.cta}>
                <span className={`${styles.label} ${styles.ctaText}`}>{c.cta}</span>
                <span className={`${styles.mono} ${styles.rsvp}`}>{c.rsvp}</span>
              </div>
              {connect}
            </div>
          </section>
        </div>
      );

    if (id === "grand_invitation")
      return (
        <div {...common} className={`${styles.root} ${styles.grand} ${rtl}`}>
          <div className={styles.outer}>
            <div className={styles.inner}>
              <header className={styles.monogram}>
                <Crest size={64} />
                <span className={`${styles.label} ${styles.monoName}`}>EL-NINO</span>
              </header>
              <section className={styles.title}>
                <span className={`${styles.label} ${styles.kicker}`}>{c.invited}</span>
                <H />
                {subtitle}
                <Story cls="" />
              </section>
              <section className={styles.vignette}>
                <Photo inv={inv} alt={inv.headline} />
              </section>
              {(dayTimeText || meeting || hasMetrics) && (
                <section className={styles.details}>
                  <div className={styles.rule} />
                  {dayTimeText && (
                    <p className={`${styles.body} ${styles.when} ${styles.tabular}`}>
                      {dayTimeText}
                    </p>
                  )}
                  {meeting && <p className={`${styles.body} ${styles.where}`}>{meeting}</p>}
                  {metricsInline}
                  {weather}
                  <div className={styles.rule} />
                </section>
              )}
              <footer className={styles.foot}>
                <div className={styles.cta}>
                  <span className={`${styles.label} ${styles.ctaText}`}>{c.cta}</span>
                </div>
                {connect}
              </footer>
            </div>
          </div>
        </div>
      );

    if (id === "the_experience")
      return (
        <div {...common} className={`${styles.root} ${styles.experience} ${rtl}`}>
          <section className={styles.hero}>
            <Photo inv={inv} alt={inv.headline} />
            <div className={styles.heroFade} />
            <header className={styles.mast} style={{ position: "absolute", inset: "0 0 auto 0" }}>
              <Brand filled />
              <span className={`${styles.label} ${styles.pill}`}>{c.invited}</span>
            </header>
          </section>
          <section className={styles.panel}>
            <div className={styles.copy}>
              <H />
              {subtitle}
              <Story cls="" />
            </div>
            <div className={styles.strip}>
              <div className={`${styles.body} ${styles.stripFacts} ${styles.tabular}`}>
                {dayTimeText && <span>{dayTimeText}</span>}
                {dayTimeText && meeting && <span className={styles.dot}>·</span>}
                {meeting && <span>{meeting}</span>}
                {hasMetrics && (
                  <span className={styles.metricsInline} data-testid="invitation-metrics">
                    {[inv.distanceText, inv.climbText].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
              <span className={`${styles.label} ${styles.personal}`}>{c.personal}</span>
            </div>
            {weather}
            <div className={styles.cta}>
              <span className={`${styles.label} ${styles.ctaText}`}>{c.cta}</span>
              <span className={`${styles.mono} ${styles.join}`}>{c.join}</span>
            </div>
            {connect}
          </section>
        </div>
      );

    // italian_escape (default)
    return (
      <div {...common} className={`${styles.root} ${styles.italian} ${rtl}`}>
        <header className={styles.mast}>
          <Brand />
          <span className={`${styles.label} ${styles.tag}`}>{c.invited}</span>
        </header>
        <section className={styles.photo}>
          <Photo inv={inv} alt={inv.headline} />
        </section>
        <section className={styles.editorial}>
          {subtitle}
          <H />
          <Story cls="" />
        </section>
        {(dayTimeText || meeting || hasMetrics) && (
          <section className={styles.info}>
            <div className={styles.rule} />
            <div className={`${styles.body} ${styles.row} ${styles.tabular}`}>
              {dayTimeText && <span>{dayTimeText}</span>}
              {dayTimeText && meeting && <span className={styles.dot}>·</span>}
              {meeting && <span>{meeting}</span>}
            </div>
            {metricsInline}
            {weather}
          </section>
        )}
        <footer className={styles.foot}>
          <div className={styles.cta}>
            <span className={`${styles.label} ${styles.ctaText}`}>{c.cta}</span>
          </div>
          {connect}
        </footer>
      </div>
    );
  },
);

/** The canvas scaled to its container's width, at 4:5. Purely visual — export uses the ref'd node. */
export function InvitationPreview({
  inv,
  canvasRef,
}: {
  inv: ResolvedInvitation;
  canvasRef?: React.Ref<HTMLDivElement>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / 1080);
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={styles.scaler} data-testid="invitation-preview">
      <div className={styles.scaled} style={{ transform: `scale(${scale})` }}>
        <StitchInvitation ref={canvasRef} inv={inv} />
      </div>
    </div>
  );
}
