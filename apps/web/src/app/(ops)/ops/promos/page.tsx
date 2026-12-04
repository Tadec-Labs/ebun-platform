import type { Metadata } from "next";
import { ButtonLink, Card, EmptyState, PageHeader, Pill } from "@/components/ops/ui";
import { formatNaira } from "@/lib/format-money";
import { opsFetch } from "@/lib/ops/api";
import type { OpsPromo } from "@/lib/ops/types";
import { PromoControls } from "./promo-controls";

export const metadata: Metadata = { title: "Promos" };

/**
 * Giveaways a partner funds, claimed with a WhatsApp number from a QR
 * code (the Demo Day stand). Live counts: how many claimed and used.
 */
export default async function PromosPage() {
  const promos = await opsFetch<OpsPromo[]>("/ops/promos");

  return (
    <>
      <PageHeader
        title="Promos"
        description="A partner gives vouchers away. People claim one each with their WhatsApp number."
        actions={<ButtonLink href="/ops/promos/new">New promo</ButtonLink>}
      />
      {promos.length === 0 ? (
        <EmptyState
          title="No promos yet"
          body="Start one with a partner's voucher gift, then print its link as a QR code for the stand."
          action={<ButtonLink href="/ops/promos/new">New promo</ButtonLink>}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {promos.map((promo) => (
            <Card key={promo.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-zinc-900">{promo.title}</p>
                  <p className="text-zinc-500">
                    {promo.giftName} ({formatNaira(promo.giftValue)}) · {promo.sponsorName ?? "Partner"}
                  </p>
                </div>
                <Pill tone={promo.status === "open" ? "green" : "grey"}>
                  {promo.status === "open" ? "Open" : "Closed"}
                </Pill>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 tabular-nums">
                <div>
                  <dt className="text-xs text-zinc-500">Claimed</dt>
                  <dd className="text-lg font-medium">
                    {promo.claimed} / {promo.seats}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Used</dt>
                  <dd className="text-lg font-medium">{promo.redeemed}</dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Closes</dt>
                  <dd className="text-sm">
                    {new Date(promo.closesAt).toLocaleString("en-NG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Africa/Lagos",
                    })}
                  </dd>
                </div>
              </dl>
              <PromoControls id={promo.id} claimUrl={promo.claimUrl} open={promo.status === "open"} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
