"use client";

import React, { useEffect, useState } from "react";

interface SplashScreenProps {
  onDone: () => void;
}

export default function SplashScreen({ onDone }: SplashScreenProps) {
  const [phase, setPhase] = useState<"in" | "hold" | "out">("in");
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    const light =
      typeof window !== "undefined" &&
      (document.documentElement.getAttribute("data-theme") === "light" ||
        localStorage.getItem("coral_theme") === "light");
    setIsLight(light);
    if (light) {
      document.documentElement.setAttribute("data-theme", "light");
    }

    const t1 = setTimeout(() => setPhase("hold"), 100);   // start immediately
    const t2 = setTimeout(() => setPhase("out"),  2000);  // hold → fade out
    const t3 = setTimeout(() => onDone(),          2700); // unmount
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [onDone]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: isLight ? "#e6e5e0" : "#000",
        opacity: phase === "out" ? 0 : 1,
        transition: phase === "out" ? "opacity 0.65s cubic-bezier(0.4,0,0.2,1)" : "none",
      }}
    >
      {/* Full logo — fades in first */}
      <div
        style={{
          width: 130,
          height: 130,
          opacity: 0,
          animation: "logoIn 0.6s ease-out 0.1s forwards",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/coralsvg.svg"
          alt="Coral"
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>

      {/* Text — fades + slides up after logo */}
      <div
        style={{
          marginTop: 20,
          letterSpacing: "0.35em",
          fontSize: 10,
          fontWeight: 500,
          color: isLight ? "rgba(24,24,27,0.65)" : "rgba(249,243,226,0.55)",
          textTransform: "uppercase",
          fontFamily: "system-ui, sans-serif",
          opacity: 0,
          animation: "textIn 0.5s ease-out 0.75s forwards",
        }}
      >
        Coral
      </div>

      <style>{`
        @keyframes logoIn {
          from { opacity: 0; transform: scale(0.92); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes textIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
