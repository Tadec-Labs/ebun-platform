import type { Viewport } from "next";
import { figtree, jakarta, yellowtail } from "@/app/(partners)/fonts";

/*
 * The send flow in the website's look ("Same Paper", chosen 14 Dec 2026):
 * cream paper, deep forest type, one forest button per screen, pastel
 * tiles. The same faces and colours as www.ebun.com.ng and /partners/join,
 * so moving from the site into the app no longer feels like a different
 * product.
 *
 * Scoped to /send (and its confirmation) on purpose. The reveal, events
 * and group pages still use the night theme; .ebun-paper re-points the
 * consumer theme's colour roles inside this subtree only (see
 * ebun-consumer-theme.css), so those pages are untouched.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FCFAF4",
};

export default function SendLayout({ children }: { children: React.ReactNode }) {
  // The consumer theme pads for the notch and the home bar on its night
  // background; this bleeds back through that padding so the cream runs
  // to the very edges on phones, on every /send screen.
  return (
    <div
      className={`ebun-paper min-h-dvh ${jakarta.variable} ${figtree.variable} ${yellowtail.variable}`}
      style={{
        marginTop: "calc(-1 * env(safe-area-inset-top, 0px))",
        paddingTop: "env(safe-area-inset-top, 0px)",
        marginBottom: "calc(-1 * env(safe-area-inset-bottom, 0px))",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {children}
    </div>
  );
}
