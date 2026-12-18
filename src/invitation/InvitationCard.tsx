/**
 * The invitation as a card — the on-screen twin of render-image.ts. Sized in container-query
 * units, so it is identical at 280 px in a phone sheet and at 1080 px in the exported PNG.
 */

import type { CSSProperties } from "react";
import { galleryImageUrl } from "./gallery";
import styles from "./InvitationCard.module.css";
import type { ResolvedInvitation } from "./resolve";

export function InvitationCard({ inv }: { inv: ResolvedInvitation }) {
  const t = inv.template;
  const url = galleryImageUrl(inv.image);
  const dir = inv.locale === "he" ? "rtl" : "ltr";
  const vars = {
    "--inv-text": t.textColor,
    "--inv-accent": t.accent,
    "--inv-frame": `${(t.frame / 1080) * 100}cqw`,
    "--inv-font": t.display,
  } as CSSProperties;
  return (
    <div
      className={styles.card}
      data-template={t.id}
      data-layout={t.layout}
      data-upper={t.uppercase}
      dir={dir}
      style={{ ...vars, background: inv.image.scene }}
      role="img"
      aria-label={`${inv.headline}${inv.when ? `, ${inv.when}` : ""}`}
    >
      {url && <img className={styles.photo} src={url} alt="" draggable={false} />}
      <div className={styles.scrim} style={{ background: t.scrim }} />
      {t.frame > 0 && <div className={styles.frame} />}
      <div className={styles.body}>
        <h3 className={styles.headline} data-testid="invitation-headline">
          {inv.headline}
        </h3>
        <p className={styles.description} data-testid="invitation-description">
          {inv.description}
        </p>
        <div className={styles.facts}>
          {inv.when && <span className={styles.when}>{inv.when}</span>}
          {inv.place && <span>{inv.place}</span>}
        </div>
        {inv.stats.length > 0 && (
          <div className={styles.stats}>
            {inv.stats.map((s) => (
              <span key={s.label} className={styles.stat}>
                <b>{s.value}</b> {s.label}
              </span>
            ))}
          </div>
        )}
        <span className={styles.brand}>EL NIÑO · MOVE</span>
      </div>
    </div>
  );
}
