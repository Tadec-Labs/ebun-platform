import type { Metadata, Viewport } from "next";
import { figtree, jakarta, yellowtail } from "./fonts";

export const metadata: Metadata = {
  title: "Become a SendEbun partner",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FCFAF4",
};

/**
 * The partner front door, in the landing page's look: cream, deep green,
 * one accent. Quiet on purpose. A shop owner fills this in on their phone
 * between customers, so each screen has one headline and one action.
 */
export default function PartnersLayout({ children }: LayoutProps<"/">) {
  return (
    <div
      className={`${jakarta.variable} ${yellowtail.variable} ${figtree.variable} min-h-dvh bg-[#FCFAF4] text-[#03432A] antialiased [font-family:var(--font-figtree),system-ui,sans-serif]`}
    >
      <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-6 pt-5 pb-6">{children}</main>
    </div>
  );
}
