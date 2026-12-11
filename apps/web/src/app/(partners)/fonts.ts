import localFont from "next/font/local";

/*
 * The landing page's faces, self-hosted (all OFL) so the partner sign-up
 * looks like the site the business just came from, and the build never
 * depends on reaching Google Fonts.
 */

/** Headlines. */
export const jakarta = localFont({
  src: [{ path: "./fonts/plus-jakarta-sans-800.woff2", weight: "800", style: "normal" }],
  variable: "--font-jakarta",
  display: "swap",
});

/** The one hand-written word. */
export const yellowtail = localFont({
  src: [{ path: "./fonts/yellowtail-400.woff2", weight: "400", style: "normal" }],
  variable: "--font-yellowtail",
  display: "swap",
});

/** Everything else. */
export const figtree = localFont({
  src: [{ path: "./fonts/figtree-wght.woff2", weight: "300 900", style: "normal" }],
  variable: "--font-figtree",
  display: "swap",
});
