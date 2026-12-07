import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { makeSet } from "@/test-utils/factories";
import { formatLoggedSet, formatWorkoutDate } from "../formatHistory";

describe("formatWorkoutDate", () => {
  const now = new Date(2026, 10, 29, 12);

  it("says the weekday, day and month, starting with a capital", () => {
    expect(formatWorkoutDate(new Date(2026, 10, 20, 9).toISOString(), "es-ES", now)).toBe("Viernes, 20 nov");
    expect(formatWorkoutDate(new Date(2026, 10, 20, 9).toISOString(), "en-US", now)).toBe("Friday, Nov 20");
  });

  it("adds the year when it is not the current one", () => {
    expect(formatWorkoutDate(new Date(2025, 11, 10, 9).toISOString(), "es-ES", now)).toBe(
      "Miércoles, 10 de dic de 2025"
    );
  });
});

describe("formatLoggedSet", () => {
  const set = (overrides: Partial<WorkoutSet>) => makeSet(overrides);

  it("writes weight × reps the way a lifting log does", () => {
    expect(formatLoggedSet(set({ weight: 70, reps: 8 }), "es-ES")).toBe("70×8");
    expect(formatLoggedSet(set({ weight: 62.5, reps: 10 }), "es-ES")).toBe("62,5×10");
  });

  it("leaves the weight out of a set without one", () => {
    expect(formatLoggedSet(set({ weight: null, reps: 9 }), "es-ES")).toBe("×9");
    expect(formatLoggedSet(set({ weight: 0, reps: 9 }), "es-ES")).toBe("×9");
  });

  it("shows a dash for the reps that were never written", () => {
    expect(formatLoggedSet(set({ weight: 70, reps: null }), "es-ES")).toBe("70×—");
  });
});
