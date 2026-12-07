"use client";

import React from "react";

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
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo/corallogosvg.svg"
      alt={alt}
      className={className}
      style={{
        filter: "invert(1) brightness(0.96)",
        ...style,
      }}
    />
  );
}
