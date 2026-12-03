/**
 * src/test/setup.ts
 *
 * Vitest global setup file.
 *
 * Installs fake-indexeddb as a global polyfill so that IndexedDB APIs are
 * available in the happy-dom test environment (which does not ship its own
 * IndexedDB implementation).
 */
import "fake-indexeddb/auto";
