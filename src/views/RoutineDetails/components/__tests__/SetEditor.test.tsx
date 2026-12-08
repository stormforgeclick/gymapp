import { fireEvent, render, screen } from "@testing-library/react-native";

import type { RoutineExerciseSet } from "@/hooks/api/routineExercises/queries";
import SetEditor from "../SetEditor";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
// The preferences provider reads the device storage, which does not exist under Jest.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const set = (
  position: number,
  min_reps: number,
  max_reps: number,
  weight: number | null = 40
): RoutineExerciseSet => ({ id: `set-${position}`, position, min_reps, max_reps, weight });

const setup = async (initialSets: RoutineExerciseSet[]) => {
  const onSave = jest.fn();
  await render(
    <SetEditor
      initialSets={initialSets}
      color="#00D4FF"
      isSaving={false}
      saveError={null}
      onSave={onSave}
      onCancel={jest.fn()}
    />
  );
  return { onSave };
};

const save = () => fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));

describe("SetEditor", () => {
  describe("rep range", () => {
    it("shows a stored range as its min and max", async () => {
      await setup([set(1, 8, 12)]);

      expect(screen.getByLabelText("Serie 1, repeticiones mínimas")).toHaveDisplayValue("8");
      expect(
        screen.getByLabelText("Serie 1, repeticiones máximas, vacío para un número fijo")
      ).toHaveDisplayValue("12");
    });

    it("leaves the max empty for a fixed count", async () => {
      await setup([set(1, 10, 10)]);

      expect(
        screen.getByLabelText("Serie 1, repeticiones máximas, vacío para un número fijo")
      ).toHaveDisplayValue("");
    });

    // The bug: saving without touching an 8–12 set used to store it as 8–8.
    it("keeps a range it did not touch", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await save();

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 40 },
      ]);
    });

    it("saves a range typed into a fixed count", async () => {
      const { onSave } = await setup([set(1, 10, 10)]);

      await fireEvent.changeText(
        screen.getByLabelText("Serie 1, repeticiones máximas, vacío para un número fijo"),
        "12"
      );
      await save();

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 10, max_reps: 12, weight: 40 },
      ]);
    });

    it("does not save a max below the min and says why", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await fireEvent.changeText(
        screen.getByLabelText("Serie 1, repeticiones máximas, vacío para un número fijo"),
        "6"
      );
      await save();

      expect(onSave).not.toHaveBeenCalled();
      expect(
        screen.getByText("El máximo de repeticiones no puede ser menor que el mínimo")
      ).toBeTruthy();
    });
  });
});
