/**
 * Rasterises the Stitch invitation (the 1080×1350 DOM node in StitchInvitation) to a PNG — the
 * export path the Stitch handover specifies (html-to-image). The preview on screen is the same
 * node, so the shared picture can't drift from what the organizer approved.
 */

import { getFontEmbedCSS, toBlob } from "html-to-image";

export const IMG_W = 1080;
export const IMG_H = 1350;

let fontCss: Promise<string> | null = null;

/** Embeds the web fonts once (Playfair / Raleway / Heebo / Source Code Pro) so the PNG uses them
 *  on every device instead of whatever the phone happens to have. A failure just means system
 *  fallbacks — never a failed export. */
function fonts(node: HTMLElement): Promise<string> {
  if (!fontCss) fontCss = getFontEmbedCSS(node).catch(() => "");
  return fontCss;
}

async function waitForFonts() {
  const f = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!f?.load) return;
  await Promise.race([
    Promise.all(
      [
        '700 54px "Playfair Display"',
        'italic 400 24px "Playfair Display"',
        "700 14px Raleway",
        "500 18px Raleway",
        "700 54px Heebo",
        '500 13px "Source Code Pro"',
      ].map((s) => f.load(s, "Aא").catch(() => [])),
    ),
    new Promise((r) => setTimeout(r, 2000)),
  ]);
}

export async function renderInvitationPng(node: HTMLElement): Promise<Blob | null> {
  await waitForFonts();
  const opts = {
    width: IMG_W,
    height: IMG_H,
    canvasWidth: IMG_W,
    canvasHeight: IMG_H,
    pixelRatio: 1,
    // The preview scales this node with a transform; the export must not.
    style: { transform: "none", transformOrigin: "top left" },
    fontEmbedCSS: await fonts(node),
  };
  // Safari draws images a beat late on the first rasterisation — a throw-away pass makes the
  // second one complete.
  await toBlob(node, opts).catch(() => null);
  return toBlob(node, opts).catch(() => null);
}
