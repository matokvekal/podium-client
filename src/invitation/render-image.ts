/**
 * Draws the invitation to a 1080×1350 PNG for sharing — the canvas twin of InvitationCard.
 * Hand-drawn rather than screenshotting the DOM: no extra dependency, no cross-origin tainting
 * for our own files, and deterministic output on every phone.
 */

import { galleryImageUrl } from "./gallery";
import type { ResolvedInvitation } from "./resolve";

export const IMG_W = 1080;
export const IMG_H = 1350;

function hexStops(scene: string): string[] {
  return scene.match(/#[0-9a-fA-F]{6}/g) ?? ["#445566", "#223344"];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderInvitationPng(inv: ResolvedInvitation): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = IMG_W;
  canvas.height = IMG_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const t = inv.template;
  const rtl = inv.locale === "he";

  // Picture, or the painted scene while the real file has not been supplied.
  const url = galleryImageUrl(inv.image);
  const photo = url ? await loadImage(url) : null;
  if (photo) {
    const s = Math.max(IMG_W / photo.width, IMG_H / photo.height);
    ctx.drawImage(
      photo,
      (IMG_W - photo.width * s) / 2,
      (IMG_H - photo.height * s) / 2,
      photo.width * s,
      photo.height * s,
    );
  } else {
    const stops = hexStops(inv.image.scene);
    const g = ctx.createLinearGradient(0, 0, IMG_W * 0.17, IMG_H);
    for (const [i, c] of stops.entries()) g.addColorStop(i / Math.max(1, stops.length - 1), c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, IMG_W, IMG_H);
  }
  // Scrim: the template's own gradient, approximated by its rgba stops.
  const sg = ctx.createLinearGradient(0, 0, 0, IMG_H);
  const stops = [...t.scrim.matchAll(/(rgba?\([^)]*\))\s+(\d+)%/g)];
  for (const m of stops) sg.addColorStop(Number(m[2]) / 100, m[1] as string);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, IMG_W, IMG_H);

  if (t.frame > 0) {
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(t.frame, t.frame, IMG_W - t.frame * 2, IMG_H - t.frame * 2);
  }

  const pad = t.frame + 76;
  const maxW = IMG_W - pad * 2;
  const center = t.layout === "center";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = center ? "center" : rtl ? "right" : "left";
  const x = center ? IMG_W / 2 : rtl ? IMG_W - pad : pad;

  const blocks: { text: string; font: string; color: string; lh: number; gap: number }[] = [];
  const head = t.uppercase ? inv.headline.toUpperCase() : inv.headline;
  const headSize = t.uppercase ? 86 : 102;
  ctx.font = `700 ${headSize}px ${t.display}`;
  for (const l of wrap(ctx, head, maxW))
    blocks.push({
      text: l,
      font: `700 ${headSize}px ${t.display}`,
      color: t.textColor,
      lh: headSize * 1.1,
      gap: 0,
    });
  ctx.font = "400 42px system-ui, sans-serif";
  for (const [i, l] of wrap(ctx, inv.description, maxW).entries())
    blocks.push({
      text: l,
      font: "400 42px system-ui, sans-serif",
      color: t.textColor,
      lh: 58,
      gap: i === 0 ? 28 : 0,
    });
  if (inv.when)
    blocks.push({
      text: inv.when,
      font: "600 44px system-ui, sans-serif",
      color: t.accent,
      lh: 60,
      gap: 30,
    });
  if (inv.place)
    blocks.push({
      text: inv.place,
      font: "600 44px system-ui, sans-serif",
      color: t.textColor,
      lh: 60,
      gap: 0,
    });
  if (inv.stats.length)
    blocks.push({
      text: inv.stats.map((s) => `${s.value} ${s.label}`).join("   ·   "),
      font: "700 44px system-ui, sans-serif",
      color: t.accent,
      lh: 62,
      gap: 22,
    });
  blocks.push({
    text: "EL NIÑO · MOVE",
    font: "500 28px system-ui, sans-serif",
    color: t.textColor,
    lh: 40,
    gap: 30,
  });

  const total = blocks.reduce((n, b) => n + b.lh + b.gap, 0);
  let y =
    t.layout === "top" ? pad : t.layout === "center" ? (IMG_H - total) / 2 : IMG_H - pad - total;
  for (const b of blocks) {
    y += b.gap + b.lh;
    ctx.font = b.font;
    ctx.fillStyle = b.color;
    ctx.fillText(b.text, x, y - b.lh * 0.25);
  }
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
