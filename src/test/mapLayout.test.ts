import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createMapModule, COOPERATIVE_LABEL, LEGEND_LOSS_TEXT, LEGEND_SOURCE_TEXT } from "../mapModule";

const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/ui.css"), "utf8");

describe("map declutter layout", () => {
  beforeEach(() => {
    document.body.innerHTML = html.slice(html.indexOf("<main"), html.indexOf("</main>") + 7);
  });

  it("puts the start hint in the panel, not on the map", () => {
    expect(document.querySelector(".panel #map-hint")).not.toBeNull();
    expect(document.querySelector(".map-wrap #map-hint")).toBeNull();
  });

  it("has one top strip with the full co-op label and the offline status, plus a hidden drawing strip", () => {
    const top = document.getElementById("map-top")!;
    expect(top.querySelector(".cooperative-label")!.textContent).toBe(COOPERATIVE_LABEL);
    expect(top.querySelector("#tiles-status")).not.toBeNull();
    expect(document.getElementById("draw-strip")!.classList.contains("hidden")).toBe(true);
  });

  it("keeps the data-source sentence in the panel", () => {
    expect(document.querySelector(".panel #data-source")!.textContent).toBe(LEGEND_SOURCE_TEXT);
  });

  it("builds one bottom strip with legend, scale and attribution; draw works without the toolbar button", () => {
    const m = createMapModule();
    m.init("map");
    const bottom = document.getElementById("map-bottom")!;
    expect(bottom.querySelector(".map-legend")!.textContent).toContain(LEGEND_LOSS_TEXT);
    expect(bottom.querySelector(".leaflet-control-scale")).not.toBeNull();
    expect(bottom.querySelector(".leaflet-control-attribution")).not.toBeNull();
    // the polygon toolbar section is hidden by CSS, so startDraw must not click it
    expect(css).toMatch(/\.leaflet-draw-section:first-child\s*\{\s*display:\s*none/);
    const states: boolean[] = [];
    m.onDrawStateChange((d) => states.push(d));
    m.startDraw();
    expect(states).toEqual([true]);
    expect(document.querySelectorAll(".leaflet-draw-edit-edit, .leaflet-draw-edit-remove").length).toBe(2);
  });
});
