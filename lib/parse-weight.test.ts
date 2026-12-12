import { describe, expect, it } from "vitest";
import { parseWeight } from "./parse-weight";

describe("parseWeight", () => {
  it("accepts a dot decimal", () => expect(parseWeight("82.4")).toBe(82.4));
  it("accepts a comma decimal from European keyboards", () => expect(parseWeight("82,4")).toBe(82.4));
  it("trims whitespace", () => expect(parseWeight(" 80 ")).toBe(80));
  it("rounds to one decimal", () => expect(parseWeight("82.46")).toBe(82.5));
  it("rejects empty input", () => expect(parseWeight("")).toBeNull());
  it("rejects non-numbers", () => expect(parseWeight("abc")).toBeNull());
  it("rejects implausible weights", () => {
    expect(parseWeight("8.2")).toBeNull();
    expect(parseWeight("824")).toBeNull();
  });
});
