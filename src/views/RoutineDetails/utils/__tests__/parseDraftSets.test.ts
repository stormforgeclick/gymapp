import { parseDraftSets, toDraftSets } from "../parseDraftSets";

describe("parseDraftSets", () => {
  it("turns each draft row into a set with its min and max reps", () => {
    const result = parseDraftSets([
      { minReps: "8", maxReps: "12", weight: "40" },
      { minReps: "6", maxReps: "8", weight: "42.5" },
    ]);

    expect(result).toEqual({
      sets: [
        { id: undefined, min_reps: 8, max_reps: 12, weight: 40 },
        { id: undefined, min_reps: 6, max_reps: 8, weight: 42.5 },
      ],
    });
  });

  it("reads an empty max as a fixed count", () => {
    const result = parseDraftSets([{ minReps: "10", maxReps: " ", weight: "" }]);

    expect(result).toEqual({
      sets: [{ id: undefined, min_reps: 10, max_reps: 10, weight: null }],
    });
  });

  it("accepts a max equal to the min", () => {
    const result = parseDraftSets([{ minReps: "10", maxReps: "10", weight: "" }]);

    expect(result).toMatchObject({ sets: [{ min_reps: 10, max_reps: 10 }] });
  });

  it("keeps the id of rows that already exist", () => {
    const result = parseDraftSets([{ id: "set-1", minReps: "10", maxReps: "", weight: "" }]);

    expect(result).toEqual({
      sets: [{ id: "set-1", min_reps: 10, max_reps: 10, weight: null }],
    });
  });

  it("reads an empty weight as no weight", () => {
    const result = parseDraftSets([{ minReps: "10", maxReps: "", weight: "  " }]);

    expect(result).toEqual({
      sets: [{ id: undefined, min_reps: 10, max_reps: 10, weight: null }],
    });
  });

  it("accepts a decimal comma in the weight", () => {
    const result = parseDraftSets([{ minReps: "10", maxReps: "", weight: "42,5" }]);

    expect(result).toMatchObject({ sets: [{ weight: 42.5 }] });
  });

  it.each(["", "0", "-3", "2.5", "abc"])("reports a reps error for a min of %p", (minReps) => {
    expect(parseDraftSets([{ minReps, maxReps: "12", weight: "" }])).toEqual({ error: "reps" });
  });

  it.each(["0", "-3", "2.5", "abc"])("reports a reps error for a max of %p", (maxReps) => {
    expect(parseDraftSets([{ minReps: "8", maxReps, weight: "" }])).toEqual({ error: "reps" });
  });

  it("reports a range error when the max is below the min", () => {
    expect(parseDraftSets([{ minReps: "12", maxReps: "8", weight: "" }])).toEqual({
      error: "range",
    });
  });

  it.each(["-1", "abc", "1e3"])("reports a weight error for %p", (weight) => {
    expect(parseDraftSets([{ minReps: "10", maxReps: "", weight }])).toEqual({ error: "weight" });
  });

  it("reports the first problem when several rows are wrong", () => {
    const result = parseDraftSets([
      { minReps: "10", maxReps: "", weight: "40" },
      { minReps: "10", maxReps: "", weight: "abc" },
      { minReps: "0", maxReps: "", weight: "" },
    ]);

    expect(result).toEqual({ error: "weight" });
  });

  it("reports no sets for an empty draft", () => {
    expect(parseDraftSets([])).toEqual({ sets: [] });
  });
});

describe("toDraftSets", () => {
  it("shows a stored range as its min and max", () => {
    expect(
      toDraftSets([{ id: "set-1", position: 1, min_reps: 8, max_reps: 12, weight: 40 }])
    ).toEqual([{ id: "set-1", minReps: "8", maxReps: "12", weight: "40" }]);
  });

  it("leaves the max empty for a fixed count", () => {
    expect(
      toDraftSets([{ id: "set-1", position: 1, min_reps: 10, max_reps: 10, weight: null }])
    ).toEqual([{ id: "set-1", minReps: "10", maxReps: "", weight: "" }]);
  });

  it("starts an exercise without sets with the default 8–12 set", () => {
    expect(toDraftSets([])).toEqual([{ minReps: "8", maxReps: "12", weight: "" }]);
  });

  // The bug this fixes: a stored 8–12 used to come back as 8–8 after a save.
  it("keeps a range unchanged through a draft and back", () => {
    const stored = [{ id: "set-1", position: 1, min_reps: 8, max_reps: 12, weight: 40 }];

    expect(parseDraftSets(toDraftSets(stored))).toEqual({
      sets: [{ id: "set-1", min_reps: 8, max_reps: 12, weight: 40 }],
    });
  });
});
