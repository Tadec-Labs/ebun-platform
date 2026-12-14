import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { corporateSelfServeEnabled } from "@/lib/feature-flags";
import { SampleExperience } from "./sample-experience";

export const metadata: Metadata = {
  title: "A sample company gift — SendEbun",
  description: "What your team sees when you send them a gift with SendEbun. A sample: nothing is charged.",
  robots: { index: false, follow: false },
};

/**
 * The "try it on yourself" sample behind the QR code on /company/start.
 * Entirely static: no order, no API call, nothing charged, nothing to
 * redeem. It shows what a staff member's gift looks like, start to end.
 */
export default function CompanySamplePage() {
  if (!corporateSelfServeEnabled()) notFound();
  return <SampleExperience />;
}
