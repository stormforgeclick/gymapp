import { formatVolume, formatWeight, parseNumber } from "../numbers";

describe("parseNumber", () => {
  it.each(["", "   "])("returns null for the empty field %p", (text) => {
    expect(parseNumber(text)).toBeNull();
  });

  it.each([
    ["0", 0],
    ["12", 12],
    ["12.5", 12.5],
    [" 7 ", 7],
    [".5", 0.5],
    ["5.", 5],
  ])("reads %p as %p", (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });

  it("accepts a decimal comma", () => {
    expect(parseNumber("12,5")).toBe(12.5);
  });

  it.each(["-1", "-0", "abc", "12kg", "1.2.3", "1,2,3", "1e3", "0x10", "Infinity", "NaN"])(
    "returns undefined for %p, which is not a number",
    (text) => {
      expect(parseNumber(text)).toBeUndefined();
    }
  );

  describe("with integer: true", () => {
    it("reads whole numbers", () => {
      expect(parseNumber("12", { integer: true })).toBe(12);
      expect(parseNumber("", { integer: true })).toBeNull();
    });

    it.each(["12.5", "12,5", "0.5"])("returns undefined for %p", (text) => {
      expect(parseNumber(text, { integer: true })).toBeUndefined();
    });

    it("accepts a trailing dot, which is still a whole number", () => {
      expect(parseNumber("5.", { integer: true })).toBe(5);
    });
  });
});

describe("formatWeight", () => {
  it("drops the decimals of a whole number", () => {
    expect(formatWeight(92, "en-US")).toBe("92");
  });

  it("keeps one decimal, written the way the language does", () => {
    expect(formatWeight(82.5, "en-US")).toBe("82.5");
    expect(formatWeight(82.5, "es-ES")).toBe("82,5");
  });

  it("rounds to one decimal", () => {
    expect(formatWeight(80.04, "en-US")).toBe("80");
    expect(formatWeight(86.67, "en-US")).toBe("86.7");
  });

  it("groups thousands", () => {
    expect(formatWeight(1250, "en-US")).toBe("1,250");
  });
});

describe("formatVolume", () => {
  it("shows kilograms below a tonne", () => {
    expect(formatVolume(850, "en-US")).toBe("850 kg");
  });

  it("switches to tonnes with one decimal from 1,000 kg", () => {
    expect(formatVolume(8400, "en-US")).toBe("8.4 t");
    expect(formatVolume(8400, "es-ES")).toBe("8,4 t");
    expect(formatVolume(12460, "en-US")).toBe("12.5 t");
  });

  it("does not show 1,000 kg, which already is a tonne once rounded", () => {
    expect(formatVolume(999.6, "en-US")).toBe("1 t");
  });

  it("is 0 kg for no volume", () => {
    expect(formatVolume(0, "en-US")).toBe("0 kg");
  });
});
