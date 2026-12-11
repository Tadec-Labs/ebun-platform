import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GIFT_CATEGORIES, GIFT_CATEGORY_LABEL } from "@ebun/types";
import { getCities } from "@/lib/cities/cities";
import { partnerSelfServeEnabled } from "@/lib/feature-flags";
import { becomePartnerUrl } from "@/lib/site-links";
import { JoinForm } from "./join-form";

export const metadata: Metadata = {
  title: "Become a SendEbun partner: sell your gifts to people sending love",
  description:
    "Restaurants, bakeries, spas, florists and gift shops: sign up in two minutes. Sell at your normal price, hand over the gift when the code is shown, and get paid to your bank.",
  robots: { index: true, follow: true },
};

/**
 * The public front door for partners. Everything after the form is the
 * existing partner portal: the signup hands back their private link and
 * the browser goes straight there, so they add items, photos and bank
 * details while they still have the page open.
 */
export default async function PartnerJoinPage() {
  if (!partnerSelfServeEnabled()) notFound();

  const cities = await getCities();
  // 'utility' is the airtime and data path, not something a shop sells.
  const categories = GIFT_CATEGORIES.filter((c) => c !== "utility").map((value) => ({
    value,
    label: GIFT_CATEGORY_LABEL[value],
  }));

  return (
    <div className="grid gap-8 md:grid-cols-[1.1fr_1fr] md:items-start">
      <section className="flex flex-col gap-5">
        <p className="text-xs font-medium tracking-widest text-amber-700 uppercase">For businesses</p>
        <h1 className="text-3xl leading-tight font-semibold text-zinc-900">
          Get new customers through people sending gifts.
        </h1>
        <p className="text-base leading-relaxed text-zinc-600">
          Someone in Lagos or London buys a gift from your shop for a person near you. They show a code at your
          counter, you hand it over, and we pay you.
        </p>
        <ul className="flex flex-col gap-3 text-zinc-700">
          <Point title="Your normal price">No markup and no discount. SendEbun keeps a 10% commission.</Point>
          <Point title="Paid to your bank">Your share is sent to the account you add.</Point>
          <Point title="Nothing to install">Your partner page works on any phone. Scan or type the code, done.</Point>
          <Point title="You stay in charge">Add your own gifts, prices and photos, and pause any time.</Point>
        </ul>
        <p className="text-sm text-zinc-500">
          Rather talk first?{" "}
          <a
            href={becomePartnerUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-zinc-900 underline underline-offset-2"
          >
            Message us on WhatsApp
          </a>
        </p>
      </section>

      <JoinForm cities={cities ?? []} categories={categories} fallbackUrl={becomePartnerUrl()} />
    </div>
  );
}

function Point({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-amber-500" />
      <span>
        <span className="font-medium text-zinc-900">{title}.</span> {children}
      </span>
    </li>
  );
}
