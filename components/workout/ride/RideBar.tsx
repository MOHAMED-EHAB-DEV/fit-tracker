"use client";

import React from "react";
import Link from "next/link";
import { ChevronUp } from "lucide-react";
import { formatRideKm, rideActivityLabel, rideStatusLabel } from "@/components/workout/ride/ride-format";
import { formatDuration } from "@/lib/workouts/calc";
import { cn } from "@/lib/utils";
import type { NativeRideState } from "@/services/webview-bridge";

/**
 * The phone's recording, minimised: the same glass bar as a running gym
 * workout, docked above the tab bar ("Outdoor ride · Recording", moving time
 * and distance), one tap from the Record screen. A finished recording that is
 * not saved yet stays here until it is saved or discarded.
 */
export function RideBar({ ride }: { ride: NativeRideState }) {
  const label = rideActivityLabel(ride);
  const status = rideStatusLabel(ride);
  const live = ride.state === "recording" && ride.gps === "ok" && !ride.autoPaused;
  return (
    <div className="session-bar fixed inset-x-0 z-30 md:start-(--rail-width)">
      <Link href="/workouts/gps" aria-label={`${label}, ${status}. Open the recording`} className="glass-chrome glass-live block">
        <div className="h-0.5 w-full bg-elevated" aria-hidden="true" />
        <div className="mx-auto flex h-[52px] max-w-[1120px] items-center justify-between gap-2.5 px-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={cn("h-[7px] w-[7px] shrink-0 rounded-full", live ? "bg-accent animate-live" : "bg-ink-3")} aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {label} · {status}
              </p>
              <p className="truncate font-mono text-xs tabular-nums text-ink-2">
                {formatDuration(ride.movingSec)} · {formatRideKm(ride.distanceM)} km
              </p>
            </div>
          </div>
          <ChevronUp className="h-4 w-4 shrink-0 text-ink-2" aria-hidden="true" />
        </div>
      </Link>
    </div>
  );
}

export default RideBar;
