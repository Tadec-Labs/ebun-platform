import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { corporateSelfServeEnabled } from "@/lib/feature-flags";
import { ArrowRight, FrontHeader, PhonePicture } from "../front";
import { StartForm } from "./start-form";

export const metadata: Metadata = {
  title: "Gifts for your team, clients or customers — SendEbun for companies",
  description:
    "One message from you, up to three real gifts, and each person picks theirs on WhatsApp. You pay once. Try the sample on your phone first.",
  // The one public page under /company: unlike the private links, this
  // should be found.
  robots: { index: true, follow: true },
};

const STEPS = [
  { title: "Add your people", text: "Paste names and WhatsApp numbers, or upload a list. Each person gets their own link.", tint: "#FFF0C2" },
  { title: "Record one message", text: "Voice, video or written, from you or your CEO. Everyone hears it as they open.", tint: "#E4DBFB" },
  { title: "Offer up to three gifts", text: "Spa afternoons, pamper trays, gift packages. Each person picks the one they want.", tint: "#DDF3E2" },
];

/**
 * The public front door for companies ("Try it as your team will",
 * chosen 14 Dec 2026). It leads with what lands on a staff member's
 * phone, offers a sample to open on your own phone (/company/sample,
 * nothing charged), then the sign-up form. Everything after the form is
 * the existing private-link portal; this page only gets the link to them.
 */
export default function CompanyStartPage() {
  if (!corporateSelfServeEnabled()) notFound();

  return (
    <>
      <FrontHeader />

      <main className="mx-auto w-full max-w-[1240px] px-5 pt-8 pb-16 lg:px-10 lg:pt-12 lg:pb-24">
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <section aria-labelledby="company-heading">
            <p className="font-display text-[13px] tracking-[0.08em] uppercase" style={{ color: "#1F6B48" }}>
              For companies
            </p>
            <h1 id="company-heading" className="font-display mt-3 text-[44px] leading-[1.05] lg:text-[62px]">
              See it the way your <em>team</em> will.
            </h1>
            <p className="mt-4 max-w-[520px] text-[17px] leading-[1.55] lg:text-[19px]" style={{ color: "#2E5A47" }}>
              This is what lands on their WhatsApp: your message, then a choice of real gifts near them. Try the
              sample, then start yours.
            </p>

            <SampleCard />

            <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
              <a
                href="#start"
                className="font-display inline-flex h-14 items-center gap-2 rounded-full px-7 text-[16px] tracking-[-0.01em] text-white"
                style={{ background: "#03432A" }}
              >
                Start your company&rsquo;s gifts
                <ArrowRight />
              </a>
              <span className="text-[14px] font-medium" style={{ color: "#5A7A6C" }}>
                No account or password
              </span>
            </div>
          </section>

          <div className="relative flex justify-center py-6" aria-hidden="true">
            <span className="absolute top-2 left-[6%] size-[280px] -rotate-6 rounded-[44px]" style={{ background: "#DDF3E2" }} />
            <span className="absolute right-[4%] bottom-0 size-[260px] rotate-6 rounded-[44px]" style={{ background: "#FBD9E1" }} />
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative sticker */}
            <img src="/partners/cut-basket.webp" alt="" className="absolute top-0 right-[2%] hidden h-[140px] w-auto rotate-6 sm:block" />
            <div className="relative">
              <PhonePicture />
            </div>
          </div>
        </div>

        <ol className="mt-16 grid gap-8 border-t-[1.5px] pt-10 md:grid-cols-3 md:gap-7" style={{ borderColor: "#DCE5DE" }}>
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span
                className="font-display inline-flex size-10 items-center justify-center rounded-full text-[17px]"
                style={{ background: step.tint }}
              >
                {i + 1}
              </span>
              <p className="font-display mt-3.5 text-[20px] leading-[1.25] tracking-[-0.02em]">{step.title}</p>
              <p className="mt-1.5 text-[15.5px] leading-[1.45]" style={{ color: "#2E5A47" }}>
                {step.text}
              </p>
            </li>
          ))}
        </ol>

        <section id="start" aria-labelledby="start-heading" className="mt-20 grid scroll-mt-8 items-start gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="lg:pt-6">
            <h2 id="start-heading" className="font-display text-[38px] leading-[1.08] lg:text-[48px]">
              Ready when you are.
            </h2>
            <p className="mt-3.5 max-w-[460px] text-[17px] leading-[1.55]" style={{ color: "#2E5A47" }}>
              Tell us who you are and we&rsquo;ll email you a private link. Set up your list, message and gifts in your
              own time.
            </p>
            <p className="mt-6 text-[15px]" style={{ color: "#2E5A47" }}>
              Questions first?{" "}
              <a href="mailto:hello@ebun.com.ng" className="font-bold underline underline-offset-4">
                hello@ebun.com.ng
              </a>
            </p>
          </div>
          <StartForm />
        </section>
      </main>
    </>
  );
}

/**
 * The sample: a QR code on a laptop (scan it, and the sample opens on the
 * phone, as it would for staff); a plain button on a phone, where a QR
 * code would be pointless.
 */
function SampleCard() {
  return (
    <div
      className="mt-7 flex max-w-[540px] items-center gap-5 rounded-[26px] bg-white p-5"
      style={{ boxShadow: "0 0 0 1.5px #DCE5DE, 0 20px 50px rgba(3,30,20,0.06)" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static QR code for /company/sample */}
      <img
        src="/company/sample-qr.svg"
        alt="QR code: scan to open the sample gift on your phone"
        width={124}
        height={124}
        className="hidden size-[124px] shrink-0 md:block"
      />
      <div className="flex flex-col gap-2">
        <p className="font-display text-[19px] leading-[1.2] tracking-[-0.02em]">Open the sample on your phone</p>
        <p className="text-[14.5px] leading-[1.4]" style={{ color: "#5A7A6C" }}>
          <span className="hidden md:inline">Scan with your camera. </span>It opens like a real gift: your choice, your
          code. Nothing is charged.
        </p>
        <Link
          href="/company/sample"
          className="font-display mt-1 inline-flex h-11 items-center self-start rounded-full px-[18px] text-[14px] tracking-[-0.01em]"
          style={{ boxShadow: "inset 0 0 0 2px #03432A" }}
        >
          <span className="md:hidden">Open the sample</span>
          <span className="hidden md:inline">Open it here instead</span>
        </Link>
      </div>
    </div>
  );
}
