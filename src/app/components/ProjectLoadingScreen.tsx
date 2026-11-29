"use client";

import React, { useEffect, useState } from "react";

interface ProjectLoadingScreenProps {
  onDone: () => void;
  projectName?: string;
}

const CORAL_SVG_PATH =
  "M817.881,672.503C817.432,682.736 819.783,754.649 750.198,816.145C678.484,879.522 582.648,871.23 518.5,871.246C319.732,871.297 319.781,871.609 302.512,871.019C215.513,868.048 147.016,765.42 200.009,662.248C234.189,595.703 269.77,586.001 259.065,547.632C247.522,506.259 180.671,502.647 159.851,458.344C132.807,400.796 197.41,314.113 272.457,322.897C322.499,328.755 334.011,384.806 339.963,399.304C340.125,399.699 358.996,457.524 403.518,451.643C449.687,445.545 466.661,373.202 413.849,333.069C377.617,305.535 367.949,290.704 364.991,286.165C335.148,240.381 353.452,166.734 430.396,138.217C485.687,117.726 528.479,145.515 516.057,203.404C514.842,209.066 508.023,230.525 520.991,248.127C527.154,256.491 555.373,270.994 568.267,223.435C578.474,185.789 577.639,137.215 625.754,101.845C689.965,54.642 782.391,100.507 769.066,180.433C764.841,205.779 747.769,231.006 721.312,244.137C704.849,252.309 632.192,276.038 612.25,334.412C598.391,374.983 644.014,411.857 689.018,350.132C703.229,330.642 730.564,286.73 780.498,283.467C849.396,278.965 880.308,345.194 851.177,394.302C827.129,434.841 775.878,422.888 762.323,470.449C762.039,471.446 759.685,488.441 745.431,476.581C726.652,460.955 709.779,454.154 706.386,452.787C609.448,413.714 490.875,458.237 430.982,542.843C401.685,584.227 386.946,566.165 331.727,592.968C219.301,647.539 199.181,759.062 262.112,809.969C263.411,811.02 282.251,826.26 281.163,818.515C280.609,814.574 223.651,756.017 287.964,674.89C330.344,621.431 393.833,606.745 404.449,604.289C460.692,591.279 444.406,559.931 505.865,513.976C575.416,461.969 701.997,436.044 784.931,560.201C788.131,564.992 801.651,586.76 810.309,615.558C817.638,639.935 817.847,667.907 817.881,672.503ZM618.105,685.513C618.08,692.052 619.926,706.987 605.217,730.321C594.971,746.572 549.58,781.37 504.758,739.235C474.084,710.398 470.38,650.838 518.788,621.999C536.231,611.608 563.01,610.588 582.183,622.978C595.725,631.73 595.61,635.206 592.513,635.56C590.189,635.827 570.77,635.317 561.69,654.591C547.413,684.895 588.924,713.266 614.668,682.64C616.92,679.96 617.791,682.039 618.105,685.513ZM635.833,661.46C631.384,606.894 681.415,569.482 724.312,588.895C734.662,593.579 724.301,595.208 720.414,597.357C695.303,611.237 702.308,651.059 733.511,652.197C750.745,652.825 758.771,641.51 760.642,639.658C766.065,634.288 769.116,674.598 746.184,700.221C709.302,741.43 645.505,722.716 635.833,661.46Z";

export default function ProjectLoadingScreen({ onDone }: ProjectLoadingScreenProps) {
  const [progress, setProgress] = useState(10);
  const [fadingOut, setFadingOut] = useState(false);
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    setIsLight(
      typeof window !== "undefined" &&
        (document.documentElement.getAttribute("data-theme") === "light" ||
          localStorage.getItem("coral_theme") === "light")
    );
    // Smooth progress animation synchronized with SVG stroke trace
    const timer1 = setTimeout(() => setProgress(45), 120);
    const timer2 = setTimeout(() => setProgress(85), 450);
    const timer3 = setTimeout(() => setProgress(100), 820);
    const timerFade = setTimeout(() => setFadingOut(true), 1000);
    const timerDone = setTimeout(() => onDone(), 1300);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      clearTimeout(timerFade);
      clearTimeout(timerDone);
    };
  }, [onDone]);

  const inkColor = isLight ? "#18181b" : "#f4f4f5";

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center select-none"
      style={{
        backgroundColor: isLight ? "#e3e2dd" : "#0d0d0d",
        opacity: fadingOut ? 0 : 1,
        transition: "opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        pointerEvents: fadingOut ? "none" : "all",
        willChange: "opacity",
      }}
    >
      <div className="flex flex-col items-center justify-center">
        {/* Inline SVG from public/logo/corallogosvg.svg with smooth stroke-trace & fill */}
        <div className="w-16 h-16 flex items-center justify-center mb-4">
          <svg
            viewBox="0 0 1254 1254"
            className="w-14 h-14 overflow-visible"
            style={{ fillRule: "evenodd", clipRule: "evenodd" }}
          >
            <g transform="matrix(1.515908,0,0,1.515908,-142.84658,-96.37836)">
              <path
                d={CORAL_SVG_PATH}
                pathLength={1}
                className="coral-logo-trace"
                style={{
                  fill: inkColor,
                  stroke: inkColor,
                  strokeWidth: 10,
                  strokeLinecap: "round",
                  strokeLinejoin: "round",
                  paintOrder: "stroke fill",
                }}
              />
            </g>
          </svg>
        </div>

        {/* Thin subtle horizontal progress bar */}
        <div
          className="w-56 h-[1.5px] rounded-full overflow-hidden relative"
          style={{ backgroundColor: isLight ? "rgba(24,24,27,0.12)" : "#222222" }}
        >
          <div
            className="h-full rounded-full transition-all duration-300 ease-out"
            style={{
              width: `${progress}%`,
              background: isLight
                ? "linear-gradient(to right, transparent, #52525b, #18181b)"
                : "linear-gradient(to right, transparent, #a1a1aa, #ffffff)",
            }}
          />
        </div>

        {/* "Loading..." text */}
        <p className="mt-3 text-[11px] font-normal text-zinc-500 tracking-wider">
          Loading...
        </p>
      </div>

      <style>{`
        .coral-logo-trace {
          stroke-dasharray: 1;
          stroke-dashoffset: 1;
          fill-opacity: 0;
          stroke-opacity: 1;
          animation:
            coralLogoDraw 0.72s cubic-bezier(0.22, 1, 0.36, 1) forwards,
            coralLogoFill 0.38s ease-out 0.48s forwards;
        }
        @keyframes coralLogoDraw {
          to {
            stroke-dashoffset: 0;
          }
        }
        @keyframes coralLogoFill {
          from {
            fill-opacity: 0;
            stroke-opacity: 1;
          }
          to {
            fill-opacity: 0.99;
            stroke-opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
