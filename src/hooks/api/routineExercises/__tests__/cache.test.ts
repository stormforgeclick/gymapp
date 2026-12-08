import { makeRoutineExercise } from "@/test-utils/factories";
import { reorderByIds, withHiddenIds } from "../cache";

const exercises = () => [
  makeRoutineExercise({ id: "a", position: 1, name: "Squat" }),
  makeRoutineExercise({ id: "b", position: 2, name: "Bench" }),
  makeRoutineExercise({ id: "c", position: 3, name: "Row" }),
];

describe("reorderByIds", () => {
  it("returns the exercises in the order of the ids", () => {
    const result = reorderByIds(exercises(), ["c", "a", "b"]);

    expect(result.map((exercise) => exercise.id)).toEqual(["c", "a", "b"]);
  });

  it("renumbers the positions from 1", () => {
    const result = reorderByIds(exercises(), ["c", "a", "b"]);

    expect(result.map((exercise) => exercise.position)).toEqual([1, 2, 3]);
  });

  it("keeps everything else about each exercise", () => {
    const result = reorderByIds(exercises(), ["b", "a", "c"]);

    expect(result[0]).toMatchObject({ id: "b", name: "Bench" });
  });

  it("skips ids that are not in the list", () => {
    const result = reorderByIds(exercises(), ["b", "ghost", "a", "c"]);

    expect(result.map((exercise) => exercise.id)).toEqual(["b", "a", "c"]);
    expect(result.map((exercise) => exercise.position)).toEqual([1, 2, 3]);
  });

  it("does not change the exercises it was given", () => {
    const original = exercises();

    reorderByIds(original, ["c", "b", "a"]);

    expect(original).toEqual(exercises());
  });
});

describe("withHiddenIds", () => {
  it("puts each hidden id back at its place in the full list", () => {
    // b is hidden; the user moved c above a among the visible ones.
    expect(withHiddenIds(["c", "a"], ["a", "b", "c"], new Set(["b"]))).toEqual(["c", "b", "a"]);
  });

  it("keeps hidden ids at the start and at the end", () => {
    expect(
      withHiddenIds(["c", "b"], ["a", "b", "c", "d"], new Set(["a", "d"]))
    ).toEqual(["a", "c", "b", "d"]);
  });

  it("keeps several hidden ids in a row", () => {
    expect(
      withHiddenIds(["d", "a"], ["a", "b", "c", "d"], new Set(["b", "c"]))
    ).toEqual(["d", "b", "c", "a"]);
  });

  it("returns the visible order as is when nothing is hidden", () => {
    expect(withHiddenIds(["b", "a"], ["a", "b"], new Set())).toEqual(["b", "a"]);
  });

  it("ignores hidden ids that are not in the full list", () => {
    expect(withHiddenIds(["b", "a"], ["a", "b"], new Set(["ghost"]))).toEqual(["b", "a"]);
  });
});
