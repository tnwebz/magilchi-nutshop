/**
 * IST (Asia/Kolkata, UTC+5:30) timezone utilities.
 * Business day boundaries must be calculated in IST.
 */

const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Get current IST date as YYYY-MM-DD string
 */
export function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Get start of business day in UTC for a given IST date string (YYYY-MM-DD)
 * Returns inclusive start boundary (UTC)
 */
export function getISTDayStart(istDate: string): Date {
  // IST midnight = UTC - 5:30 = previous day 18:30 UTC
  const [year, month, day] = istDate.split("-").map(Number);
  const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - (5 * 60 + 30) * 60 * 1000;
  return new Date(utcMs);
}

/**
 * Get end of business day in UTC for a given IST date string (YYYY-MM-DD)
 * Returns exclusive end boundary (UTC)
 */
export function getISTDayEnd(istDate: string): Date {
  const [year, month, day] = istDate.split("-").map(Number);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0));
  const utcMs = nextDay.getTime() - (5 * 60 + 30) * 60 * 1000;
  return new Date(utcMs);
}

/**
 * Get IST date string from a UTC timestamp
 */
export function getISTDateFromUTC(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Format a UTC timestamp for display in IST
 */
export function formatISTDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Get date range boundaries for common periods (IST business days → UTC)
 */
export function getDateRangeBoundaries(
  period: "today" | "yesterday" | "week" | "month" | "30days" | "year",
  referenceDate?: string
): { start: Date; end: Date } {
  const today = referenceDate ?? getTodayIST();
  const [y, m, d] = today.split("-").map(Number);

  switch (period) {
    case "today":
      return { start: getISTDayStart(today), end: getISTDayEnd(today) };

    case "yesterday": {
      const yest = new Date(Date.UTC(y, m - 1, d - 1));
      const yestStr = getISTDateFromUTC(yest);
      return { start: getISTDayStart(yestStr), end: getISTDayEnd(yestStr) };
    }

    case "week": {
      const weekAgo = new Date(Date.UTC(y, m - 1, d - 6));
      const weekAgoStr = getISTDateFromUTC(weekAgo);
      return { start: getISTDayStart(weekAgoStr), end: getISTDayEnd(today) };
    }

    case "30days": {
      const ago = new Date(Date.UTC(y, m - 1, d - 29));
      const agoStr = getISTDateFromUTC(ago);
      return { start: getISTDayStart(agoStr), end: getISTDayEnd(today) };
    }

    case "month": {
      const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
      return { start: getISTDayStart(monthStart), end: getISTDayEnd(today) };
    }

    case "year": {
      const yearStart = `${y}-01-01`;
      return { start: getISTDayStart(yearStart), end: getISTDayEnd(today) };
    }
  }
}

/**
 * Generate 2-hour IST buckets for intra-day chart (12 buckets)
 */
export function generate2HourBuckets(): { label: string; hourStart: number }[] {
  return Array.from({ length: 12 }, (_, i) => ({
    label: i === 0 ? "12am" : i < 6 ? `${i * 2}am` : i === 6 ? "12pm" : `${(i - 6) * 2}pm`,
    hourStart: i * 2,
  }));
}
