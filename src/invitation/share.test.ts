import { afterEach, describe, expect, it, vi } from "vitest";
import { canShareImageWithText, shareInvitationNative, whatsappUrl } from "./share";

const blob = new Blob(["x"], { type: "image/png" });

function stubNav(nav: Record<string, unknown>) {
  vi.stubGlobal("navigator", nav);
}
afterEach(() => vi.unstubAllGlobals());

describe("native combined share", () => {
  it("is unsupported when the browser cannot share files (desktop fallback)", async () => {
    stubNav({});
    expect(canShareImageWithText()).toBe(false);
    expect(await shareInvitationNative(blob, "t", "h")).toBe("unsupported");
  });

  it("is unsupported when canShare refuses files+text", async () => {
    stubNav({ share: vi.fn(), canShare: () => false });
    expect(await shareInvitationNative(blob, "t", "h")).toBe("unsupported");
  });

  it("sends picture, text (with URL) and title in ONE share call", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNav({ share, canShare: () => true });
    expect(await shareInvitationNative(blob, "msg https://x/y", "Title")).toBe("shared");
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0]?.[0];
    expect(arg.files).toHaveLength(1);
    expect(arg.files[0].type).toBe("image/png");
    expect(arg.text).toContain("https://x/y");
    expect(arg.url).toBeUndefined();
  });

  it("maps cancel, expired gesture and other errors", async () => {
    const err = (name: string) => Object.assign(new Error(name), { name });
    for (const [name, want] of [
      ["AbortError", "cancelled"],
      ["NotAllowedError", "unsupported"],
      ["DataError", "failed"],
    ] as const) {
      stubNav({ share: vi.fn().mockRejectedValue(err(name)), canShare: () => true });
      expect(await shareInvitationNative(blob, "t", "h")).toBe(want);
    }
  });

  it("keeps the original WhatsApp text link", () => {
    expect(whatsappUrl("a b")).toBe("https://wa.me/?text=a%20b");
  });
});
