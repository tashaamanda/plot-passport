/**
 * CanonicalJSON — shared utility for Signer and Verifier.
 *
 * canonicalise(obj) produces a deterministic, whitespace-free JSON string
 * with all object keys sorted in Unicode code-point order at every nesting
 * level.  This string is used as the signed payload for PlotPassport records.
 *
 * Throws if the value contains undefined or circular references.
 */

/**
 * Serialise `obj` to a canonical JSON string:
 *   - Object keys are sorted in Unicode code-point order (recursively).
 *   - No whitespace outside of string values.
 *   - Throws `TypeError` on `undefined` input.
 *   - Throws `TypeError` on nested `undefined` values.
 *   - Throws `TypeError` on circular references.
 */
export function canonicalise(obj: unknown): string {
  if (obj === undefined) {
    throw new TypeError("canonicalise: undefined is not a valid JSON value");
  }
  return JSON.stringify(sortKeys(obj));
}

/**
 * Recursively rebuild the value with all object keys sorted in Unicode
 * code-point order.  Arrays preserve their element order.  Primitives are
 * returned as-is.
 */
function sortKeys(value: unknown, ancestors: object[] = []): unknown {
  if (value === undefined) {
    throw new TypeError("canonicalise: undefined is not a valid JSON value");
  }

  if (value !== null && typeof value === "object") {
    if (ancestors.includes(value)) {
      throw new TypeError("canonicalise: circular reference detected");
    }
    ancestors.push(value);
    try {
      return sortObjectOrArray(value, ancestors);
    } finally {
      ancestors.pop();
    }
  }

  // Primitives (string, number, boolean, null) pass through unchanged.
  return value;
}

/** Compare strings by Unicode code point (not UTF-16 code unit). */
function compareCodePoints(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const ra = ia.next();
    const rb = ib.next();
    if (ra.done || rb.done) return ra.done ? (rb.done ? 0 : -1) : 1;
    const ca = ra.value.codePointAt(0)!;
    const cb = rb.value.codePointAt(0)!;
    if (ca !== cb) return ca < cb ? -1 : 1;
  }
}

function sortObjectOrArray(value: object, ancestors: object[]): unknown {
  if (Array.isArray(value)) {
    return value.map((v) => sortKeys(v, ancestors));
  }

  {
    const sorted: Record<string, unknown> = {};
    // Object.keys returns own enumerable keys; sort by Unicode code point.
    const keys = Object.keys(value as Record<string, unknown>).sort(compareCodePoints);
    for (const key of keys) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key], ancestors);
    }
    return sorted;
  }
}
