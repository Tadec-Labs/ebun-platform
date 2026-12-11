import Link from "next/link";
import { helpUrl } from "@/lib/site-links";
import {
  VendorApiError,
  vendorFetch,
  type VendorDelivery,
  type VendorIdentity,
  type VendorOffering,
  type VendorPickup,
  type VendorProfile,
} from "@/lib/vendor/api";
import { formatNaira } from "@/lib/format-money";
import { CounterScreen } from "./counter-screen";
import { VendorNav } from "./vendor-nav";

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
  const pending = identity.onboardingStatus === "pending";
  const [pickups, deliveries, profile, offerings] = await Promise.all([
    vendorFetch<VendorPickup[]>("/vendor/pickups").catch(() => []),
    vendorFetch<VendorDelivery[]>("/vendor/deliveries").catch(() => []),
    // Only a partner still being set up sees the checklist. A failed read
    // shows the step as to-do, which only costs them a tap.
    pending
      ? vendorFetch<VendorProfile>("/vendor/profile").catch(() => null)
      : Promise.resolve(null),
    pending
      ? vendorFetch<VendorOffering[]>("/vendor/offerings").catch(() => [])
      : Promise.resolve([]),
  ]);
  const setup = {
    ownerName: profile?.ownerName ?? identity.businessName,
    profile,
    offerings,
  };

  return (
    <>
      {/* A partner still being set up has no orders yet: their checklist is the whole page. */}
      {pending ? (
        <>
          <YoureIn
            ownerName={setup.ownerName}
            offerings={setup.offerings}
            profile={setup.profile}
          />
          <VendorNav current="/vendor" />
        </>
      ) : (
        <CounterScreen
          businessName={identity.businessName}
          initialPickups={pickups}
          initialDeliveries={deliveries}
        />
      )}
    </>
  );
}

/**
 * "You're in": what a partner who signed up online sees until SendEbun
 * approves them. Ops can approve only once the address and bank details
 * are in, so those are the two things this asks for, one tap each.
 */
function YoureIn({
  ownerName,
  offerings,
  profile,
}: {
  ownerName: string;
  offerings: VendorOffering[];
  profile: VendorProfile | null;
}) {
  const first = ownerName.trim().split(/\s+/)[0] || ownerName;
  const gift = offerings[0];
  const steps = [
    {
      done: offerings.length > 0,
      title: "Your first gift",
      detail: gift
        ? `${gift.name} · ${formatNaira(gift.inStorePrice)}`
        : "What people can send from your shop",
      href: "/vendor/gifts",
      action: "Add gift",
    },
    {
      done: Boolean(profile?.pickupAddress),
      title: "Where customers collect",
      detail: profile?.pickupAddress ?? "Your shop's address",
      href: "/vendor/shop#collect",
      action: "Add",
    },
    {
      done: Boolean(profile?.bank),
      title: "Where we pay you",
      detail: profile?.bank
        ? `${profile.bank.bankName ?? "Bank"} ·· ${profile.bank.accountLast4}`
        : "Your bank account",
      href: "/vendor/shop#bank",
      action: "Add bank",
    },
  ];
  const done = steps.filter((s) => s.done).length;
  const ready = done === steps.length;

  return (
    <section
      className="mt-6 flex flex-col gap-5 text-[#03432A]"
      aria-labelledby="youre-in"
    >
      <div className="flex flex-col gap-2">
        <h1
          id="youre-in"
          className="text-[30px] leading-[1.1] font-extrabold tracking-tight"
        >
          You&rsquo;re in, {first}.
        </h1>
        <p className="text-base leading-relaxed text-[#4D6E60]">
          {ready
            ? "All set. Your shop is with us for a quick check."
            : `${steps.length - done === 1 ? "One quick thing" : `${steps.length - done} quick things`} and your gift can go on sale.`}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div
          className="h-2 overflow-hidden rounded-full bg-[#E6EDE7]"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          <div
            className="h-full rounded-full bg-[#7EE3A0]"
            style={{ width: `${(done / steps.length) * 100}%` }}
          />
        </div>
        <span className="text-sm text-[#5A7A6C]">
          {done} of {steps.length} done
        </span>
      </div>

      <ul className="flex flex-col rounded-[22px] border-[1.5px] border-[#EEF2EE] bg-white px-4">
        {steps.map((s) => (
          <li
            key={s.title}
            className="flex items-center gap-3.5 border-b-[1.5px] border-[#EEF2EE] py-4 last:border-b-0"
          >
            <span
              aria-hidden
              className={`flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full ${
                s.done
                  ? "bg-[#7EE3A0]"
                  : "border-2 border-dashed border-[#A9C2B3]"
              }`}
            >
              {s.done && (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#03432A"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-bold">
                {s.title}
                <span className="sr-only">
                  {s.done ? " (done)" : " (to do)"}
                </span>
              </span>
              <span className="truncate text-sm text-[#5A7A6C]">
                {s.detail}
              </span>
            </span>
            {!s.done && (
              <Link
                href={s.href}
                className="flex h-11 flex-none items-center rounded-full border-[1.5px] border-[#03432A] px-4 text-sm font-bold hover:bg-[#F1F7F2]"
              >
                {s.action}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <p
        className={`rounded-[18px] p-4 text-sm leading-relaxed ${ready ? "bg-[#DDF3E2]" : "bg-[#FFF4D6]"}`}
      >
        {ready
          ? "We'll check your shop, usually within a day, and message you on WhatsApp when your gift is live."
          : "You can close this and come back: this phone opens your partner page. Bookmark it."}{" "}
        New phone?{" "}
        <a
          href={helpUrl()}
          className="font-semibold underline underline-offset-2"
        >
          Message us on WhatsApp
        </a>{" "}
        for your link.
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
