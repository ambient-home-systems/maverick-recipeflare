import { describe, expect, it } from "vitest";
import { averageWords, formatDay, localDay } from "./household";

describe("a day as the household reads it", () => {
  const today = "2026-12-12";

  it("says today and yesterday in words", () => {
    expect(formatDay("2026-12-12", today)).toBe("Today");
    expect(formatDay("2026-12-11", today)).toBe("Yesterday");
  });

  it("writes another day American style, month first", () => {
    expect(formatDay("2026-12-07", today)).toBe("Dec 7");
    expect(formatDay("2026-01-30", today)).toBe("Jan 30");
  });

  it("adds the year to a day in another year", () => {
    expect(formatDay("2025-12-24", today)).toBe("Dec 24, 2025");
  });

  it("reads the day from the start of a timestamp", () => {
    expect(formatDay("2026-11-29T19:40:00.000Z", today)).toBe("Nov 29");
  });
});

describe("the device's own day", () => {
  it("is the date where the cook is, as YYYY-MM-DD", () => {
    expect(localDay(new Date(2026, 11, 7, 23, 30))).toBe("2026-12-07");
    expect(localDay(new Date(2027, 0, 1, 0, 5))).toBe("2027-01-01");
  });
});

describe("the household's average", () => {
  it("drops a whole number's decimal and counts ratings", () => {
    expect(averageWords(4, 1)).toBe("4 from 1 rating");
    expect(averageWords(4.5, 2)).toBe("4.5 from 2 ratings");
  });
});
