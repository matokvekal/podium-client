/**
 * Account
 *
 * Route:    /account
 * Loads:    nothing — the profile is already in AuthContext
 * Actions:  choose an avatar and a cover, edit the profile, sign out
 * State:    the chosen images (store/userIdentityStore.ts) and this page's busy/error flags
 * Calls:    PATCH /users/me, GET /profile-images, PUT /users/me/avatar, POST /auth/logout
 *
 * ── The preset/upload picker is DEVICE-LOCAL for now ───────────────────────────────────────
 *
 * There is no server field for a user's PRESET/UPLOAD avatar/cover choice yet, so that pick is
 * saved on this device and the page says so, in the same spirit as the event cover hint on
 * EventCreatePage and the country field on ProfileSetupPage — both built ahead of their server
 * column. Nothing here claims that path is synced and no upload request is made for it. The
 * moment GET /users/me starts returning these fields (serverSupportsVisualIdentity), the server
 * value wins and AuthContext reconciles the local copy away.
 *
 * ── The GALLERY picker (avatar only) IS server-synced, from day one ───────────────────────
 *
 * A pick from the operator-managed gallery (lib/profile-images.ts) is a real PUT to
 * /users/me/avatar — there is no device-local copy, no fallback chain to reconcile, and the
 * account page adopts the server's response immediately (AuthContext's applyProfile). It is
 * additive to, and does not replace, the local preset/upload flow above.
 *
 * Signing out revokes this session on the server and clears the tokens locally. If the
 * request cannot be made — a rider halfway up a climb with no signal — the local sign-out
 * still happens, and the session dies on its own when the refresh token expires.
 */

import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../app/Avatar";
import { UserModeToggle } from "../app/UserModeToggle";
import { useMyIdentity } from "../app/useMyIdentity";
import { useAuth } from "../auth/AuthContext";
import { detectDefaultCountryCode, flagEmoji, orderedCountries } from "../lib/countries";
import { effectiveLimits } from "../lib/entitlements";
import {
  AVATAR_DIMENSIONS,
  COVER_DIMENSIONS,
  type IdentityAssetType,
  presetsByCategory,
} from "../lib/identity-presets";
import {
  ACCEPTED_IMAGE_ACCEPT,
  AVATAR_SPEC,
  COVER_SPEC,
  ImageProcessingError,
  type ImageSpec,
  processIdentityImage,
} from "../lib/image-processing";
import { fetchProfileImages, type ProfileImage, selectGalleryImage } from "../lib/profile-images";
import {
  resolveUserAvatar,
  resolveUserCover,
  serverSupportsCountry,
  serverSupportsVisualIdentity,
  serverSupportsWeight,
} from "../lib/user-identity";
import { organizerSwitchEnabled } from "../lib/user-mode";
import { useUserIdentityStore } from "../store/userIdentityStore";
import styles from "./AccountPage.module.css";

const SPEC: Record<IdentityAssetType, ImageSpec> = { avatar: AVATAR_SPEC, cover: COVER_SPEC };

const SPEC_LABEL: Record<IdentityAssetType, string> = {
  avatar: `${AVATAR_DIMENSIONS.width}×${AVATAR_DIMENSIONS.height} · ${AVATAR_DIMENSIONS.aspectRatio} · ≤${AVATAR_SPEC.maxBytes / 1024} KB`,
  cover: `${COVER_DIMENSIONS.width}×${COVER_DIMENSIONS.height} · ${COVER_DIMENSIONS.aspectRatio} · ≤${COVER_SPEC.maxBytes / 1024} KB`,
};

export function AccountPage() {
  const { profile, signOut } = useAuth();
  const me = useMyIdentity();
  const [busy, setBusy] = useState(false);

  // The server gates ride creation per account; the Mode card is shown only once it has been
  // enabled (a manual user_entitlements.can_organize flag). See lib/user-mode.ts.
  const canToggleOrganizer = organizerSwitchEnabled(profile?.canOrganize);

  const avatar = resolveUserAvatar(
    { avatar: me.avatar, avatarUrl: me.avatarUrl },
    me.localAvatar,
    me.seed,
  );
  const cover = resolveUserCover({ avatar: me.avatar, cover: me.cover }, me.localCover, me.seed);
  const serverSupports = serverSupportsVisualIdentity(profile);

  // Plan limits + usage, straight from GET /users/me (see lib/entitlements.ts). Read-only here
  // — the server is the authority; this is just so a rider can see where they stand.
  const limits = effectiveLimits(profile);
  const usage = profile?.usage ?? null;

  return (
    <section className="stack">
      <h1>Account</h1>

      {/* Only shown once the server has enabled ride creation for this account (a manual
          user_entitlements.can_organize flag). A rider who was never granted it sees nothing
          about organizing — no switch, no "ask us" path. */}
      {canToggleOrganizer && (
        <div className="card stack">
          <p className="muted" style={{ margin: 0, fontWeight: "var(--weight-medium)" }}>
            Mode
          </p>
          <p className="muted" style={{ margin: 0 }}>
            Rider mode keeps things simple. Organizer mode adds the tools to create and manage
            events. You can switch any time.
          </p>
          <UserModeToggle />
        </div>
      )}

      <div className="card stack">
        <p>AI assistants</p>
        <Link className="button button--quiet" to="/agent/authorize">
          Connect or disconnect an assistant
        </Link>
      </div>

      <div className="card stack">
        <p className="muted" style={{ margin: 0, fontWeight: "var(--weight-medium)" }}>
          Your plan
        </p>
        <p className="muted" style={{ margin: 0 }}>
          {usage
            ? `${usage.eventsThisWeek} / ${limits.maxEventsPerWeek} rides created this week`
            : `${limits.maxEventsPerWeek} rides per week`}
        </p>
        <p className="muted" style={{ margin: 0 }}>
          Up to {limits.maxParticipantsPerEvent} riders per event
        </p>
        <p className="muted" style={{ margin: 0 }}>
          Up to {limits.maxGroupsPerEvent} ride groups per event
        </p>
        {usage && (
          <p className="muted" style={{ margin: 0 }}>
            {usage.teamsOwned} team{usage.teamsOwned === 1 ? "" : "s"} owned
          </p>
        )}
      </div>

      {serverSupportsCountry(profile) && <CountryCard />}

      {serverSupportsWeight(profile) && <WeightCard />}

      <div className={`card ${styles.identityCard}`}>
        <div
          className={styles.previewCover}
          style={cover.url ? { backgroundImage: `url("${cover.url}")` } : undefined}
        >
          <Avatar
            className={styles.previewAvatar}
            name={me.displayName}
            avatarUrl={me.avatarUrl}
            identity={me.avatar}
            localSelection={me.localAvatar}
            seed={me.seed}
          />
        </div>

        <div className={styles.previewMeta}>
          <div className={styles.previewName}>{me.displayName}</div>
          <p className="muted">
            Emergency phone: {profile?.emergencyPhone ?? "not set"}. Collected for a future
            emergency feature; not shown to anyone in this version.
          </p>
        </div>

        {me.userId != null && (
          <>
            <IdentitySlot
              type="avatar"
              userId={me.userId}
              activePresetId={avatar.presetId}
              hasChoice={avatar.origin === "local-upload" || avatar.origin === "local-preset"}
              serverSupports={serverSupports}
              busy={busy}
              onBusyChange={setBusy}
              currentAvatarUrl={me.avatarUrl}
            />
            <IdentitySlot
              type="cover"
              userId={me.userId}
              activePresetId={cover.presetId}
              hasChoice={cover.origin === "local-upload" || cover.origin === "local-preset"}
              serverSupports={serverSupports}
              busy={busy}
              onBusyChange={setBusy}
            />
          </>
        )}
      </div>

      <button
        className="button button--quiet"
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void signOut().finally(() => setBusy(false));
        }}
      >
        Sign out
      </button>
    </section>
  );
}

/**
 * The rider's country. It defaults the "Browse tracks" filter, so an Israeli isn't shown US
 * tracks — a rider who travels or was set to the wrong locale corrects it here. Rendered only
 * when the server actually carries the field (serverSupportsCountry).
 */
function CountryCard() {
  const { profile, updateProfile } = useAuth();
  const current = profile?.country ?? detectDefaultCountryCode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onChange(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value;
    if (!next || next === profile?.country) return;
    setBusy(true);
    setError(null);
    void updateProfile({ country: next })
      .catch(() => setError("Could not save. Try again."))
      .finally(() => setBusy(false));
  }

  return (
    <div className="card stack">
      <p className="muted" style={{ margin: 0, fontWeight: "var(--weight-medium)" }}>
        Country
      </p>
      <p className="muted" style={{ margin: 0 }}>
        Used to show you rides near you first. Change it if you're riding elsewhere.
      </p>
      <select
        value={current}
        onChange={onChange}
        disabled={busy}
        aria-label="Country"
        style={{ minHeight: "var(--tap-target)" }}
      >
        {orderedCountries(current).map((c) => (
          <option key={c.code} value={c.code}>
            {flagEmoji(c.code)} {c.name}
          </option>
        ))}
      </select>
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const WEIGHT_MIN_KG = 40;
const WEIGHT_MAX_KG = 120;

/**
 * The rider's body weight — the one personal input Rider Statistics' calorie estimate needs.
 * Rendered only when the server carries the field (serverSupportsWeight). Unlike country this
 * MAY be cleared: an empty field saves `null`, not left alone, so a mis-typed value can be
 * removed rather than stuck.
 */
function WeightCard() {
  const { profile, updateProfile } = useAuth();
  const [value, setValue] = useState(profile?.weightKg != null ? String(profile.weightKg) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    if (value.trim() === "") {
      if (profile?.weightKg == null) return;
      setBusy(true);
      void updateProfile({ weightKg: null })
        .catch(() => setError("Could not save. Try again."))
        .finally(() => setBusy(false));
      return;
    }
    const next = Number(value);
    if (!Number.isFinite(next) || next < WEIGHT_MIN_KG || next > WEIGHT_MAX_KG) {
      setError(`Enter a weight between ${WEIGHT_MIN_KG} and ${WEIGHT_MAX_KG} kg.`);
      return;
    }
    if (next === profile?.weightKg) return;
    setBusy(true);
    void updateProfile({ weightKg: next })
      .catch(() => setError("Could not save. Try again."))
      .finally(() => setBusy(false));
  }

  return (
    <div className="card stack">
      <p className="muted" style={{ margin: 0, fontWeight: "var(--weight-medium)" }}>
        Weight
      </p>
      <p className="muted" style={{ margin: 0 }}>
        Used only for your personal calorie estimate on Statistics. Leave blank to hide it there.
      </p>
      <input
        type="number"
        inputMode="decimal"
        min={WEIGHT_MIN_KG}
        max={WEIGHT_MAX_KG}
        step="0.5"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        disabled={busy}
        placeholder="kg"
        aria-label="Weight in kilograms"
        style={{ minHeight: "var(--tap-target)" }}
      />
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function IdentitySlot({
  type,
  userId,
  activePresetId,
  hasChoice,
  serverSupports,
  busy,
  onBusyChange,
  currentAvatarUrl,
}: {
  type: IdentityAssetType;
  userId: number;
  activePresetId: string | null;
  /** True when THIS device holds the pick — i.e. there is something to remove. */
  hasChoice: boolean;
  serverSupports: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  /** The rider's current effective avatar URL (me.avatarUrl) — only meaningful for
   *  type === "avatar", used solely to mark which gallery thumbnail (if any) is active. */
  currentAvatarUrl?: string | null;
}) {
  const selectPreset = useUserIdentityStore((s) => s.selectPreset);
  const setUpload = useUserIdentityStore((s) => s.setUpload);
  const clearSlot = useUserIdentityStore((s) => s.clearSlot);
  const { applyProfile } = useAuth();

  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Held so an oversized animated GIF can be retried as a still, if the rider chooses to.
  const [flattenable, setFlattenable] = useState<File | null>(null);

  // The operator-managed gallery — avatar only (see lib/profile-images.ts). `null` gallery
  // means "not fetched yet"; an empty array is a real, valid "nothing available right now".
  const [gallery, setGallery] = useState<ProfileImage[] | null>(null);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  useEffect(() => {
    if (type !== "avatar") return;
    let cancelled = false;
    setGalleryLoading(true);
    setGalleryError(null);
    fetchProfileImages()
      .then((images) => {
        if (!cancelled) setGallery(images);
      })
      .catch(() => {
        if (!cancelled) {
          setGalleryError("Could not load the gallery. Your current picture is unchanged.");
        }
      })
      .finally(() => {
        if (!cancelled) setGalleryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type]);

  async function onSelectGalleryImage(key: string) {
    setError(null);
    setFlattenable(null);
    setGalleryError(null);
    onBusyChange(true);
    try {
      const updated = await selectGalleryImage(key);
      // Server-synced from the moment it is chosen — no device-local copy to write, unlike
      // selectPreset/setUpload above. See the file header's "GALLERY picker" note.
      applyProfile(updated);
    } catch {
      setGalleryError("Could not save that picture. Try again.");
    } finally {
      onBusyChange(false);
    }
  }

  const spec = SPEC[type];
  const title = type === "avatar" ? "Profile picture" : "Cover image";

  async function process(file: File, flattenAnimated: boolean) {
    onBusyChange(true);
    setError(null);
    setFlattenable(null);
    try {
      const processed = await processIdentityImage(file, spec, { flattenAnimated });
      setUpload(userId, type, processed.dataUrl);
    } catch (err) {
      if (err instanceof ImageProcessingError) {
        setError(err.message);
        // Only offer the lossy way out when it is genuinely the remaining option.
        if (err.canFlatten) setFlattenable(file);
      } else {
        setError(err instanceof Error ? err.message : "Could not use that image.");
      }
    } finally {
      onBusyChange(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void process(file, false);
  }

  return (
    <div className={styles.slot}>
      <div className={styles.slotHead}>
        <span className={styles.slotTitle}>{title}</span>
        <span className={styles.slotSpec}>{SPEC_LABEL[type]}</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_ACCEPT}
        onChange={onPick}
        style={{ display: "none" }}
      />

      <div className={styles.slotActions}>
        <button
          type="button"
          className="button button--quiet"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? "Processing…" : "Upload an image"}
        </button>
        {hasChoice && (
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => {
              setError(null);
              setFlattenable(null);
              clearSlot(userId, type);
            }}
          >
            Remove
          </button>
        )}
      </div>

      {error && (
        <div className={`banner banner--error ${styles.error}`} role="alert">
          {error}
          {flattenable && (
            <>
              {" "}
              <button
                type="button"
                className="button button--quiet"
                disabled={busy}
                onClick={() => void process(flattenable, true)}
              >
                Use its first frame instead
              </button>
            </>
          )}
        </div>
      )}

      {type === "avatar" && (
        <div className={styles.group}>
          <div className={styles.groupLabel}>Gallery</div>

          {galleryLoading && <p className={styles.hint}>Loading…</p>}

          {galleryError && (
            <p className={`banner banner--error ${styles.error}`} role="alert">
              {galleryError}
            </p>
          )}

          {!galleryLoading && !galleryError && gallery?.length === 0 && (
            <p className={styles.hint}>No gallery pictures are available right now.</p>
          )}

          {gallery != null && gallery.length > 0 && (
            <>
              <div className={styles.grid}>
                {gallery.map((image) => {
                  const active = image.url === currentAvatarUrl;
                  return (
                    <button
                      key={image.key}
                      type="button"
                      data-active={active}
                      className={`${styles.swatch} ${styles.swatchAvatar}`}
                      aria-label={image.key}
                      aria-pressed={active}
                      disabled={busy}
                      onClick={() => void onSelectGalleryImage(image.key)}
                    >
                      <img src={image.url} alt="" loading="lazy" />
                    </button>
                  );
                })}
              </div>
              <p className={styles.hint}>Gallery pictures are saved to your account right away.</p>
            </>
          )}
        </div>
      )}

      {presetsByCategory(type).map((group) => (
        <div className={styles.group} key={group.category}>
          <div className={styles.groupLabel}>{group.label}</div>
          <div className={`${styles.grid} ${type === "cover" ? styles.gridCover : ""}`}>
            {group.presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-active={preset.id === activePresetId}
                className={`${styles.swatch} ${
                  type === "cover" ? styles.swatchCover : styles.swatchAvatar
                }`}
                aria-label={preset.label}
                aria-pressed={preset.id === activePresetId}
                title={preset.label}
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setFlattenable(null);
                  selectPreset(userId, type, preset.id);
                }}
              >
                <img src={preset.url} alt="" width={preset.width} height={preset.height} />
              </button>
            ))}
          </div>
        </div>
      ))}

      <p className={styles.hint}>
        {serverSupports
          ? "Saved to your account."
          : "Saved on this device. It will sync to your account once the server supports it, and shows on rides you organize in the meantime."}
      </p>
    </div>
  );
}
