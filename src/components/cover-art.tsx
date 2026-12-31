"use client";

import { useState } from "react";
import { Disc3 } from "lucide-react";

import { cn } from "@/lib/utils";

export function CoverArt({
  id,
  size = 160,
  alt = "",
  className,
}: {
  id?: string | null;
  size?: number;
  alt?: string;
  className?: string;
}) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const unavailable = !id || failedId === id;
  const frame = cn(
    "aspect-square overflow-hidden rounded-md border border-white/10 bg-gradient-to-br from-white/10 to-black/20",
    className,
  );

  if (unavailable) {
    return (
      <div className={cn(frame, "flex items-center justify-center text-[var(--ferro-muted)]")} aria-hidden>
        <Disc3 className="size-1/2 opacity-70" />
      </div>
    );
  }

  return (
    <img
      src={`/api/cover-art?id=${encodeURIComponent(id)}&size=${size}`}
      alt={alt}
      aria-hidden={alt.length === 0}
      loading="lazy"
      decoding="async"
      onError={() => setFailedId(id)}
      className={cn(frame, "object-cover")}
    />
  );
}
