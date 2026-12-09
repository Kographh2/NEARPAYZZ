"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function formatRemaining(ms: number): string {
  if (ms <= 0) return "Kedaluwarsa";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function Countdown({
  expiresAt,
  className = "",
}: {
  expiresAt: string | null;
  className?: string;
}) {
  const [remaining, setRemaining] = useState(() =>
    expiresAt ? new Date(expiresAt).getTime() - Date.now() : 0,
  );

  useEffect(() => {
    if (!expiresAt) return;
    const update = () => setRemaining(new Date(expiresAt).getTime() - Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  if (!expiresAt) return null;

  return (
    <span className={`inline-flex items-center gap-1.5 tabular-nums ${className}`}>
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {formatRemaining(remaining)}
    </span>
  );
}
