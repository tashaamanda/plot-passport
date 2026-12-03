/**
 * screeningErrorMessage: "connect to Wi-Fi" only when tiles are not cached.
 * Requirements: 1.1, 1.2, 2.5
 */
import { describe, it, expect } from "vitest";
import { screeningErrorMessage, SCREENING_FAILED_MESSAGE } from "../index";

describe("screeningErrorMessage", () => {
  it("tiles not cached: shows the Wi-Fi download message", () => {
    expect(screeningErrorMessage(false)).toBe(
      "Forest screening unavailable — please connect to Wi-Fi to download data"
    );
  });

  it("tiles cached: shows distinct reload message", () => {
    const msg = screeningErrorMessage(true);
    expect(msg).toBe("Screening failed — please reload the app");
    expect(msg).toBe(SCREENING_FAILED_MESSAGE);
    expect(msg).not.toContain("Wi-Fi");
  });
});
