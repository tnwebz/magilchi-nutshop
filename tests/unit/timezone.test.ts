/**
 * IST timezone utility tests.
 * Validates that business-day boundaries correctly handle the UTC+5:30 offset.
 */

import { describe, it, expect } from "vitest";
import {
  getTodayIST,
  getISTDayStart,
  getISTDayEnd,
  getISTDateFromUTC,
  getDateRangeBoundaries,
  generate2HourBuckets,
} from "@/lib/timezone/ist";

describe("getISTDayStart", () => {
  it("IST midnight 2026-12-06 = UTC 2026-12-05 18:30:00", () => {
    const start = getISTDayStart("2026-12-06");
    // IST midnight = UTC - 5h30m = previous day 18:30 UTC
    expect(start.getUTCFullYear()).toBe(2026);
    expect(start.getUTCMonth()).toBe(11); // December = 11
    expect(start.getUTCDate()).toBe(5);
    expect(start.getUTCHours()).toBe(18);
    expect(start.getUTCMinutes()).toBe(30);
  });

  it("IST midnight 2026-01-01 = UTC 2025-12-31 18:30:00 (year boundary)", () => {
    const start = getISTDayStart("2026-01-01");
    expect(start.getUTCFullYear()).toBe(2025);
    expect(start.getUTCMonth()).toBe(11); // December
    expect(start.getUTCDate()).toBe(31);
    expect(start.getUTCHours()).toBe(18);
    expect(start.getUTCMinutes()).toBe(30);
  });
});

describe("getISTDayEnd", () => {
  it("IST end of 2026-12-06 = UTC 2026-12-06 18:30:00 (exclusive)", () => {
    const end = getISTDayEnd("2026-12-06");
    // End of IST day = next IST day start = UTC next day - 5:30
    expect(end.getUTCFullYear()).toBe(2026);
    expect(end.getUTCMonth()).toBe(11);
    expect(end.getUTCDate()).toBe(6);
    expect(end.getUTCHours()).toBe(18);
    expect(end.getUTCMinutes()).toBe(30);
  });

  it("start is strictly before end for the same date", () => {
    const start = getISTDayStart("2026-12-06");
    const end = getISTDayEnd("2026-12-06");
    expect(start.getTime()).toBeLessThan(end.getTime());
  });

  it("covers exactly 24 hours", () => {
    const start = getISTDayStart("2026-12-06");
    const end = getISTDayEnd("2026-12-06");
    const diffMs = end.getTime() - start.getTime();
    expect(diffMs).toBe(24 * 60 * 60 * 1000);
  });
});

describe("getISTDateFromUTC", () => {
  it("UTC 2026-12-06T00:00:00Z = IST 2026-12-06 (before IST midnight)", () => {
    // UTC midnight 6 Dec = IST 5:30 AM 6 Dec
    const utc = new Date("2026-12-06T00:00:00Z");
    expect(getISTDateFromUTC(utc)).toBe("2026-12-06");
  });

  it("UTC 2026-12-05T18:00:00Z = IST 2026-12-05 (11:30 PM IST)", () => {
    // UTC 18:00 5 Dec = IST 23:30 5 Dec (still same IST day)
    const utc = new Date("2026-12-05T18:00:00Z");
    expect(getISTDateFromUTC(utc)).toBe("2026-12-05");
  });

  it("UTC 2026-12-05T18:30:00Z = IST 2026-12-06 (IST midnight)", () => {
    // UTC 18:30 5 Dec = IST midnight 6 Dec
    const utc = new Date("2026-12-05T18:30:00Z");
    expect(getISTDateFromUTC(utc)).toBe("2026-12-06");
  });
});

describe("getDateRangeBoundaries", () => {
  it("today returns boundaries for the current IST day", () => {
    const { start, end } = getDateRangeBoundaries("today", "2026-12-06");
    const startISTDate = getISTDateFromUTC(start);
    // start should be beginning of 2026-12-06 IST
    expect(startISTDate).toBe("2026-12-06");
    // end should be beginning of 2026-12-07 IST (exclusive)
    const endISTDate = getISTDateFromUTC(end);
    expect(endISTDate).toBe("2026-12-07");
  });

  it("yesterday returns the day before today in IST", () => {
    const { start, end } = getDateRangeBoundaries("yesterday", "2026-12-06");
    const startISTDate = getISTDateFromUTC(start);
    expect(startISTDate).toBe("2026-12-05");
    const endISTDate = getISTDateFromUTC(end);
    expect(endISTDate).toBe("2026-12-06");
  });

  it("week covers exactly 7 days", () => {
    const { start, end } = getDateRangeBoundaries("week", "2026-12-06");
    const diffMs = end.getTime() - start.getTime();
    expect(diffMs).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("30days covers exactly 30 days", () => {
    const { start, end } = getDateRangeBoundaries("30days", "2026-12-06");
    const diffMs = end.getTime() - start.getTime();
    expect(diffMs).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe("generate2HourBuckets", () => {
  it("generates exactly 12 buckets", () => {
    const buckets = generate2HourBuckets();
    expect(buckets).toHaveLength(12);
  });

  it("covers all 24 hours (0 to 22 by 2s)", () => {
    const buckets = generate2HourBuckets();
    const hourStarts = buckets.map((b) => b.hourStart);
    expect(hourStarts).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]);
  });

  it("first bucket is 12am, seventh is 12pm", () => {
    const buckets = generate2HourBuckets();
    expect(buckets[0].label).toBe("12am");
    expect(buckets[6].label).toBe("12pm");
  });
});
