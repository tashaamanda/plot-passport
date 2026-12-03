import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { execSync } from "child_process";
import { stampSw } from "./src/buildId";

/**
 * CI (GITHUB_SHA): first 12 hex chars of the commit, deterministic.
 * Local: short git HEAD plus a base-36 timestamp, so rebuilding a dirty tree at the
 * same HEAD still changes sw.js. Without git: the timestamp alone.
 */
function resolveBuildId(): string {
  const sha = process.env.GITHUB_SHA?.trim().slice(0, 12);
  if (sha) return sha;
  const stamp = Date.now().toString(36);
  try {
    const head = execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    return head ? `${head}-${stamp}` : stamp;
  } catch {
    return stamp;
  }
}

/**
 * Writes the build ID into <outDir>/sw.js (the copy of public/sw.js) once the
 * bundle and public/ copy are finished, so sw.js bytes change on every deploy.
 * Throws if the stamp does not take effect, failing the build.
 */
function stampServiceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "plot-passport-stamp-sw",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const file = resolve(outDir, "sw.js");
      if (!existsSync(file)) throw new Error(`stampServiceWorker: ${file} not found`);
      const id = resolveBuildId();
      writeFileSync(file, stampSw(readFileSync(file, "utf8"), id));
      console.log(`[stamp-sw] sw.js stamped with build ID ${id}`);
    },
  };
}

/**
 * Emits `precache-manifest.json` listing every built file (HTML, JS chunks
 * including lazily loaded geotiff decoders, CSS, SVG, woff2 fonts) so public/sw.js can
 * precache the full app shell for a cold offline launch.
 */
function precacheManifest(base: string): Plugin {
  return {
    name: "plot-passport-precache-manifest",
    generateBundle(_options, bundle) {
      const urls = new Set<string>([base, `${base}index.html`, `${base}verify.html`]);
      for (const fileName of Object.keys(bundle)) {
        if (/\.(js|css|svg|html|woff2)$/.test(fileName)) urls.add(`${base}${fileName}`);
      }
      // Sample passports in public/demo are copied as-is, so they are not in the bundle.
      const demoDir = resolve(__dirname, "public/demo");
      if (existsSync(demoDir)) {
        for (const f of readdirSync(demoDir)) if (f.endsWith(".json")) urls.add(`${base}demo/${f}`);
      }
      this.emitFile({
        type: "asset",
        fileName: "precache-manifest.json",
        source: JSON.stringify([...urls].sort(), null, 2),
      });
    },
  };
}

/**
 * Base path. Production builds default to the GitHub Pages sub-path, so a plain
 * `npm run build` is Pages-ready; dev serves at "/". Set VITE_BASE=/ for a
 * root-served build (e.g. LAN/mkcert testing of dist/).
 */
export default defineConfig(({ command }) => {
  const base = process.env.VITE_BASE ?? (command === "build" ? "/plot-passport/" : "/");
  return {
    base,
    plugins: [precacheManifest(base), stampServiceWorker()],
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, "index.html"),
          verify: resolve(__dirname, "verify.html"),
        },
      },
    },
  };
});
