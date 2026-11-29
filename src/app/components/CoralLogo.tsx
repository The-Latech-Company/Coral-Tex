"use client";

import React, { useEffect, useState } from "react";

interface CoralLogoProps {
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
}

export default function CoralLogo({
  className = "w-6 h-6 object-contain",
  style,
  alt = "Coral TeX",
}: CoralLogoProps) {
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    const syncTheme = () => {
      const light =
        document.documentElement.getAttribute("data-theme") === "light" ||
        localStorage.getItem("coral_theme") === "light";
      setIsLight(light);
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo/corallogosvg.svg"
      alt={alt}
      className={className}
      style={{
        filter: isLight ? "none" : "invert(1) brightness(0.96)",
        ...style,
      }}
    />
  );
}
