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

const MAX_1 = "Serie 1, repeticiones máximas, vacío para un número fijo";

const setup = async (
  initialSets: RoutineExerciseSet[],
  props: Partial<React.ComponentProps<typeof SetEditor>> = {}
) => {
  const onSave = jest.fn();
  const onClose = jest.fn();
  const element = (extra: Partial<React.ComponentProps<typeof SetEditor>> = {}) => (
    <SetEditor
      initialSets={initialSets}
      color="#00D4FF"
      isSaving={false}
      saveError={null}
      onSave={onSave}
      onClose={onClose}
      {...props}
      {...extra}
    />
  );
  const view = await render(element());
  return { onSave, onClose, rerender: (extra = {}) => view.rerender(element(extra)) };
};

const type = async (label: string, text: string) => {
  const input = screen.getByLabelText(label);
  await fireEvent(input, "focus");
  await fireEvent.changeText(input, text);
  await fireEvent(input, "blur");
};

const done = () => fireEvent.press(screen.getByRole("button", { name: "Listo" }));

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
    it("keeps a range when only the weight changes", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await type("Serie 1, peso en kilogramos", "45");

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 45 },
      ]);
    });

    it("saves a range typed into a fixed count", async () => {
      const { onSave } = await setup([set(1, 10, 10)]);

      await type(MAX_1, "12");

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 10, max_reps: 12, weight: 40 },
      ]);
    });

    it("does not save a max below the min and says why", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await type(MAX_1, "6");

      expect(onSave).not.toHaveBeenCalled();
      expect(
        screen.getByText("El máximo de repeticiones no puede ser menor que el mínimo")
      ).toBeTruthy();
    });
  });

  describe("autosave", () => {
    it("has no Save or Cancel buttons", async () => {
      await setup([set(1, 8, 12)]);

      expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancelar edición" })).toBeNull();
      expect(screen.getByText("Los cambios se guardan solos")).toBeTruthy();
    });

    it("saves a change when its field loses focus", async () => {
      const { onSave } = await setup([set(1, 8, 12), set(2, 8, 12)]);

      await type("Serie 2, repeticiones mínimas", "6");

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 40 },
        { id: "set-2", min_reps: 6, max_reps: 12, weight: 40 },
      ]);
    });

    it("does not save while typing, only when the field is left", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await fireEvent.changeText(screen.getByLabelText("Serie 1, peso en kilogramos"), "50");

      expect(onSave).not.toHaveBeenCalled();
    });

    it("does not save when a field is left unchanged", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await type("Serie 1, peso en kilogramos", "40");

      expect(onSave).not.toHaveBeenCalled();
    });

    it("saves right away when a set is added", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await fireEvent.press(screen.getByRole("button", { name: "Agregar serie" }));

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 40 },
        { id: undefined, min_reps: 8, max_reps: 12, weight: 40 },
      ]);
    });

    it("saves right away when a set is removed", async () => {
      const { onSave } = await setup([set(1, 8, 12), set(2, 6, 8, 50)]);

      await fireEvent.press(screen.getByRole("button", { name: "Eliminar serie 1" }));

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-2", min_reps: 6, max_reps: 8, weight: 50 },
      ]);
    });

    it("does not save a wrong value and says why", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      await type("Serie 1, repeticiones mínimas", "0");

      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByText("Las repeticiones deben ser enteros mayores a 0")).toBeTruthy();
    });

    it("tries again after a failed save, with the same values", async () => {
      const { onSave, rerender } = await setup([set(1, 8, 12)]);
      await type("Serie 1, peso en kilogramos", "45");

      await rerender({ saveError: "network down" });
      await type("Serie 1, peso en kilogramos", "45");

      expect(onSave).toHaveBeenCalledTimes(2);
      expect(screen.getByText("network down")).toBeTruthy();
    });

    it("says it is saving while a save is on its way", async () => {
      await setup([set(1, 8, 12)], { isSaving: true });

      expect(screen.getByText("Guardando…")).toBeTruthy();
    });

    it("closes with Listo, saving the change still being typed", async () => {
      const { onSave, onClose } = await setup([set(1, 8, 12)]);
      await fireEvent.changeText(screen.getByLabelText("Serie 1, peso en kilogramos"), "50");

      await done();

      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 50 },
      ]);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("closes with Listo without saving when nothing changed", async () => {
      const { onSave, onClose } = await setup([set(1, 8, 12)]);

      await done();

      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open with Listo while a value is wrong", async () => {
      const { onSave, onClose } = await setup([set(1, 8, 12)]);
      await fireEvent.changeText(screen.getByLabelText(MAX_1), "6");

      await done();

      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(
        screen.getByText("El máximo de repeticiones no puede ser menor que el mínimo")
      ).toBeTruthy();
    });
  });

  describe("set counter", () => {
    const plus = () => screen.getByRole("button", { name: "Agregar serie" });
    const minus = () => screen.getByRole("button", { name: "Quitar la última serie" });

    it("shows how many sets there are", async () => {
      await setup([set(1, 8, 12), set(2, 8, 12), set(3, 8, 12)]);

      expect(screen.getByText("Series")).toBeTruthy();
      expect(screen.getByLabelText("3 series")).toHaveTextContent("3");
    });

    it("names a single set in the singular", async () => {
      await setup([set(1, 8, 12)]);

      expect(screen.getByLabelText("1 serie")).toHaveTextContent("1");
    });

    it("adds a copy of the last set with + and saves it", async () => {
      const { onSave } = await setup([set(1, 8, 12), set(2, 6, 8, 50)]);

      await fireEvent.press(plus());

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 40 },
        { id: "set-2", min_reps: 6, max_reps: 8, weight: 50 },
        { id: undefined, min_reps: 6, max_reps: 8, weight: 50 },
      ]);
      expect(screen.getByLabelText("3 series")).toBeTruthy();
      expect(screen.getByLabelText("Serie 3, peso en kilogramos")).toHaveDisplayValue("50");
    });

    it("removes the last set with − and saves", async () => {
      const { onSave } = await setup([set(1, 8, 12), set(2, 6, 8, 50)]);

      await fireEvent.press(minus());

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 40 },
      ]);
      expect(screen.getByLabelText("1 serie")).toBeTruthy();
      expect(screen.queryByLabelText("Serie 2, peso en kilogramos")).toBeNull();
    });

    it("cannot remove the only set", async () => {
      const { onSave } = await setup([set(1, 8, 12)]);

      expect(minus()).toBeDisabled();
      await fireEvent.press(minus());

      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Serie 1, peso en kilogramos")).toBeTruthy();
    });

    it("keeps a delete button on each set", async () => {
      await setup([set(1, 8, 12), set(2, 8, 12)]);

      expect(screen.getByRole("button", { name: "Eliminar serie 1" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Eliminar serie 2" })).toBeTruthy();
    });
  });

  describe("apply to all", () => {
    const applyAll = () => screen.getByRole("button", { name: "Aplicar a todas" });

    it("is hidden with a single set", async () => {
      await setup([set(1, 8, 12)]);

      expect(screen.queryByRole("button", { name: "Aplicar a todas" })).toBeNull();
    });

    it("copies set 1 to every set, keeping their ids, and saves once", async () => {
      const { onSave } = await setup([set(1, 8, 12, 60), set(2, 6, 6, 50), set(3, 5, 5, null)]);

      await fireEvent.press(applyAll());

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", min_reps: 8, max_reps: 12, weight: 60 },
        { id: "set-2", min_reps: 8, max_reps: 12, weight: 60 },
        { id: "set-3", min_reps: 8, max_reps: 12, weight: 60 },
      ]);
      expect(screen.getByLabelText("Serie 3, repeticiones mínimas")).toHaveDisplayValue("8");
      expect(screen.getByLabelText("Serie 3, repeticiones máximas, vacío para un número fijo")).toHaveDisplayValue("12");
      expect(screen.getByLabelText("Serie 3, peso en kilogramos")).toHaveDisplayValue("60");
    });

    it("changes nothing and says why when set 1 is wrong", async () => {
      const { onSave } = await setup([set(1, 8, 12), set(2, 6, 6, 50)]);
      await fireEvent.changeText(screen.getByLabelText(MAX_1), "6");

      await fireEvent.press(applyAll());

      expect(onSave).not.toHaveBeenCalled();
      expect(
        screen.getByText("El máximo de repeticiones no puede ser menor que el mínimo")
      ).toBeTruthy();
      expect(screen.getByLabelText("Serie 2, repeticiones mínimas")).toHaveDisplayValue("6");
      expect(
        screen.getByLabelText("Serie 2, repeticiones máximas, vacío para un número fijo")
      ).toHaveDisplayValue("");
      expect(screen.getByLabelText("Serie 2, peso en kilogramos")).toHaveDisplayValue("50");
    });

    it("sets up 4×10 at 60 kg in one step", async () => {
      const { onSave } = await setup([set(1, 8, 12, 40)]);

      await fireEvent.press(screen.getByRole("button", { name: "Agregar serie" }));
      await fireEvent.press(screen.getByRole("button", { name: "Agregar serie" }));
      await fireEvent.press(screen.getByRole("button", { name: "Agregar serie" }));
      expect(screen.getByLabelText("4 series")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Serie 1, repeticiones mínimas"), "10");
      await fireEvent.changeText(screen.getByLabelText(MAX_1), "");
      await fireEvent.changeText(screen.getByLabelText("Serie 1, peso en kilogramos"), "60");
      onSave.mockClear();

      await fireEvent.press(screen.getByRole("button", { name: "Aplicar a todas" }));

      const tenAt60 = { min_reps: 10, max_reps: 10, weight: 60 };
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith([
        { id: "set-1", ...tenAt60 },
        { id: undefined, ...tenAt60 },
        { id: undefined, ...tenAt60 },
        { id: undefined, ...tenAt60 },
      ]);
    });
  });
});
