/**
 * src/headerScroll.ts — toggles `is-scrolled` on <html> once the page has
 * scrolled, so the pinned mobile header can show its hairline bottom border.
 * Style only: no effect on any data or signing path.
 */
export function initHeaderScroll(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const root = document.documentElement;
  const update = (): void => {
    root.classList.toggle("is-scrolled", (window.scrollY || root.scrollTop) > 0);
  };
  window.addEventListener("scroll", update, { passive: true });
  update();
}
