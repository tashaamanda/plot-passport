import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";

/**
 * Emits `precache-manifest.json` listing every built file (HTML, JS chunks
 * including lazily loaded geotiff decoders, CSS, SVG, woff2 fonts) so public/sw.js can
 * precache the full app shell for a cold offline launch.
 */
function precacheManifest(): Plugin {
  return {
    name: "plot-passport-precache-manifest",
    generateBundle(_options, bundle) {
      const urls = new Set<string>(["/", "/index.html", "/verify.html"]);
      for (const fileName of Object.keys(bundle)) {
        if (/\.(js|css|svg|html|woff2)$/.test(fileName)) urls.add(`/${fileName}`);
      }
      this.emitFile({
        type: "asset",
        fileName: "precache-manifest.json",
        source: JSON.stringify([...urls].sort(), null, 2),
      });
    },
  };
}

export default defineConfig({
  plugins: [precacheManifest()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        verify: resolve(__dirname, "verify.html"),
      },
    },
  },
});
