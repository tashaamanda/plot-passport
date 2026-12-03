import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";
import { existsSync, readdirSync } from "fs";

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
    plugins: [precacheManifest(base)],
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
