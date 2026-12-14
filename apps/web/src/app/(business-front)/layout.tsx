import type { Viewport } from "next";
import { figtree, jakarta, yellowtail } from "@/app/(partners)/fonts";
import "@/styles/ebun-paper-page.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FCFAF4",
};

/*
 * The public company pages (/company/start and /company/sample) in the
 * app's "Same Paper" look, so "For business" from the app no longer feels
 * like another website. Kept out of the (company) group on purpose: that
 * layout is the private campaign workspace, which keeps its plain look.
 */
export default function BusinessFrontLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`ebun-paper-page min-h-dvh ${jakarta.variable} ${figtree.variable} ${yellowtail.variable}`}>
      {children}
    </div>
  );
}
