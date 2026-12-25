import { agentConnectLine } from "../lib/agent-connect";
import type { ResolvedInvitation } from "./resolve";

/** The caption that travels with the picture (and is the whole message when only text can go).
 *  The join URL is INSIDE the text, never a separate `url` share field: WhatsApp drops or
 *  duplicates a separate url when files are attached. */
export function invitationCaption(inv: ResolvedInvitation, url: string): string {
  const lines = [inv.headline, inv.subtitle, "", inv.description];
  if (inv.when) lines.push("", `🗓️ ${inv.when}`);
  if (inv.place) lines.push(`📍 ${inv.place}`);
  lines.push("", `${inv.locale === "he" ? "להצטרפות" : "Join"} 👉 ${url}`);
  lines.push("", agentConnectLine(inv.locale));
  return lines.join("\n");
}

/** wa.me opens WhatsApp (app on a phone, WhatsApp Web on desktop) with the text pre-filled.
 *  The ORIGINAL text-only WhatsApp option — kept as is, alongside the combined share. */
export function whatsappUrl(caption: string): string {
  return `https://wa.me/?text=${encodeURIComponent(caption)}`;
}

export type ShareOutcome = "shared" | "cancelled" | "unsupported" | "failed";

type ShareNav = Navigator & { canShare?: (data: ShareData) => boolean };

export function makeInvitationFile(blob: Blob): File {
  return new File([blob], "el-nino-invitation.png", { type: "image/png" });
}

/** Can this browser hand ONE share a picture together with text? (Android Chrome and iOS Safari
 *  can; desktop Chrome/Firefox mostly cannot.) Checked with a throw-away file of the same type. */
export function canShareImageWithText(): boolean {
  const nav = navigator as ShareNav;
  if (typeof nav.share !== "function" || typeof nav.canShare !== "function") return false;
  try {
    return nav.canShare({
      files: [makeInvitationFile(new Blob([], { type: "image/png" }))],
      text: "x",
    });
  } catch {
    return false;
  }
}

/**
 * ONE native share action carrying the picture, the marketing text and the registration URL.
 *
 * Must be called straight from the tap, with the blob ALREADY rendered: iOS Safari rejects
 * share() once a tap's "transient activation" has been spent awaiting a render or a network
 * call. So nothing is awaited before this runs — the caller pre-renders and saves afterwards.
 */
export async function shareInvitationNative(
  blob: Blob,
  caption: string,
  title: string,
): Promise<ShareOutcome> {
  const nav = navigator as ShareNav;
  const files = [makeInvitationFile(blob)];
  if (typeof nav.share !== "function" || !nav.canShare?.({ files, text: caption }))
    return "unsupported";
  try {
    await nav.share({ files, text: caption, title });
    return "shared";
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === "AbortError") return "cancelled"; // the person closed the share sheet
    if (name === "NotAllowedError") return "unsupported"; // gesture expired / blocked: use fallback
    return "failed";
  }
}

export function downloadBlob(blob: Blob, name = "el-nino-invitation.png") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
