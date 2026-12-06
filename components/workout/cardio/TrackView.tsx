"use client";

import React, { useId, useMemo } from "react";
import { ParentSize } from "@visx/responsive";
import { Group } from "@visx/group";
import { LinePath } from "@visx/shape";
import { scaleLinear } from "@visx/scale";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { GridRows } from "@visx/grid";
import { META, METRIC_ROW, PlainValue, ROW_LABEL, RowBar } from "@/components/ui/Metric";
import { CHART_COLORS, CHART_FONT, CHART_STROKE } from "@/lib/ui/chart-theme";
import { ZONES, ZONE_NAMES } from "@/lib/training/zones";
import { formatDurationShort } from "@/lib/workouts/calc";
import { cn } from "@/lib/utils";
import type { SeriesValues, TrackDTO } from "@/lib/tracks/types";

/**
 * A recorded workout's route, its speed, heart rate and elevation, and its
 * time in each heart-rate zone (docs/design/CYCLING.md, Phase 5). The route
 * is a line with no map under it: no map tiles, no third-party requests.
 * Loaded only on the page of a workout that has a track.
 */
export function TrackView({ track }: { track: TrackDTO }) {
  const { series, grid } = track;
  return (
    <div className="space-y-3">
      {track.route.length >= 2 && <RouteCard route={track.route} />}
      {series.speedKmh && <SeriesCard title="Speed" unit="km/h" values={series.speedKmh} stepSec={grid.stepSec} floorAtZero minSpan={10} decimals={1} />}
      {series.hr && <SeriesCard title="Heart rate" unit="bpm" values={series.hr} stepSec={grid.stepSec} minSpan={20} />}
      {series.altM && <SeriesCard title="Elevation" unit="m" values={series.altM} stepSec={grid.stepSec} minSpan={20} />}
      {track.zoneSec && <ZoneRows zoneSec={track.zoneSec} />}
    </div>
  );
}

// ---- route ------------------------------------------------------------------

const ROUTE_PADDING = 10;

/**
 * The route fitted into the box, north up. Longitude is shrunk by the cosine
 * of the middle latitude, so the shape is not stretched sideways away from
 * the equator.
 */
export function projectRoute(route: ReadonlyArray<readonly [number, number]>, width: number, height: number, padding: number): Array<[number, number]> {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const [lat, lon] of route) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  const shrink = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const spanX = Math.max((east - west) * shrink, 1e-9);
  const spanY = Math.max(north - south, 1e-9);
  const scale = Math.min(Math.max(width - 2 * padding, 1) / spanX, Math.max(height - 2 * padding, 1) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return route.map(([lat, lon]) => [offsetX + (lon - west) * shrink * scale, offsetY + (north - lat) * scale]);
}

function RouteShape({ route, width, height }: { route: Array<[number, number]>; width: number; height: number }) {
  const points = useMemo(() => (width > 0 && height > 0 ? projectRoute(route, width, height, ROUTE_PADDING) : []), [route, width, height]);
  if (points.length < 2) return null;
  const path = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const [startX, startY] = points[0];
  const [endX, endY] = points[points.length - 1];
  return (
    <svg width={width} height={height} aria-hidden="true">
      <path d={path} fill="none" stroke={CHART_COLORS.ink} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={startX} cy={startY} r={4.5} fill={CHART_COLORS.surface} stroke={CHART_COLORS.ink} strokeWidth={2} />
      <circle cx={endX} cy={endY} r={4.5} fill={CHART_COLORS.ink} />
    </svg>
  );
}

function RouteCard({ route }: { route: Array<[number, number]> }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="overflow-hidden rounded-card border border-line bg-surface">
      <div className={METRIC_ROW}>
        <h3 id={titleId} className={ROW_LABEL}>
          Route
        </h3>
        <span className={cn(META, "flex items-center gap-3")}>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-ink" aria-hidden="true" />
            Start
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-ink" aria-hidden="true" />
            Finish
          </span>
        </span>
      </div>
      <div className="h-56 w-full px-2 pb-2" role="img" aria-label="The route of this workout, drawn as a line without a map">
        <ParentSize debounceTime={10}>{({ width, height }) => <RouteShape route={route} width={width} height={height} />}</ParentSize>
      </div>
    </section>
  );
}

// ---- series -----------------------------------------------------------------

const MARGIN = { top: 8, right: 18, bottom: 22, left: 44 };

/** Ticks along the time axis, in minutes: 0 and every step that fits four or five labels. */
export function timeTicks(totalMinutes: number): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240];
  const step = steps.find((candidate) => totalMinutes / candidate <= 4) ?? 240;
  const ticks: number[] = [];
  for (let minute = 0; minute <= totalMinutes + 1e-9; minute += step) ticks.push(minute);
  return ticks;
}

/** "1:30" for 90 minutes. */
const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;

/** The value range a chart shows: at least `minSpan` high, from zero when asked. */
function rangeOf(present: number[], floorAtZero: boolean, minSpan: number): [number, number] {
  let low = floorAtZero ? 0 : present.reduce((best, value) => Math.min(best, value), Infinity);
  let high = present.reduce((best, value) => Math.max(best, value), -Infinity);
  if (high - low < minSpan) {
    const middle = (low + high) / 2;
    low = floorAtZero ? 0 : middle - minSpan / 2;
    high = Math.max(high, low + minSpan);
  }
  return [low, high];
}

interface SeriesProps {
  values: SeriesValues;
  stepSec: number;
  floorAtZero?: boolean;
  minSpan: number;
}

function SeriesChart({ values, stepSec, floorAtZero = false, minSpan, width, height }: SeriesProps & { width: number; height: number }) {
  const innerWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const innerHeight = Math.max(0, height - MARGIN.top - MARGIN.bottom);
  const totalMinutes = (values.length * stepSec) / 60;
  const present = useMemo(() => values.filter((value): value is number => value !== null), [values]);
  const [low, high] = useMemo(() => rangeOf(present, floorAtZero, minSpan), [present, floorAtZero, minSpan]);
  const x = useMemo(() => scaleLinear<number>({ domain: [0, totalMinutes], range: [0, innerWidth] }), [totalMinutes, innerWidth]);
  const y = useMemo(() => scaleLinear<number>({ domain: [low, high], range: [innerHeight, 0], nice: true }), [low, high, innerHeight]);
  // Each value sits in the middle of its step; a step without a value breaks the line.
  const points = useMemo(() => values.map((value, index) => ({ minute: ((index + 0.5) * stepSec) / 60, value })), [values, stepSec]);
  if (innerWidth <= 0 || innerHeight <= 0 || present.length === 0) return null;
  const tickLabel = { fill: CHART_COLORS.ink3, fontFamily: CHART_FONT.family, fontSize: CHART_FONT.size };
  return (
    <svg width={width} height={height} aria-hidden="true">
      <Group left={MARGIN.left} top={MARGIN.top}>
        <GridRows
          scale={y}
          width={innerWidth}
          numTicks={3}
          stroke={CHART_COLORS.line}
          strokeWidth={CHART_STROKE.grid}
          strokeDasharray={CHART_STROKE.gridDash}
        />
        <LinePath
          data={points}
          x={(point) => x(point.minute)}
          y={(point) => y(point.value ?? low)}
          defined={(point) => point.value !== null}
          stroke={CHART_COLORS.ink}
          strokeWidth={CHART_STROKE.line}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <AxisBottom
          top={innerHeight}
          scale={x}
          tickValues={timeTicks(totalMinutes)}
          tickFormat={(value) => clock(Number(value))}
          stroke={CHART_COLORS.line}
          tickStroke="transparent"
          tickLabelProps={() => ({ ...tickLabel, textAnchor: "middle", dy: 2 })}
        />
        <AxisLeft
          scale={y}
          numTicks={3}
          stroke="transparent"
          tickStroke="transparent"
          tickFormat={(value) => Number(value).toLocaleString("en-US")}
          tickLabelProps={() => ({ ...tickLabel, textAnchor: "end", dx: -4, dy: 3 })}
        />
      </Group>
    </svg>
  );
}

function SeriesCard({ title, unit, decimals = 0, ...series }: SeriesProps & { title: string; unit: string; decimals?: number }) {
  const titleId = useId();
  const present = series.values.filter((value): value is number => value !== null);
  if (present.length === 0) return null;
  const lowest = present.reduce((best, value) => Math.min(best, value), Infinity);
  const highest = present.reduce((best, value) => Math.max(best, value), -Infinity);
  return (
    <section aria-labelledby={titleId} className="overflow-hidden rounded-card border border-line bg-surface">
      <div className={METRIC_ROW}>
        <h3 id={titleId} className={ROW_LABEL}>
          {title}
        </h3>
        <span className={META}>{unit}</span>
      </div>
      <p className="sr-only">
        {title} from {lowest.toFixed(decimals)} to {highest.toFixed(decimals)} {unit}.
      </p>
      <div className="h-36 w-full pb-2">
        <ParentSize debounceTime={10}>{({ width, height }) => <SeriesChart {...series} width={width} height={height} />}</ParentSize>
      </div>
    </section>
  );
}

// ---- zones ------------------------------------------------------------------

function ZoneRows({ zoneSec }: { zoneSec: number[] }) {
  const titleId = useId();
  const total = zoneSec.reduce((sum, seconds) => sum + seconds, 0);
  if (total <= 0) return null;
  return (
    <section aria-labelledby={titleId} className="overflow-hidden rounded-card border border-line bg-surface">
      <div className={METRIC_ROW}>
        <h3 id={titleId} className={ROW_LABEL}>
          Time in heart-rate zones
        </h3>
      </div>
      <dl className="divide-y divide-line border-t border-line">
        {ZONES.map((zone) => (
          <div key={zone} className="space-y-2 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <dt className={cn(ROW_LABEL, "truncate")}>
                Zone {zone} · {ZONE_NAMES[zone]}
              </dt>
              <dd className="shrink-0">
                <PlainValue value={formatDurationShort(zoneSec[zone - 1])} />
              </dd>
            </div>
            <RowBar value={zoneSec[zone - 1]} max={total} />
          </div>
        ))}
      </dl>
    </section>
  );
}

export default TrackView;
