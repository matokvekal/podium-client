/**
 * @vitest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { __setGalleryForTests, parseManifest } from "./gallery";
import { resolveInvitation } from "./resolve";
import { StitchInvitation } from "./StitchInvitation";
import { facts0 } from "./testFacts";
import { TEMPLATE_IDS } from "./types";

beforeEach(() => __setGalleryForTests(null));

describe("StitchInvitation (the four approved templates)", () => {
  for (const t of TEMPLATE_IDS) {
    it(`${t}: prints headline, story, day/time, meeting point and the call to action`, () => {
      const inv = resolveInvitation(facts0, { template: t, locale: "en" });
      const { container } = render(<StitchInvitation inv={inv} />);
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-template")).toBe(t);
      expect(root.getAttribute("dir")).toBe("ltr");
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(inv.headline);
      expect(root.textContent).toContain(inv.description);
      expect(root.textContent).toContain(`${inv.day} · ${inv.time}`);
      expect(root.textContent).toContain("Meeting Point:");
      expect(root.textContent).toContain("BE PART OF THE EXPERIENCE");
    });
  }

  it("Hebrew renders right-to-left with Hebrew labels", () => {
    const inv = resolveInvitation(facts0, { template: "golden_morning", locale: "he" });
    const { container } = render(<StitchInvitation inv={inv} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("dir")).toBe("rtl");
    expect(root.textContent).toContain("הצטרפו לחוויה");
  });

  it("optional fields collapse without leaving separators", () => {
    const inv = resolveInvitation(
      { ...facts0, startsAt: null, location: null, distanceKm: null, elevationGain: null },
      { template: "italian_escape" },
    );
    const { container } = render(<StitchInvitation inv={inv} />);
    expect(container.textContent).not.toContain("Meeting Point");
    expect(container.textContent).not.toContain("·");
  });

  it("uses the real picture from the manifest when the entry has a file", () => {
    __setGalleryForTests(
      parseManifest({
        images: [{ id: "pic_one", regions: [], rideTypes: [], file: "pic_one.jpg" }],
      }),
    );
    const inv = resolveInvitation(facts0, { imageId: "pic_one" });
    const { container } = render(<StitchInvitation inv={inv} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/images/invitations/pic_one.jpg",
    );
  });
});

describe("distance and climb on the invitation", () => {
  for (const t of TEMPLATE_IDS) {
    it(`${t} prints the ride's distance and climb (en + he)`, () => {
      for (const locale of ["en", "he"] as const) {
        const inv = resolveInvitation(facts0, { template: t, locale });
        const { container, unmount } = render(<StitchInvitation inv={inv} />);
        const m = container.querySelector('[data-testid="invitation-metrics"]');
        expect(m, `${t}/${locale}`).not.toBeNull();
        expect(m?.textContent).toContain("62");
        expect(m?.textContent).toContain("540");
        unmount();
      }
    });
  }
  it("prints neither when the ride has no numbers", () => {
    const inv = resolveInvitation({ ...facts0, distanceKm: null, elevationGain: null }, null);
    const { container } = render(<StitchInvitation inv={inv} />);
    expect(container.querySelector('[data-testid="invitation-metrics"]')).toBeNull();
  });
});
