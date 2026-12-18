/**
 * The four reusable invitation designs. A template is pure presentation — palette, layout and
 * type treatment — so it works for any ride, any picture, any language. The same object drives
 * the on-screen card (InvitationCard) and the shared PNG (render-image.ts), keeping the two
 * identical.
 */

import type { TemplateId } from "./types";

export interface Template {
  id: TemplateId;
  he: string;
  en: string;
  /** Overlay painted over the picture so text always reads. */
  scrim: string;
  textColor: string;
  accent: string;
  /** Where the headline block sits. */
  layout: "bottom" | "center" | "top";
  /** Headline font stack. */
  display: string;
  /** Frame inset in px at 1080 wide; 0 = full-bleed. */
  frame: number;
  uppercase: boolean;
}

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const TEMPLATES: readonly Template[] = [
  {
    id: "italian_escape",
    he: "בריחה איטלקית",
    en: "Italian Escape",
    scrim: "linear-gradient(180deg,rgba(20,12,4,0) 35%,rgba(20,12,4,.78) 100%)",
    textColor: "#fff8ec",
    accent: "#f2b05a",
    layout: "bottom",
    display: SERIF,
    frame: 0,
    uppercase: false,
  },
  {
    id: "golden_morning",
    he: "בוקר זהוב",
    en: "Golden Morning",
    scrim:
      "linear-gradient(180deg,rgba(255,214,140,.55) 0%,rgba(0,0,0,.05) 45%,rgba(40,20,0,.55) 100%)",
    textColor: "#2b1a06",
    accent: "#b35a12",
    layout: "top",
    display: SERIF,
    frame: 0,
    uppercase: false,
  },
  {
    id: "grand_invitation",
    he: "הזמנה חגיגית",
    en: "Grand Invitation",
    scrim: "linear-gradient(180deg,rgba(10,16,30,.55) 0%,rgba(10,16,30,.72) 100%)",
    textColor: "#ffffff",
    accent: "#e8c872",
    layout: "center",
    display: SERIF,
    frame: 36,
    uppercase: true,
  },
  {
    id: "the_experience",
    he: "החוויה",
    en: "The Experience",
    scrim: "linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,24,48,.82) 100%)",
    textColor: "#ffffff",
    accent: "#4cc9f0",
    layout: "bottom",
    display: SANS,
    frame: 0,
    uppercase: true,
  },
];

export function templateById(id: string | undefined | null): Template {
  return TEMPLATES.find((t) => t.id === id) ?? (TEMPLATES[0] as Template);
}
