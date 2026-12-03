/**
 * Tests for QRModule (task 13.1). Requirements: 3.3
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";

vi.mock("qrcode", () => ({
  default: { toCanvas: vi.fn().mockResolvedValue(undefined) },
}));

import QRCode from "qrcode";
import { createQRModule, QR_MAX_BYTES } from "../qrModule";
import { canonicalise } from "../canonicalJSON";
import { arbitraryValidPassport } from "./arbitraries";
import type { PlotPassport } from "../signer";

const qr = createQRModule();

function samplePassport(): PlotPassport {
  return fc.sample(arbitraryValidPassport(), 1)[0];
}

describe("QRModule", () => {
  beforeEach(() => {
    vi.mocked(QRCode.toCanvas).mockClear();
  });

  it("toJSON equals canonicalise(passport)", () => {
    fc.assert(
      fc.property(arbitraryValidPassport(), (p) => {
        expect(qr.toJSON(p)).toBe(canonicalise(p));
      }),
      { numRuns: 50 }
    );
  });

  it("tryRenderQR returns false when canonical JSON exceeds 2800 bytes", async () => {
    const p = { ...samplePassport(), screening_label: "x".repeat(3000) };
    expect(new TextEncoder().encode(canonicalise(p)).length).toBeGreaterThan(QR_MAX_BYTES);
    const canvas = document.createElement("canvas");
    expect(await qr.tryRenderQR(p, canvas)).toBe(false);
    expect(QRCode.toCanvas).not.toHaveBeenCalled();
  });

  it("tryRenderQR returns true and uses error-correction level L within limit", async () => {
    const p = samplePassport();
    const canvas = document.createElement("canvas");
    expect(await qr.tryRenderQR(p, canvas)).toBe(true);
    expect(QRCode.toCanvas).toHaveBeenCalledWith(
      canvas,
      canonicalise(p),
      expect.objectContaining({ errorCorrectionLevel: "L" })
    );
  });

  describe("downloadJSON", () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;

    afterEach(() => {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      vi.restoreAllMocks();
    });

    it("creates an application/json Blob, clicks an anchor, and revokes the URL", async () => {
      const p = samplePassport();
      let blob: Blob | undefined;
      URL.createObjectURL = vi.fn((b: Blob) => {
        blob = b;
        return "blob:test-url";
      }) as unknown as typeof URL.createObjectURL;
      URL.revokeObjectURL = vi.fn();
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});

      qr.downloadJSON(p);

      expect(blob).toBeInstanceOf(Blob);
      expect(blob!.type).toBe("application/json");
      expect(await blob!.text()).toBe(canonicalise(p));
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-url");
    });
  });
});
