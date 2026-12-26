/**
 * The invitation designer — a full-height sheet: live preview on top, three small tabs below
 * (Design / Picture / Text), WhatsApp share always one tap away.
 *
 * Opening it costs the organizer nothing: the preview is already the automatic invitation built
 * from the ride. Every control is optional; a change becomes an override, "Back to automatic"
 * removes them all. Customizations persist on the ride (events.invitation_config) and are saved
 * on "Save" or implicitly when sharing a changed design, so nothing is lost by forgetting.
 */

import { Check, Copy, Download, MessageCircle, Palette, QrCode, RefreshCw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveInvitationConfig } from "./api";
import { generateText } from "./copy";
import { galleryImageUrl, orderedGallery } from "./gallery";
import styles from "./InvitationDesigner.module.css";
import { renderInvitationPng } from "./render-image";
import { isCustomized, resolveInvitation } from "./resolve";
import { InvitationPreview } from "./StitchInvitation";
import {
  canShareImageWithText,
  downloadBlob,
  invitationCaption,
  shareInvitationNative,
  whatsappUrl,
} from "./share";
import { TEMPLATES } from "./templates";
import {
  DESCRIPTION_MAX,
  type InvitationConfig,
  type InvitationFacts,
  type InvitationLocale,
  SUBTITLE_MAX,
} from "./types";
import { useGallery } from "./useGallery";

type Tab = "design" | "picture" | "text";

interface Props {
  eventId: string | null;
  facts: InvitationFacts;
  /** What is stored on the ride now. */
  saved: InvitationConfig | null;
  /** Only the ride's owner/manager can store changes; anyone else just previews and shares. */
  canEdit: boolean;
  url: string;
  onSaved?: (config: InvitationConfig | null) => void;
  /** Opens the classic QR / copy-link sheet. Absent = no such link. */
  onMore?: () => void;
  onClose: () => void;
}

function clean(cfg: InvitationConfig): InvitationConfig {
  const out: InvitationConfig = {};
  for (const [k, v] of Object.entries(cfg))
    if (v !== undefined && k !== "v") (out as Record<string, unknown>)[k] = v;
  return out;
}

export function InvitationDesigner({
  eventId,
  facts,
  saved,
  canEdit,
  url,
  onSaved,
  onMore,
  onClose,
}: Props) {
  const gallery = useGallery();
  const [draft, setDraft] = useState<InvitationConfig>(() => clean(saved ?? {}));
  const [baseline, setBaseline] = useState<InvitationConfig>(() => clean(saved ?? {}));
  const [tab, setTab] = useState<Tab>("design");
  // Customizing is optional and folded away: the sheet opens on the finished invitation.
  const [customizing, setCustomizing] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<null | "save" | "share">(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const inv = useMemo(() => resolveInvitation(facts, draft, gallery), [facts, draft, gallery]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const he = inv.locale === "he";
  const set = (patch: Partial<InvitationConfig>) => {
    setNote(null);
    setDraft((d) => clean({ ...d, ...patch }));
  };

  async function persist(): Promise<boolean> {
    if (!canEdit || !eventId || !dirty) return true;
    setBusy("save");
    setError(null);
    try {
      const next = Object.keys(draft).length === 0 ? null : draft;
      await saveInvitationConfig(eventId, next);
      setBaseline(draft);
      onSaved?.(next);
      return true;
    } catch (err) {
      // Never pretend: the design is NOT stored. The server's own words are shown for the 503
      // "this database has no invitation column" case, a generic line for anything else.
      const status = (err as { status?: number }).status;
      setError(
        status === 503 || status === 403
          ? (err as Error).message
          : "Couldn't save your design. Check your connection and try again.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (await persist()) setNote("Saved");
  }

  const caption = invitationCaption(inv, url);

  // The picture is rendered AHEAD of the tap (and again whenever the design changes), because
  // iOS Safari only allows navigator.share() straight from a tap — awaiting a render first
  // spends that permission and the share is refused.
  const [png, setPng] = useState<Blob | null>(null);
  const [nativeOk] = useState(canShareImageWithText);
  const [fallback, setFallback] = useState(!nativeOk);
  // True once the picture was handed to the browser as a download (desktop fallback).
  const [downloaded, setDownloaded] = useState(false);
  const designKey = JSON.stringify([
    inv.template.id,
    inv.image.id,
    inv.headline,
    inv.subtitle,
    inv.description,
    inv.locale,
    inv.when,
    inv.place,
    inv.weatherText,
    inv.stats,
  ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: designKey IS the content of `inv`
  useEffect(() => {
    let cancelled = false;
    setPng(null);
    const t = setTimeout(() => {
      const node = canvasRef.current;
      if (!node) return;
      void renderInvitationPng(node).then((b) => {
        if (!cancelled) setPng(b);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [designKey]);

  /**
   * The primary action. ONE native share carrying the picture, the marketing text and the
   * registration link (WhatsApp is one of the targets in the sheet it opens). Where the browser
   * can't do that — desktop — the picture is saved and WhatsApp opens with the message + link
   * ready, so the person only attaches the file.
   */
  async function shareWhatsApp() {
    setError(null);
    setNote(null);
    if (!png) {
      setNote("Preparing the picture — tap again in a moment.");
      return;
    }
    if (nativeOk) {
      const outcome = await shareInvitationNative(png, caption, inv.headline);
      if (outcome === "shared") {
        setNote("Shared");
        void persist();
        return;
      }
      if (outcome === "cancelled") return;
    }
    // Unsupported / failed: save the picture and open WhatsApp with the text + link.
    downloadBlob(png);
    setDownloaded(true);
    window.open(whatsappUrl(caption), "_blank", "noopener,noreferrer");
    setFallback(true);
    setNote(null);
    void persist();
  }

  /** The ORIGINAL text-only WhatsApp message — an explicit fallback, never the default. */
  function shareTextOnly() {
    window.open(whatsappUrl(caption), "_blank", "noopener,noreferrer");
    void persist();
  }

  function savePicture() {
    if (png) downloadBlob(png);
    setDownloaded(true);
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(caption);
      setNote("Message copied — paste it in your chat.");
    } catch {
      setError("Couldn't copy. Select the text in WhatsApp instead.");
    }
  }

  function regenerate() {
    const seed = ((draft.textSeed ?? 0) + 1) % 10000;
    const t = generateText(facts, inv.locale, seed);
    // New words replace hand edits on purpose: asking for "another" means "not these".
    set({ textSeed: seed, headline: undefined, subtitle: undefined, description: undefined });
    setNote(`New wording: “${t.subtitle}”`);
  }

  return (
    <>
      <div className={styles.overlay} onClick={onClose} aria-hidden="true" />
      <div
        className={styles.sheet}
        role="dialog"
        aria-label="Invitation"
        data-testid="invitation-designer"
      >
        <div className={styles.header}>
          <h2>Invitation</h2>
          <button
            type="button"
            className="button button--quiet"
            onClick={onClose}
            aria-label="Close"
          >
            <X width={18} height={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.previewWrap}>
          <div className={styles.preview}>
            <InvitationPreview inv={inv} canvasRef={canvasRef} />
          </div>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`button ${styles.wa} ${styles.waBig}`}
            onClick={shareWhatsApp}
            data-testid="invitation-whatsapp"
          >
            <MessageCircle width={20} height={20} aria-hidden="true" />{" "}
            {png ? "Share on WhatsApp" : "Preparing invitation…"}
          </button>
        </div>
        <div className={styles.secondary}>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setCustomizing((v) => !v)}
            aria-expanded={customizing}
            data-testid="invitation-customize"
          >
            <Palette width={16} height={16} aria-hidden="true" /> Customize (optional)
          </button>
          {onMore && (
            <button
              type="button"
              className="button button--quiet"
              onClick={onMore}
              data-testid="invitation-more"
            >
              <QrCode width={16} height={16} aria-hidden="true" /> QR code &amp; link
            </button>
          )}
        </div>

        {fallback && (
          <div className={styles.fallback} data-testid="invitation-fallback">
            {downloaded ? (
              <p data-testid="invitation-attach-hint" role="status">
                <strong>The invitation image was downloaded</strong> (el-nino-invitation.png, in
                your Downloads folder). WhatsApp opened with the message and registration link
                already filled in — <strong>you must attach the downloaded image yourself</strong>:
                in the chat click the 📎 attach button, choose the image, then send.
              </p>
            ) : (
              <p>
                {nativeOk
                  ? "Sharing the picture and text together didn't work here."
                  : "This browser can't send a picture and text together."}{" "}
                Save the picture, then share the message and link:
              </p>
            )}
            <div className={styles.fallbackRow}>
              <button
                type="button"
                className="button button--quiet"
                onClick={savePicture}
                disabled={!png}
                data-testid="invitation-save-picture"
              >
                <Download width={16} height={16} aria-hidden="true" /> Save picture
              </button>
              <button
                type="button"
                className="button button--quiet"
                onClick={shareTextOnly}
                data-testid="invitation-text-only"
              >
                <MessageCircle width={16} height={16} aria-hidden="true" /> Text only
              </button>
              <button
                type="button"
                className="button button--quiet"
                onClick={copyMessage}
                data-testid="invitation-copy"
              >
                <Copy width={16} height={16} aria-hidden="true" /> Copy message
              </button>
            </div>
          </div>
        )}

        {(error || note) && (
          <p
            className={error ? "banner banner--error" : styles.note}
            role={error ? "alert" : "status"}
          >
            {error ?? note}
          </p>
        )}

        {customizing && (
          <>
            <div className={styles.tabs} role="tablist">
              {(["design", "picture", "text"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  data-active={tab === k}
                  className={styles.tab}
                  onClick={() => setTab(k)}
                  data-testid={`invitation-tab-${k}`}
                >
                  {k === "design" ? "Design" : k === "picture" ? "Picture" : "Text"}
                </button>
              ))}
            </div>

            <div className={styles.panel}>
              {tab === "design" && (
                <div className={styles.grid4}>
                  {TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={styles.chip}
                      data-active={inv.template.id === t.id}
                      aria-pressed={inv.template.id === t.id}
                      onClick={() => set({ template: t.id })}
                      data-testid={`invitation-template-${t.id}`}
                    >
                      <span
                        className={styles.swatch}
                        style={{ background: t.scrim, backgroundColor: t.accent }}
                      />
                      {he ? t.he : t.en}
                    </button>
                  ))}
                </div>
              )}

              {tab === "picture" && (
                <>
                  <div className={styles.gallery}>
                    <button
                      type="button"
                      className={styles.thumb}
                      data-active={draft.imageId === undefined}
                      onClick={() => set({ imageId: undefined })}
                      data-testid="invitation-image-auto"
                    >
                      <span className={styles.thumbPic} style={{ background: inv.image.scene }} />
                      Automatic
                    </button>
                    {orderedGallery(facts.region, facts.activityType, gallery).map((img) => {
                      const file = galleryImageUrl(img);
                      return (
                        <button
                          key={img.id}
                          type="button"
                          className={styles.thumb}
                          data-active={draft.imageId === img.id}
                          aria-pressed={draft.imageId === img.id}
                          onClick={() => set({ imageId: img.id })}
                          data-testid={`invitation-image-${img.id}`}
                        >
                          <span
                            className={styles.thumbPic}
                            style={{
                              background: file
                                ? `center/cover url(${file}), ${img.scene}`
                                : img.scene,
                            }}
                          />
                          {he ? img.he : img.en}
                        </button>
                      );
                    })}
                  </div>
                  <p className="muted" style={{ fontSize: "0.8rem" }}>
                    {gallery.filter((i) => i.enabled).length} backgrounds — the one for this ride's
                    region is picked for you.
                  </p>
                </>
              )}

              {tab === "text" && (
                <div className="stack">
                  <div className={styles.langRow}>
                    {(["en", "he"] as InvitationLocale[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        className={styles.chip}
                        data-active={inv.locale === l}
                        aria-pressed={inv.locale === l}
                        onClick={() =>
                          set({
                            locale: l,
                            headline: undefined,
                            subtitle: undefined,
                            description: undefined,
                          })
                        }
                        data-testid={`invitation-lang-${l}`}
                      >
                        {l === "he" ? "עברית" : "English"}
                      </button>
                    ))}
                  </div>
                  <label className={styles.field}>
                    <span>Subtitle (the title is the ride's name)</span>
                    <input
                      value={inv.subtitle}
                      maxLength={SUBTITLE_MAX}
                      dir={he ? "rtl" : "ltr"}
                      onChange={(e) =>
                        set({ subtitle: e.target.value || undefined, headline: undefined })
                      }
                      data-testid="invitation-subtitle-input"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>
                      Description{" "}
                      <small>
                        {inv.description.length}/{DESCRIPTION_MAX}
                      </small>
                    </span>
                    <textarea
                      rows={4}
                      value={inv.description}
                      maxLength={DESCRIPTION_MAX}
                      dir={he ? "rtl" : "ltr"}
                      onChange={(e) => set({ description: e.target.value || undefined })}
                      data-testid="invitation-description-input"
                    />
                  </label>
                  <button
                    type="button"
                    className="button button--quiet"
                    onClick={regenerate}
                    data-testid="invitation-regenerate"
                  >
                    <RefreshCw width={16} height={16} aria-hidden="true" /> Write another version
                  </button>
                </div>
              )}
            </div>

            {canEdit && (
              <div className={styles.footer}>
                <button
                  type="button"
                  className="button button--quiet"
                  disabled={!isCustomized(draft) || busy !== null}
                  onClick={() => {
                    setDraft({});
                    setNote(null);
                  }}
                  data-testid="invitation-reset"
                >
                  Back to automatic
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={!dirty || busy !== null}
                  onClick={save}
                  data-testid="invitation-save"
                >
                  {busy === "save" ? (
                    "Saving…"
                  ) : dirty ? (
                    "Save design"
                  ) : (
                    <>
                      <Check width={16} height={16} aria-hidden="true" /> Saved
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
