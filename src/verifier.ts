/**
 * src/verifier.ts
 *
 * Verifier — validates a signed PlotPassport supplied as untrusted JSON.
 *
 * verify() never throws: every failure is reported as `valid: false` with an
 * errorMessage.  A valid signature confirms only that the file is unchanged
 * since signing; it says nothing about EUDR compliance.
 */

import { canonicalise } from "./canonicalJSON";
import { getCryptoAdapter, base64urlDecode } from "./crypto/adapter";
import { KNOWN_KEYS } from "./config/knownKeys";
import type { PlotPassport } from "./signer";

export type VerificationResult = {
  valid: boolean;
  passport: PlotPassport | null;
  errorMessage: string | null;
  /** true if passport.public_key is found in the knownKeys list */
  knownKeyResult: boolean | null;
};

export interface Verifier {
  knownKeys: string[];
  verify(json: string): Promise<VerificationResult>;
}

export const PARSE_ERROR = "Could not parse passport — please check the input";
export const INCOMPLETE_ERROR = "Passport record is incomplete — missing required fields";
export const SIGNATURE_ERROR = "Signature invalid — this record may have been altered";

const PUBLIC_KEY_BYTES = 32;
const SIGNATURE_BYTES = 64;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isDatasets = (v: unknown): boolean =>
  isObject(v) && typeof v.hansen === "string" && typeof v.jrc === "string";

/** Check that every required PlotPassport field is present with the right type. */
function hasRequiredFields(p: Record<string, unknown>): boolean {
  const geometry = p.geometry;
  const area = p.screening_area;
  return (
    typeof p.cooperative === "string" &&
    isObject(geometry) &&
    geometry.type === "Polygon" &&
    Array.isArray(geometry.coordinates) &&
    typeof p.id === "string" &&
    typeof p.public_key === "string" &&
    isObject(area) &&
    isNum(area.loss_area_fraction) &&
    isNum(area.loss_pixel_count) &&
    isNum(area.total_pixel_count) &&
    isDatasets(p.screening_datasets) &&
    typeof p.screening_label === "string" &&
    (p.screening_result === "no_loss" ||
      p.screening_result === "loss_detected" ||
      p.screening_result === "unavailable") &&
    typeof p.signature === "string" &&
    typeof p.signer_label === "string" &&
    typeof p.timestamp === "string"
  );
}

/** Decode base64url into exactly `length` bytes, or return null. */
function decodeFixed(str: string, length: number): Uint8Array | null {
  if (!BASE64URL_RE.test(str)) return null;
  try {
    const bytes = base64urlDecode(str);
    return bytes.length === length ? bytes : null;
  } catch {
    return null;
  }
}

function fail(
  errorMessage: string,
  passport: PlotPassport | null = null,
  knownKeyResult: boolean | null = null
): VerificationResult {
  return { valid: false, passport, errorMessage, knownKeyResult };
}

export function createVerifier(knownKeys: string[] = KNOWN_KEYS): Verifier {
  async function verify(json: string): Promise<VerificationResult> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return fail(PARSE_ERROR);
    }

    if (!isObject(parsed) || !hasRequiredFields(parsed)) {
      return fail(INCOMPLETE_ERROR);
    }

    const passport = parsed as unknown as PlotPassport;
    const knownKeyResult = knownKeys.includes(passport.public_key);

    const publicKeyBytes = decodeFixed(passport.public_key, PUBLIC_KEY_BYTES);
    const signatureBytes = decodeFixed(passport.signature, SIGNATURE_BYTES);
    if (publicKeyBytes === null || signatureBytes === null) {
      return fail(SIGNATURE_ERROR, passport, knownKeyResult);
    }

    try {
      // Everything except `signature` is part of the signed payload.
      const { signature: _signature, ...unsigned } = parsed;
      void _signature;
      const payload = new TextEncoder().encode(canonicalise(unsigned));
      const adapter = await getCryptoAdapter();
      const ok = await adapter.verify(publicKeyBytes, signatureBytes, payload);
      if (!ok) return fail(SIGNATURE_ERROR, passport, knownKeyResult);
      return { valid: true, passport, errorMessage: null, knownKeyResult };
    } catch {
      return fail(SIGNATURE_ERROR, passport, knownKeyResult);
    }
  }

  return { knownKeys, verify };
}
