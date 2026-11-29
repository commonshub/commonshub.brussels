/**
 * @jest-environment node
 */
import { describe, expect, test } from "@jest/globals";
import { todayPath } from "@/lib/today-path";

describe("/today", () => {
  test("for anyone not signed in as a member, today's day page in Brussels time", () => {
    const expected = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    expect(todayPath()).toBe("/" + expected.replaceAll("-", "/"));
  });

  test("just before midnight UTC it is already tomorrow in Brussels", () => {
    expect(todayPath(new Date("2026-11-27T23:30:00Z"))).toBe("/2026/11/28");
  });
});
