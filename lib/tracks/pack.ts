import type { SeriesValues } from "@/lib/tracks/types";

/**
 * Binary packing of a track's route and series (docs/design/CYCLING.md,
 * Phase 5): each value as the difference from the one before, zigzag-mapped
 * to a whole number, written as a varint. A route of 1,000 points and four
 * series of 600 values take a few kilobytes instead of 52 KB of number arrays.
 * Pure: used by the server to store and read, and by the tests.
 */

const zigzag = (value: number) => (value < 0 ? -value * 2 - 1 : value * 2);
const unzigzag = (value: number) => (value % 2 === 1 ? -(value + 1) / 2 : value / 2);

function pushVarint(out: number[], value: number) {
  let rest = value;
  while (rest >= 0x80) {
    out.push((rest % 0x80) | 0x80);
    rest = Math.floor(rest / 0x80);
  }
  out.push(rest);
}

/** Reads varints one after another; throws when the bytes end in the middle of one or hold too many. */
class VarintReader {
  private offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  next(): number {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (this.offset >= this.bytes.length) throw new Error("Packed track data ends early");
      const byte = this.bytes[this.offset++];
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 0x80;
      if (scale > 2 ** 49) throw new Error("Packed track data holds a value that is too large");
    }
  }

  finish() {
    if (this.offset !== this.bytes.length) throw new Error("Packed track data is longer than its count");
  }
}

/** Route points ([latitude, longitude] × 100,000, whole numbers) as delta pairs. */
export function packRoute(route: ReadonlyArray<readonly [number, number]>): Uint8Array {
  const out: number[] = [];
  let lat = 0;
  let lon = 0;
  for (const [pointLat, pointLon] of route) {
    pushVarint(out, zigzag(pointLat - lat));
    pushVarint(out, zigzag(pointLon - lon));
    lat = pointLat;
    lon = pointLon;
  }
  return Uint8Array.from(out);
}

export function unpackRoute(bytes: Uint8Array, points: number): Array<[number, number]> {
  const reader = new VarintReader(bytes);
  const route: Array<[number, number]> = [];
  let lat = 0;
  let lon = 0;
  for (let i = 0; i < points; i++) {
    lat += unzigzag(reader.next());
    lon += unzigzag(reader.next());
    route.push([lat, lon]);
  }
  reader.finish();
  return route;
}

/** A series: 0 for a step without a value, else the difference from the last value plus one. */
export function packSeries(values: SeriesValues): Uint8Array {
  const out: number[] = [];
  let previous = 0;
  for (const value of values) {
    if (value === null) {
      out.push(0);
      continue;
    }
    pushVarint(out, zigzag(value - previous) + 1);
    previous = value;
  }
  return Uint8Array.from(out);
}

export function unpackSeries(bytes: Uint8Array, count: number): SeriesValues {
  const reader = new VarintReader(bytes);
  const values: SeriesValues = [];
  let previous = 0;
  for (let i = 0; i < count; i++) {
    const raw = reader.next();
    if (raw === 0) {
      values.push(null);
      continue;
    }
    previous += unzigzag(raw - 1);
    values.push(previous);
  }
  reader.finish();
  return values;
}
