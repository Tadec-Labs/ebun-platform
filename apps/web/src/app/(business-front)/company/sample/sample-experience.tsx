"use client";

import Link from "next/link";
import { useState } from "react";
import { SAMPLE_GIFTS } from "../front";

const NIGHT = "#022A1B";
const SOFT = "#B5D3C1";
const MINT = "#7EE3A0";
const AMBER = "#F9A602";

/**
 * A company gift as a staff member meets it, night theme like the real
 * reveal page: the company's message, a choice of up to three gifts, then
 * the screen with their own code. Labelled as a sample throughout.
 */
export function SampleExperience() {
  const [picked, setPicked] = useState<string>(SAMPLE_GIFTS[0].key);
  const [chosen, setChosen] = useState(false);
  const gift = SAMPLE_GIFTS.find((g) => g.key === picked) ?? SAMPLE_GIFTS[0];

  return (
    <div className="flex min-h-dvh flex-col text-white" style={{ background: NIGHT }}>
      <p
        role="note"
        className="px-5 py-2.5 text-center text-[13px] font-bold"
        style={{ background: AMBER, color: "#03432A" }}
      >
        Sample only: this is what your team sees. Nothing is charged.
      </p>

      <main className="mx-auto flex w-full max-w-[420px] grow flex-col px-5 pt-8 pb-10">
        {!chosen ? (
          <>
            <p className="text-[13px] font-semibold" style={{ color: SOFT }}>
              From your company
            </p>
            <h1 className="font-display mt-2 text-[34px] leading-[1.08]">Ada, thank you for this year.</h1>

            <div className="mt-5 flex items-center gap-3 rounded-2xl px-3.5 py-3" style={{ background: "rgba(255,255,255,0.08)" }}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full" style={{ background: MINT }} aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="#03432A">
                  <path d="M8 5.5v13l10.5-6.5z" />
                </svg>
              </span>
              <span className="text-[14px] leading-snug" style={{ color: "#DCF0E3" }}>
                Your voice or video message plays here, in your own words.
              </span>
            </div>

            <h2 className="font-display mt-7 text-[18px] tracking-[-0.01em]" id="pick-heading">
              Pick your gift
            </h2>
            <div role="radiogroup" aria-labelledby="pick-heading" className="mt-3 flex flex-col gap-2.5">
              {SAMPLE_GIFTS.map((g) => {
                const on = g.key === picked;
                return (
                  <button
                    key={g.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(g.key)}
                    className="flex min-h-[72px] items-center gap-3 rounded-[20px] p-2.5 text-left transition-colors"
                    style={on ? { background: "#FFFFFF", color: "#03432A" } : { background: "rgba(255,255,255,0.08)" }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- static sample picture */}
                    <img src={g.image} alt="" className="size-14 shrink-0 rounded-[14px] object-cover" />
                    <span className="flex grow flex-col">
                      <span className="text-[16px] font-bold">{g.name}</span>
                      <span className="text-[13px]" style={{ color: on ? "#3C6150" : SOFT }}>
                        {g.note}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full"
                      style={on ? { background: MINT } : { boxShadow: `inset 0 0 0 2px ${SOFT}` }}
                    >
                      {on && (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#03432A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setChosen(true)}
              className="font-display mt-6 flex h-14 w-full items-center justify-center rounded-full text-[16px]"
              style={{ background: AMBER, color: "#03432A" }}
            >
              Choose this gift
            </button>
          </>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- static sample picture */}
            <img src={gift.image} alt="" className="h-[200px] w-full rounded-[24px] object-cover" />
            <h1 className="font-display mt-6 text-[32px] leading-[1.1]">{gift.name} is yours.</h1>
            <p className="mt-2.5 text-[15.5px] leading-[1.5]" style={{ color: "#DCF0E3" }}>
              In a real gift, their own one-time code appears here. They show it at the partner, and it works once,
              at that partner only.
            </p>
            <div className="mt-5 rounded-[20px] border-2 border-dashed px-5 py-4 text-center" style={{ borderColor: "rgba(220,240,227,0.35)" }}>
              <p className="text-[12px] font-bold tracking-[0.1em] uppercase" style={{ color: SOFT }}>
                Their code
              </p>
              <p className="font-display mt-1 text-[30px] tracking-[0.16em]">SAMPLE</p>
            </div>
            <button
              type="button"
              onClick={() => setChosen(false)}
              className="mt-4 min-h-11 self-center text-[14px] font-bold underline underline-offset-4"
              style={{ color: SOFT }}
            >
              Pick a different gift
            </button>
          </>
        )}

        <div className="mt-auto flex flex-col gap-3 pt-10">
          <Link
            href="/company/start#start"
            className="font-display flex h-14 items-center justify-center rounded-full text-[16px]"
            style={{ background: "#FFFFFF", color: "#03432A" }}
          >
            Start your company&rsquo;s gifts
          </Link>
          <p className="text-center text-[13px]" style={{ color: SOFT }}>
            No account or password. You pay once, when you&rsquo;re ready.
          </p>
        </div>
      </main>
    </div>
  );
}
