import Link from "next/link";
import { AudienceSwitch, Wordmark } from "@/app/(consumer)/send/look";

/** The company pages' top row: the same wordmark and switch as the app, plus Sign in. */
export function FrontHeader() {
  return (
    <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between gap-4 px-5 pt-4 lg:px-10 lg:pt-6">
      <Wordmark href="/send" />
      <div className="flex items-center gap-3 lg:gap-6">
        <Link href="/business" className="font-display hidden min-h-11 content-center text-[15px] tracking-[-0.01em] whitespace-nowrap hover:underline sm:block">
          Sign in
        </Link>
        <AudienceSwitch current="business" />
      </div>
    </header>
  );
}

export const SAMPLE_GIFTS = [
  { key: "spa", name: "Spa afternoon", note: "Massage, steam and tea", image: "/company/spa.webp" },
  { key: "tray", name: "Pamper tray", note: "Bath salts, candle and towels", image: "/company/tray.webp" },
  { key: "basket", name: "Gift package", note: "Fragrance, skincare and a card", image: "/company/basket.webp" },
] as const;

/**
 * A still picture of what lands on a staff member's phone: the company's
 * message, then a choice of up to three gifts. Night theme, like the real
 * reveal page. Decorative here; /company/sample is the version you can tap.
 */
export function PhonePicture() {
  return (
    <div
      aria-hidden="true"
      className="w-[300px] rounded-[36px] px-[18px] pt-[22px] pb-5 text-white sm:w-[330px]"
      style={{ background: "#022A1B", boxShadow: "0 0 0 8px #FFFFFF, 0 30px 60px rgba(3,30,20,0.22)" }}
    >
      <p className="text-[12.5px] font-semibold" style={{ color: "#B5D3C1" }}>
        From your company
      </p>
      <p className="font-display mt-1.5 text-[24px] leading-[1.15]">Ada, thank you for this year.</p>
      <div className="mt-3.5 flex items-center gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: "rgba(255,255,255,0.08)" }}>
        <span className="flex size-8 items-center justify-center rounded-full" style={{ background: "#7EE3A0" }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#03432A">
            <path d="M8 5.5v13l10.5-6.5z" />
          </svg>
        </span>
        <span className="flex h-[18px] items-center gap-[3px]">
          {[6, 12, 16, 9, 18, 12, 7, 16, 18, 12, 8, 14, 18, 10, 6, 12].map((h, i) => (
            <i key={i} className="block w-[3px] rounded-sm" style={{ height: h, background: "#DCF0E3" }} />
          ))}
        </span>
        <span className="text-[12px] font-bold" style={{ color: "#B5D3C1" }}>
          0:31
        </span>
      </div>
      <p className="mt-4 mb-2 text-[13px] font-bold" style={{ color: "#DCF0E3" }}>
        Pick your gift
      </p>
      <div className="flex flex-col gap-2">
        {SAMPLE_GIFTS.map((g, i) => (
          <div
            key={g.key}
            className="flex items-center gap-2.5 rounded-2xl p-2"
            style={i === 0 ? { background: "#FFFFFF", color: "#03432A" } : { background: "rgba(255,255,255,0.08)" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- small static picture */}
            <img src={g.image} alt="" className="size-11 rounded-xl object-cover" />
            <span className="grow text-[14px] font-bold">{g.name}</span>
            {i === 0 && (
              <span className="flex size-[22px] items-center justify-center rounded-full" style={{ background: "#7EE3A0" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#03432A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        className="font-display mt-3.5 flex h-[46px] items-center justify-center rounded-full text-[15px]"
        style={{ background: "#F9A602", color: "#03432A" }}
      >
        Choose this gift
      </div>
    </div>
  );
}

export function ArrowRight({ color = "currentColor" }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
