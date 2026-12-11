import Link from "next/link";
import { helpUrl } from "@/lib/site-links";
import {
  VendorApiError,
  vendorFetch,
  type VendorDelivery,
  type VendorIdentity,
  type VendorPickup,
} from "@/lib/vendor/api";
import { CounterScreen } from "./counter-screen";

export default async function VendorPage() {
  let identity: VendorIdentity;
  try {
    identity = await vendorFetch<VendorIdentity>("/vendor/me");
  } catch (error) {
    if (error instanceof VendorApiError) {
      return <LinkProblem offline={error.status === 0} />;
    }
    throw error;
  }

  // The list is a help, not the counter's job: if it fails to load, the
  // screen still collects codes, and the timer retries it.
  const [pickups, deliveries] = await Promise.all([
    vendorFetch<VendorPickup[]>("/vendor/pickups").catch(() => []),
    vendorFetch<VendorDelivery[]>("/vendor/deliveries").catch(() => []),
  ]);

  return (
    <>
      {identity.onboardingStatus === "pending" && <WaitingForReview />}
      <CounterScreen
        businessName={identity.businessName}
        initialPickups={pickups}
        initialDeliveries={deliveries}
      />
    </>
  );
}

/**
 * Shown to a partner who signed up online until SendEbun approves them.
 * The two links are the only things they can do to move it along.
 */
function WaitingForReview() {
  return (
    <section
      role="status"
      className="mt-6 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-base text-zinc-900"
    >
      <p className="text-lg font-semibold">You&rsquo;re signed up. We&rsquo;re checking your shop.</p>
      <p className="leading-relaxed text-zinc-700">
        Your gifts go on sale once we&rsquo;ve approved you, usually within a day. Get ready now:
      </p>
      <ol className="flex flex-col gap-2">
        <li>
          <Link href="/vendor/gifts" className="font-semibold underline underline-offset-4">
            1. Add your gifts, with prices and photos
          </Link>
        </li>
        <li>
          <Link href="/vendor/shop" className="font-semibold underline underline-offset-4">
            2. Add your bank details, so we can pay you
          </Link>
        </li>
      </ol>
      <p className="text-sm text-zinc-600">
        This phone now opens your partner page. Bookmark it.{" "}
        {/* The link was also emailed, if they gave an address; otherwise ops resends it. */}
        New phone? Check the email we sent, or{" "}
        <a href={helpUrl()} className="font-medium underline underline-offset-2">
          message us on WhatsApp
        </a>
        .
      </p>
    </section>
  );
}

/**
 * Two different problems, told apart because the fixes are opposite:
 * one is "wait and try again", the other is "this link is dead, call
 * Ebun". Collapsing them would send a vendor retrying a link that will
 * never work, or phoning about a dropped connection.
 */
function LinkProblem({ offline }: { offline: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col justify-center gap-4 py-16">
      <h1 className="text-2xl font-semibold">
        {offline ? "No connection" : "This link isn't working"}
      </h1>
      <p className="text-lg leading-relaxed text-zinc-600">
        {offline
          ? "Check the phone's internet and reload this page."
          : "It may have been replaced. Ask SendEbun for a new link, then open it on this phone."}
      </p>
    </div>
  );
}
