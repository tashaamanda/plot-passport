/**
 * Build-ID stamping for public/sw.js. Pure helpers, used by the Vite plugin in
 * vite.config.ts and unit-tested in src/test/buildId.test.ts.
 */

/** Placeholder in public/sw.js that the build replaces with the build ID. */
export const BUILD_ID_TOKEN = "__BUILD_ID__";

/** Build IDs end up in a Cache API name, so keep them to a safe character set. */
export function isValidBuildId(id: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(id) && !id.includes(BUILD_ID_TOKEN);
}

/**
 * Replace the placeholder in the service-worker source with `buildId`.
 * Throws if the ID is unsafe, the placeholder is missing, or any placeholder
 * would survive, so an unstamped sw.js can never be shipped.
 */
export function stampSw(source: string, buildId: string): string {
  if (!isValidBuildId(buildId)) throw new Error(`Invalid build ID: ${JSON.stringify(buildId)}`);
  if (!source.includes(BUILD_ID_TOKEN)) {
    throw new Error(`sw.js does not contain the ${BUILD_ID_TOKEN} placeholder (already stamped?)`);
  }
  const stamped = source.split(BUILD_ID_TOKEN).join(buildId);
  if (stamped.includes(BUILD_ID_TOKEN)) throw new Error("sw.js still contains the build ID placeholder");
  if (!stamped.includes(`plot-passport-shell-${buildId}`) && !stamped.includes(`const BUILD_ID = "${buildId}"`)) {
    throw new Error("sw.js stamping did not take effect");
  }
  return stamped;
}
