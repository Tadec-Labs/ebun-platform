import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

export const metadata: Metadata = {
  title: "Become a SendEbun partner",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fafaf9",
};

/**
 * The partner front door. Light and plain like the company pages: a shop
 * owner fills this in on their phone between customers, so it reads fast
 * and asks for little.
 */
export default function PartnersLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh bg-stone-50 text-sm text-zinc-900">
      {/* Dark bar: the logo is drawn for dark surfaces. */}
      <header className="bg-zinc-950">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-3">
          <BrandLogo size="sm" href="/" />
          <nav aria-label="SendEbun" className="flex items-center gap-4 text-xs">
            <Link href="/vendor" className="text-zinc-200 underline-offset-4 hover:underline">
              Partner sign-in
            </Link>
            <Link href="/send" className="text-zinc-200 underline-offset-4 hover:underline">
              Send a gift
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-5 py-8">{children}</main>
    </div>
  );
}
