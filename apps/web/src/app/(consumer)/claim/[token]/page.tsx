import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPromo } from "@/lib/claim/api";
import { formatNaira } from "@/lib/format-money";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = {
  title: "A gift for you · SendEbun",
  robots: { index: false, follow: false },
};

/**
 * Where the stand's QR code lands. One screen: what the gift is, then
 * name, number, consent, claim. The claim takes the visitor straight to
 * their own reveal, so the product they meet is the real one.
 */
export default async function ClaimPage({ params }: PageProps<"/claim/[token]">) {
  const { token } = await params;
  const result = await getPromo(token);

  if (result.kind === "not_found") notFound();
  if (result.kind === "error") {
    return (
      <Shell>
        <p className="font-display text-2xl" style={{ color: "var(--cream)" }}>
          We couldn&rsquo;t open this just now.
        </p>
        <p className="text-sm" style={{ color: "var(--cream-dim)" }}>
          Refresh the page in a moment.
        </p>
      </Shell>
    );
  }

  const { promo } = result;
  const from = promo.sponsorName ? ` from ${promo.sponsorName}` : "";

  return (
    <Shell>
      <div className="flex flex-col items-center gap-3">
        {promo.imageUrl && (
          // A plain img: partner photos live on R2 and aren't configured for next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={promo.imageUrl} alt="" className="h-28 w-28 rounded-3xl object-cover" />
        )}
        <h1 className="font-display text-[34px] leading-tight" style={{ color: "var(--cream)" }}>
          A gift{from}, for you.
        </h1>
        <p className="text-base" style={{ color: "var(--cream-dim)" }}>
          {/* "₦2,000 off" already says its value; don't say it twice. */}
          {promo.giftName.includes(formatNaira(promo.giftValue))
            ? promo.giftName
            : `${promo.giftName} · ${formatNaira(promo.giftValue)}`}
        </p>
        {promo.useAt && (
          // Said before claiming, so nobody claims a gift they can't use.
          <p className="text-sm" style={{ color: "var(--cream-dim)" }}>
            {promo.useAt}
          </p>
        )}
      </div>

      {!promo.open ? (
        <p className="text-base" style={{ color: "var(--cream)" }}>
          This giveaway has ended. Thank you for stopping by!
        </p>
      ) : promo.seatsLeft <= 0 ? (
        <p className="text-base" style={{ color: "var(--cream)" }}>
          All the gifts have been claimed. Thank you for stopping by!
        </p>
      ) : (
        <ClaimForm token={token} />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-8 px-7 py-10 text-center">
      {children}
    </div>
  );
}
