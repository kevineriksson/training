"use client";

import { useState } from "react";
import { Dumbbell } from "lucide-react";

/** Never shows a broken image: an unmapped exercise, a 404 upstream, or an offline miss all fall
 * back to the same neutral placeholder rather than a torn icon. */
export function ExerciseImage({
  imagePaths,
  alt,
  className,
  index = 0,
}: {
  imagePaths: string[];
  alt: string;
  className?: string;
  index?: number;
}) {
  const [failed, setFailed] = useState(false);
  const src = imagePaths[index] ?? imagePaths[0];

  if (!src || failed) {
    return (
      <div className={`flex items-center justify-center bg-secondary ${className ?? ""}`}>
        <Dumbbell className="h-1/2 w-1/2 text-muted-foreground" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    // Served from our own origin by /api/exercise-image, which vendors on first request.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/exercise-image/${src}`}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
