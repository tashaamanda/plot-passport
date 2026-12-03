/**
 * src/crypto/adapter.ts
 *
 * CryptoAdapter — Ed25519 sign/verify with capability detection.
 *
 * Two backends:
 *   "subtle"  — Web Crypto API (crypto.subtle), preferred when available.
 *   "noble"   — @noble/ed25519, software fallback for environments where
 *               Web Crypto does not support Ed25519 (e.g. older Safari, Node).
 *
 * Usage:
 *   const adapter = await getCryptoAdapter();
 *   const { privateKey, publicKeyB64 } = await adapter.generateKeyPair();
 *   const sig = await adapter.sign(privateKey, payload);
 *   const ok  = await adapter.verify(pubBytes, sig, payload);
 */

import * as ed from "@noble/ed25519";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type CryptoKeyOrBytes = CryptoKey | Uint8Array;

export interface CryptoAdapter {
  generateKeyPair(): Promise<{ privateKey: CryptoKeyOrBytes; publicKeyB64: string }>;
  sign(privateKey: CryptoKeyOrBytes, payload: Uint8Array): Promise<Uint8Array>;
  verify(
    publicKeyBytes: Uint8Array,
    signature: Uint8Array,
    payload: Uint8Array
  ): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Base64url utilities (shared with signer and verifier)
// ---------------------------------------------------------------------------

/** Encode a Uint8Array to a base64url string (no padding). */
export function base64urlEncode(bytes: Uint8Array): string {
  // Convert bytes → base64 via btoa, then swap chars and strip padding.
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

/** Decode a base64url string (with or without padding) to a Uint8Array. */
export function base64urlDecode(str: string): Uint8Array {
  // Restore base64 padding and swap chars back.
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Backend detection
// ---------------------------------------------------------------------------

export type Backend = "subtle" | "noble";
let cachedBackend: Backend | null = null;

/**
 * Detect which crypto backend is available.
 * Attempts a Web Crypto Ed25519 key generation; falls back to noble on failure.
 */
export async function detectCryptoBackend(): Promise<Backend> {
  if (cachedBackend !== null) return cachedBackend;
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    cachedBackend = "subtle";
  } catch {
    cachedBackend = "noble";
  }
  return cachedBackend;
}

// ---------------------------------------------------------------------------
// Web Crypto (subtle) implementation
// ---------------------------------------------------------------------------

const subtleAdapter: CryptoAdapter = {
  async generateKeyPair() {
    const keyPair = await crypto.subtle.generateKey(
      { name: "Ed25519" },
      false,
      ["sign", "verify"]
    );
    const rawPub = await crypto.subtle.exportKey("raw", keyPair.publicKey);
    const publicKeyB64 = base64urlEncode(new Uint8Array(rawPub));
    return { privateKey: keyPair.privateKey, publicKeyB64 };
  },

  async sign(privateKey, payload) {
    // Ensure payload is backed by a plain ArrayBuffer for Web Crypto.
    const buf = payload.buffer instanceof ArrayBuffer
      ? payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength)
      : new Uint8Array(payload).buffer;
    const sig = await crypto.subtle.sign({ name: "Ed25519" }, privateKey as CryptoKey, buf);
    return new Uint8Array(sig);
  },

  async verify(publicKeyBytes, signature, payload) {
    // Ensure all buffers are plain ArrayBuffer for Web Crypto.
    const toBuffer = (u8: Uint8Array): ArrayBuffer =>
      u8.buffer instanceof ArrayBuffer
        ? u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)
        : new Uint8Array(u8).buffer;

    const pubKey = await crypto.subtle.importKey(
      "raw",
      toBuffer(publicKeyBytes),
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    return crypto.subtle.verify(
      { name: "Ed25519" },
      pubKey,
      toBuffer(signature),
      toBuffer(payload)
    );
  },
};

// ---------------------------------------------------------------------------
// Noble (@noble/ed25519) fallback implementation
// ---------------------------------------------------------------------------

const nobleAdapter: CryptoAdapter = {
  async generateKeyPair() {
    const privateKey = crypto.getRandomValues(new Uint8Array(32));
    const publicKeyBytes = await ed.getPublicKeyAsync(privateKey);
    const publicKeyB64 = base64urlEncode(publicKeyBytes);
    return { privateKey, publicKeyB64 };
  },

  async sign(privateKey, payload) {
    return ed.signAsync(payload, privateKey as Uint8Array);
  },

  async verify(publicKeyBytes, signature, payload) {
    return ed.verifyAsync(signature, payload, publicKeyBytes);
  },
};

// ---------------------------------------------------------------------------
// Singleton accessor
// ---------------------------------------------------------------------------

let cachedAdapter: CryptoAdapter | null = null;

/**
 * Returns the appropriate CryptoAdapter for this environment.
 * Detects the backend once and caches the result.
 */
export async function getCryptoAdapter(): Promise<CryptoAdapter> {
  if (cachedAdapter !== null) return cachedAdapter;
  const backend = await detectCryptoBackend();
  cachedAdapter = backend === "subtle" ? subtleAdapter : nobleAdapter;
  return cachedAdapter;
}

/** Exposed for testing: reset cached adapter and backend (e.g. between test runs). */
export function _resetAdapterCache(): void {
  cachedAdapter = null;
  cachedBackend = null;
}
