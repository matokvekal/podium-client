import { apiMutate } from "../lib/api-client";
import { getCachedEvent, putCachedEvent } from "../lib/local-db";
import type { InvitationConfig } from "./types";

// The ride object a page holds is a snapshot; after a save the designer must reopen on what was
// just saved, not on the stale prop. Keyed by ride id, for this session.
const savedThisSession = new Map<string, InvitationConfig | null>();
export function savedInvitationFor(
  eventId: string,
  fromRide: InvitationConfig | null | undefined,
): InvitationConfig | null {
  return savedThisSession.has(eventId)
    ? (savedThisSession.get(eventId) ?? null)
    : (fromRide ?? null);
}

/**
 * Persists the organizer's customization on the ride (events.invitation_config), so it follows
 * them across devices. `null` resets to fully automatic. Strips the `v` stamp — the server owns
 * the shape version. Throws on failure; the caller keeps the draft on screen.
 */
export async function saveInvitationConfig(
  eventId: string,
  config: InvitationConfig | null,
): Promise<InvitationConfig | null> {
  const { v: _v, ...body } = config ?? {};
  const { result } = await apiMutate<{ invitationConfig?: InvitationConfig | null }>(
    `/events/${encodeURIComponent(eventId)}`,
    { method: "PATCH", body: { invitationConfig: config === null ? null : body } },
  );
  const saved = result?.invitationConfig ?? (config === null ? null : { v: 1, ...body });
  savedThisSession.set(eventId, saved);
  // Keep the offline cache in step so the next open shows the saved design immediately.
  const cached = await getCachedEvent(eventId);
  if (cached) await putCachedEvent({ ...cached, invitationConfig: saved });
  return saved;
}
