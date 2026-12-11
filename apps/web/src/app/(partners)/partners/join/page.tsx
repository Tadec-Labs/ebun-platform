import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCities } from "@/lib/cities/cities";
import { partnerSelfServeEnabled } from "@/lib/feature-flags";
import { becomePartnerUrl } from "@/lib/site-links";
import { JoinFlow } from "./join-flow";

export const metadata: Metadata = {
  title: "Become a SendEbun partner: offer your experiences and packages as gifts",
  description:
    "Experiences, pampering, gift packages, flowers and keepsakes: list what you offer as a gift in two minutes. Sell at your normal price and get paid to your bank after each gift.",
  robots: { index: true, follow: true },
};

/**
 * The partner sign-up: two screens, then their own partner page.
 *
 *   1  Your gift   what they'd sell, its price, and what they get
 *   2  Claim it    business name, their name, WhatsApp
 *   →  /vendor     "You're in": address and bank as a short checklist
 *
 * Money before paperwork, on purpose: the first thing a business sees is
 * their own gift and what it earns them.
 */
export default async function PartnerJoinPage() {
  if (!partnerSelfServeEnabled()) notFound();

  // City is asked only when there's a choice to make; with one live city
  // the API places the shop there.
  const cities = (await getCities()) ?? [];

  return <JoinFlow cities={cities} fallbackUrl={becomePartnerUrl()} />;
}
