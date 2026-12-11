import { repRange } from "../format";

describe("repRange", () => {
  it("joins a range with an en dash, as the workout shows it", () => {
    expect(repRange(8, 12)).toBe("8–12");
  });

  it("shows a fixed count as a single number", () => {
    expect(repRange(10, 10)).toBe("10");
  });

  it("shows the minimum alone when there is no higher top", () => {
    expect(repRange(10, null)).toBe("10");
    expect(repRange(10, undefined)).toBe("10");
    expect(repRange(10, 8)).toBe("10");
  });
});
