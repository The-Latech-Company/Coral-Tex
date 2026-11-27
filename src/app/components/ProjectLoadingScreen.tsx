"use client";

import React, { useEffect, useState } from "react";

interface ProjectLoadingScreenProps {
  onDone: () => void;
  projectName?: string;
}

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
    // Smooth progress animation over ~750ms before fading out
    const timer1 = setTimeout(() => setProgress(45), 100);
    const timer2 = setTimeout(() => setProgress(85), 350);
    const timer3 = setTimeout(() => setProgress(100), 600);
    const timerFade = setTimeout(() => setFadingOut(true), 750);
    const timerDone = setTimeout(() => onDone(), 1050);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      clearTimeout(timerFade);
      clearTimeout(timerDone);
    };
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0d0d0d] select-none"
      style={{
        opacity: fadingOut ? 0 : 1,
        transition: "opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        pointerEvents: fadingOut ? "none" : "all",
        willChange: "opacity",
      }}
    >
      <div className="flex flex-col items-center justify-center">
        {/* Coral official logo with smooth rotating animation */}
        <div className="w-12 h-12 flex items-center justify-center mb-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/coralsvg.svg"
            alt="Coral"
            className="w-10 h-10 object-contain drop-shadow-[0_0_14px_rgba(255,255,255,0.12)]"
            style={{
              animation: "coralSpin 2.6s linear infinite",
            }}
          />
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
        @keyframes coralSpin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </div>
  );
}
