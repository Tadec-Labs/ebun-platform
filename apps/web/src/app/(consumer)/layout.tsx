import type { Viewport } from "next";
import localFont from "next/font/local";
import "@/styles/ebun-consumer-theme.css";

/*
 * The brand fonts ship inside the repo (./fonts) rather than through
 * next/font/google. That loader downloads from Google at build time,
 * and on 24 Nov 2026 Google's response started failing every
 * production build. Local files remove the network from the build.
 *
 * Headings are Baloo 2 (rounded, chunky, warm), body is DM Sans.
 * Baloo 2 is the official variable font (OFL, licence beside the
 * files) in its three published Latin cuts: latin, latin-ext (has ₦
 * and ṣ) and vietnamese (has ẹ and ọ, so Yoruba names like Ọlá render
 * in the heading face). next/font gives each cut its own family name,
 * so they're chained in the font-family list (see the theme's
 * .font-display): the browser takes each character from the first cut
 * that has it, and only downloads the extra cuts when a page needs them.
 */
const balooLatin = localFont({
  src: "./fonts/baloo-2-latin.woff2",
  weight: "400 800",
  variable: "--font-baloo",
  display: "swap",
});

const balooLatinExt = localFont({
  src: "./fonts/baloo-2-latin-ext.woff2",
  weight: "400 800",
  variable: "--font-baloo-ext",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});

const balooVietnamese = localFont({
  src: "./fonts/baloo-2-vietnamese.woff2",
  weight: "400 800",
  variable: "--font-baloo-vi",
  display: "swap",
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB",
    },
  ],
});

const dmSans = localFont({
  src: "./fonts/dm-sans.woff2",
  weight: "100 1000",
  variable: "--font-dm-sans",
  display: "swap",
});

// Overrides the root layout's viewport for every route in this group.
// These are phone-shaped experiences reached from a WhatsApp link (or,
// for /send, used from any phone), so they need safe-area awareness
// the marketing/app shell doesn't.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#022A1B",
};

export default function ConsumerLayout({ children }: LayoutProps<"/">) {
  return (
    <div className={`ebun-consumer-theme ${balooLatin.variable} ${balooLatinExt.variable} ${balooVietnamese.variable} ${dmSans.variable}`}>
      {children}
    </div>
  );
}
