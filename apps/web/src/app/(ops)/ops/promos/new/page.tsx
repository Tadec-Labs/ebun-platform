import Link from "next/link";
import { PageHeader } from "@/components/ops/ui";
import { formatNaira } from "@/lib/format-money";
import { opsFetch } from "@/lib/ops/api";
import type { GiftTemplate } from "@/lib/ops/types";
import { NewPromoForm } from "./new-promo-form";

/**
 * A promo gives one voucher gift away, funded by the partner who sells
 * it. Only voucher gifts with an approved partner can be picked: that
 * partner redeems the codes on their counter link.
 */
export default async function NewPromoPage() {
  const gifts = await opsFetch<GiftTemplate[]>("/ops/gifts");
  const offers = gifts
    .filter((gift) => gift.deliveryType === "digital_voucher")
    .flatMap((gift) =>
      gift.sellers
        .filter((seller) => seller.approved && seller.vendorActive)
        .map((seller) => ({
          value: `${gift.id}:${seller.vendorId}`,
          label: `${gift.name} (${formatNaira(gift.basePrice)}) · ${seller.vendorName}`,
          sponsor: seller.vendorName,
        })),
    )
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <>
      <Link href="/ops/promos" className="mb-3 inline-block text-zinc-600 hover:text-zinc-900">
        ← Promos
      </Link>
      <PageHeader
        title="New promo"
        description="A partner gives a voucher away. Visitors claim it with their WhatsApp number from the link's QR code."
      />
      <NewPromoForm offers={offers} />
    </>
  );
}
