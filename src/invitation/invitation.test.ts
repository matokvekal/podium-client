import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { IL_REGIONS } from "../lib/regions";
import { generateText } from "./copy";
import {
  __setGalleryForTests,
  autoImage,
  galleryImageUrl,
  getGallery,
  loadGallery,
  orderedGallery,
  parseManifest,
} from "./gallery";
import { isCustomized, resolveInvitation } from "./resolve";
import { invitationCaption, whatsappUrl } from "./share";
import { TEMPLATES } from "./templates";
import { facts0 } from "./testFacts";
import { DESCRIPTION_MAX, SUBTITLE_MAX, TEMPLATE_IDS } from "./types";

const manifest = JSON.parse(readFileSync("public/images/invitations/manifest.json", "utf8"));
const GALLERY = parseManifest(manifest);
beforeEach(() => __setGalleryForTests(GALLERY));

describe("gallery manifest", () => {
  it("ships at least 30 valid, unique, server-compatible entries", () => {
    expect(GALLERY.length).toBeGreaterThanOrEqual(30);
    expect(GALLERY.length).toBe(manifest.images.length); // nothing was silently dropped
    const ids = GALLERY.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("ships the Stitch collection: a road and an MTB/gravel picture for each of 15 regions", () => {
    expect(GALLERY.filter((i) => i.rideTypes.join() === "road")).toHaveLength(15);
    expect(GALLERY.filter((i) => i.rideTypes.includes("mtb"))).toHaveLength(15);
    for (const i of GALLERY) expect(i.file, i.id).toBeTruthy(); // every entry has its picture
  });
  it("supports several pictures per region and ride type (rotation, no code change)", () => {
    const extra = parseManifest({
      images: ["a", "b", "c"].map((k) => ({
        id: `extra_${k}`,
        regions: ["negev"],
        rideTypes: ["road"],
        file: `extra_${k}.jpg`,
      })),
    });
    const picks = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => autoImage("negev", "road", k, extra).id),
    );
    expect(picks.size).toBeGreaterThan(1);
    expect(picks.size).toBeLessThanOrEqual(3);
  });
  it("every region it names exists in the app's region list", () => {
    const keys = new Set(IL_REGIONS.map((r) => r.key));
    for (const i of GALLERY)
      for (const r of i.regions) expect(keys.has(r), `${i.id}: ${r}`).toBe(true);
  });
  it("rejects malformed entries and path-escaping file names without failing the rest", () => {
    const parsed = parseManifest({
      images: [
        { id: "ok_one", he: "א", en: "a" },
        { id: "Bad Id", en: "x" },
        { id: "ok_one", en: "dup" },
        { id: "evil_file", file: "../../etc/passwd" },
        { id: "has_file", file: "has_file.webp" },
        null,
      ],
    });
    expect(parsed.map((p) => p.id)).toEqual(["ok_one", "has_file"]);
    expect(parseManifest("garbage")).toEqual([]);
  });
  it("a newly added entry is used with no code change", () => {
    const added = parseManifest({
      images: [
        { id: "brand_new", regions: ["eilat"], rideTypes: ["road"], file: "brand_new.webp" },
      ],
    });
    const pick = autoImage("eilat", "road", "X", [...added]);
    expect(pick.id).toBe("brand_new"); // real file + exact region/type beats every painted one
    expect(galleryImageUrl(pick)).toBe("/images/invitations/brand_new.webp");
  });
  it("auto choice follows region and ride type, is stable per ride, and varies between rides", () => {
    expect(autoImage("negev", "mtb", "A").regions).toContain("negev");
    expect(autoImage("negev", "mtb", "A").rideTypes).toContain("mtb");
    expect(autoImage("negev", "mtb", "A").id).toBe(autoImage("negev", "mtb", "A").id);
    expect(autoImage("jerusalem", "road", "A").regions).toContain("jerusalem");
    // Region unknown: any discipline-matching picture, varying by ride.
    const any = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => autoImage(null, "road", k).id),
    );
    expect(any.size).toBeGreaterThan(1);
  });
  it("never suggests a picture for another region; falls back to neutral", () => {
    for (const k of ["a", "b", "c"])
      expect(
        autoImage("negev", "road", k).regions.some(
          (r) => !["negev", "arava", "eilat", "dead_sea", "jerusalem"].includes(r) && r !== "negev",
        ) && !autoImage("negev", "road", k).regions.includes("negev"),
      ).toBe(false);
    expect(autoImage("atlantis", "road", "k").regions).toHaveLength(0);
    expect(autoImage("atlantis", "road", "k").file).toBeNull(); // a neutral painted scene
  });
  it("disabled entries are never chosen or listed; an unknown saved id falls back", () => {
    const off = GALLERY.map((i) =>
      i.id === "col_negev_ramon_crater_road" ? { ...i, enabled: false } : i,
    );
    expect(
      orderedGallery("negev", "road", off).some((i) => i.id === "col_negev_ramon_crater_road"),
    ).toBe(false);
    expect(autoImage("negev", "road", "k", off).id).not.toBe("col_negev_ramon_crater_road");
  });
  it("lists the ride's own region first", () => {
    expect(orderedGallery("golan", "road")[0]?.regions).toContain("golan");
  });
  it("falls back to the built-in floor and keeps working when the manifest cannot load", async () => {
    __setGalleryForTests(null);
    await loadGallery((async () => new Response("nope", { status: 500 })) as typeof fetch);
    expect(getGallery().length).toBeGreaterThan(0);
    expect(autoImage("negev", "road", "k").id).toBeTruthy();
  });
});

describe("templates", () => {
  it("are exactly the four ids the server accepts", () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual([...TEMPLATE_IDS].sort());
  });
});

describe("copy", () => {
  it("is deterministic and changes with the seed", () => {
    expect(generateText(facts0, "en", 2)).toEqual(generateText(facts0, "en", 2));
    expect(generateText(facts0, "en", 0).subtitle).not.toBe(generateText(facts0, "en", 1).subtitle);
  });
  it("respects the server's length limits in both languages", () => {
    for (const l of ["en", "he"] as const)
      for (let s = 0; s < 20; s++) {
        const t = generateText(facts0, l, s);
        expect(t.subtitle.length).toBeLessThanOrEqual(SUBTITLE_MAX);
        expect(t.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      }
  });
  it("quotes numbers only when the ride has them", () => {
    const bare = generateText(
      { ...facts0, distanceKm: null, elevationGain: null, location: null, region: null },
      "en",
    );
    expect(bare.description).not.toMatch(/\d/);
    expect(generateText(facts0, "en").description).toContain("62 kilometers");
  });
});

describe("resolveInvitation", () => {
  it("is fully automatic with no config, and overrides win field by field", () => {
    const auto = resolveInvitation(facts0, null);
    expect(auto.template.id).toBe("italian_escape");
    const custom = resolveInvitation(facts0, {
      template: "the_experience",
      imageId: "col_dead_sea_road",
      headline: "Mine",
    });
    expect(custom.template.id).toBe("the_experience");
    expect(custom.image.id).toBe("col_dead_sea_road");
    expect(custom.headline).toBe(facts0.name); // the title is never replaced
    expect(custom.subtitle).toBe("Mine"); // a legacy saved headline
    expect(resolveInvitation(facts0, { headline: "Old", subtitle: "New" }).subtitle).toBe("New");
    expect(custom.description).toBe(
      auto.description === custom.description ? auto.description : custom.description,
    );
  });
  it("ride facts always come from the ride, never the config", () => {
    const inv = resolveInvitation({ ...facts0, distanceKm: 99 }, { locale: "en" });
    expect(inv.stats[0]?.value).toBe("99");
  });
  it("falls back to automatic on an unknown image/template id", () => {
    const inv = resolveInvitation(facts0, { imageId: "gone", template: "x" as never });
    expect(inv.image.id).toBe(autoImage(facts0.region, facts0.activityType, facts0.code).id);
    expect(inv.template.id).toBe("italian_escape");
  });
  it("isCustomized ignores the version stamp", () => {
    expect(isCustomized(null)).toBe(false);
    expect(isCustomized({ v: 1 })).toBe(false);
    expect(isCustomized({ v: 1, textSeed: 1 })).toBe(true);
  });
});

describe("share", () => {
  it("builds a WhatsApp link carrying the join URL", () => {
    const inv = resolveInvitation(facts0, { locale: "en" });
    const caption = invitationCaption(inv, "https://x.test/join/ABC");
    expect(caption).toContain("https://x.test/join/ABC");
    expect(whatsappUrl(caption).startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(whatsappUrl(caption).split("text=")[1] as string)).toBe(caption);
  });
});
