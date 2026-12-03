// src/config/demoLocations.ts
// Real coordinates inside the Kintamani coverage area, used for the "Demo locations"
// shortcuts. Plots drawn here are still demo plots of the fictional cooperative.
export interface DemoLocation {
  id: "loss" | "intact";
  label: string;
  lat: number;
  lng: number;
}

export const DEMO_LOCATIONS: readonly [DemoLocation, DemoLocation] = [
  { id: "loss", label: "Plot near forest loss", lat: -8.271, lng: 115.2 },
  { id: "intact", label: "Plot in intact forest", lat: -8.18, lng: 115.334 },
];

/** Zoom used when jumping to a demo location (farm scale). */
export const DEMO_ZOOM = 17;
