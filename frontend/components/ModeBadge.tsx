"use client";

import React from "react";

interface ModeBadgeProps {
  mode?: "live" | "deterministic" | "demo" | "unavailable" | string;
  label?: string;
}

export function ModeBadge({ mode = "deterministic", label }: ModeBadgeProps) {
  const styles: Record<string, { bg: string; text: string; dot: string; defaultText: string }> = {
    live: {
      bg: "bg-[#ECFDF5] border-[#A7F3D0]",
      text: "text-[#065F46]",
      dot: "bg-[#10B981]",
      defaultText: "Live AI Analysis",
    },
    deterministic: {
      bg: "bg-[#F3EFFD] border-[#DDD3FB]",
      text: "text-[#4A3293]",
      dot: "bg-[#AD94F5]",
      defaultText: "Local Deterministic",
    },
    demo: {
      bg: "bg-[#FFF1EC] border-[#FFD3C4]",
      text: "text-[#A83812]",
      dot: "bg-[#FF8257]",
      defaultText: "Curated Demo",
    },
    unavailable: {
      bg: "bg-[#FEF2F2] border-[#FECACA]",
      text: "text-[#991B1B]",
      dot: "bg-[#EF4444]",
      defaultText: "Unavailable",
    },
  };

  const current = styles[mode] || styles.deterministic;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium ${current.bg} ${current.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${current.dot}`} aria-hidden="true" />
      <span>{label || current.defaultText}</span>
    </span>
  );
}
