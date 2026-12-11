import { gymbroErrorKey, importRoutineErrorKey, importSplitErrorKey } from "../errors";

describe("gymbroErrorKey", () => {
  it("explains that the person is unavailable", () => {
    expect(gymbroErrorKey({ message: "user unavailable" })).toBe(
      "gymbros.errorUnavailable"
    );
  });

  it("uses the generic message for any other failure", () => {
    expect(gymbroErrorKey({ message: "permission denied" })).toBe(
      "gymbros.errorGeneric"
    );
    expect(gymbroErrorKey(undefined)).toBe("gymbros.errorGeneric");
  });
});

describe("importSplitErrorKey", () => {
  it("explains that the split is no longer available", () => {
    expect(importSplitErrorKey({ message: "You cannot import this split" })).toBe(
      "gymbros.splitUnavailable"
    );
  });

  it("uses the generic message for any other failure", () => {
    expect(importSplitErrorKey({ message: "permission denied" })).toBe(
      "gymbros.errorGeneric"
    );
    expect(importSplitErrorKey(undefined)).toBe("gymbros.errorGeneric");
  });
});

describe("importRoutineErrorKey", () => {
  it("explains that the routine is no longer available", () => {
    expect(
      importRoutineErrorKey({ message: "Source routine not found or unavailable" })
    ).toBe("sharedRoutine.noLongerAvailable");
  });

  it("uses the save error for any other failure", () => {
    expect(
      importRoutineErrorKey({
        message: "Target split not found or not owned by current user",
      })
    ).toBe("sharedRoutine.saveError");
    expect(importRoutineErrorKey(undefined)).toBe("sharedRoutine.saveError");
  });
});
