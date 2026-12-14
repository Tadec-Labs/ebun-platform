import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { figtree, jakarta, yellowtail } from "@/app/(partners)/fonts";
import { Wordmark } from "@/app/(consumer)/send/look";
import "@/styles/ebun-paper-page.css";

export const metadata: Metadata = {
  title: "Your SendEbun campaign",
  // A private, per-company tool
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

/**
 * The company's workspace, in the app's "Same Paper" look (14 Dec 2026):
 * cream page, white top bar, the same wordmark as the app and the
 * company front door, so the emailed link feels like the same product.
 * An HR manager fills this in at a desk, often with a spreadsheet open
 * beside it, and reads a report from it later.
 *
 * Each page sets its own width: the campaign setup uses the whole screen
 * (steps, the step, and a preview), the rest stay narrow.
 */
export default function CompanyLayout({ children }: LayoutProps<"/">) {
  return (
    <div className={`ebun-paper-page min-h-dvh text-sm ${jakarta.variable} ${figtree.variable} ${yellowtail.variable}`}>
      <header className="border-b-[1.5px] border-[#DCE5DE] bg-white">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-3 lg:px-10">
          {/* To the front door. Safe to leave: the company's link lives in a cookie, so /company brings them straight back. */}
          <Wordmark href="/" />
          <nav aria-label="SendEbun" className="flex items-center gap-5 text-[14px] font-bold">
            <Link href="/business" className="min-h-11 content-center underline-offset-4 hover:underline">
              Company account
            </Link>
            <Link href="/send" className="hidden min-h-11 content-center underline-offset-4 hover:underline sm:block">
              Send a personal gift
            </Link>
          </nav>
        </div>
      </header>
      <main className="w-full px-5 py-8 lg:px-10">{children}</main>
    </div>
  );
}
