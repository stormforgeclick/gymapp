import { AccessibilityInfo } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import type { RoutineExerciseSet } from "@/hooks/api/routineExercises/queries";
import { makeRoutineExercise } from "@/test-utils/factories";
import RoutineExerciseDetailComponent from "../routineExerciseDetail";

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

const mockShowDialog = jest.fn();
jest.mock("@/providers/DialogProvider", () => ({
  useDialog: () => ({ show: mockShowDialog }),
}));

// The handle lives inside the sortable list, which needs a native runtime; the card only decides
// whether to show it and whether it is enabled.
jest.mock("../DragHandle", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ enabled }: { enabled: boolean }) => (
      <View testID="drag-handle" accessibilityState={{ disabled: !enabled }} />
    ),
  };
});

const set = (position: number, reps = 10, weight: number | null = 35): RoutineExerciseSet => ({
  id: `set-${position}`,
  position,
  min_reps: reps,
  max_reps: reps,
  weight,
});

const exercise = (overrides: Parameters<typeof makeRoutineExercise>[0] = {}) =>
  makeRoutineExercise({
    id: "re-1",
    name: "remo inclinado con barra",
    muscle_group: "espalda alta",
    sets: [set(1), set(2), set(3)],
    ...overrides,
  });

const CARD = "remo inclinado con barra".replace(/^./, "R");

const setup = async (props: Partial<React.ComponentProps<typeof RoutineExerciseDetailComponent>> = {}) => {
  const handlers = {
    onDelete: jest.fn(),
    onSave: jest.fn(),
    onEditingChange: jest.fn(),
    onMove: jest.fn(),
    onSwap: jest.fn(),
  };
  const view = await render(
    <RoutineExerciseDetailComponent
      routineExercise={exercise()}
      color="#00D4FF"
      isSaving={false}
      saveError={null}
      isDeleting={false}
      editing={false}
      index={0}
      total={3}
      canMove
      {...handlers}
      {...props}
    />
  );
  return { ...view, ...handlers };
};

describe("RoutineExerciseDetailComponent", () => {
  beforeEach(() => mockShowDialog.mockReset());

  describe("normal mode", () => {
    it("shows the position, the name, the muscle and how many sets there are", async () => {
      await setup({ index: 1 });

      expect(screen.getByText("2")).toBeTruthy();
      expect(screen.getByText(CARD)).toBeTruthy();
      expect(screen.getByText("Espalda alta · 3 series")).toBeTruthy();
    });

    it("says 'serie' in the singular for a single set, and leaves out a missing muscle", async () => {
      await setup({ routineExercise: exercise({ muscle_group: null, sets: [set(1)] }) });

      expect(screen.getByText("1 serie")).toBeTruthy();
    });

    it("leaves the weights and repetitions for the editor", async () => {
      await setup();

      expect(screen.queryByText(/kg/)).toBeNull();
      expect(screen.queryByText(/reps/)).toBeNull();
    });

    // The longest names of the catalog run to about 65 characters: two lines still cut them.
    it("lets a long name use up to three lines", async () => {
      await setup();

      expect(screen.getByText(CARD).props.numberOfLines).toBe(3);
    });

    it("opens the editor when the card is pressed", async () => {
      const { onEditingChange } = await setup();

      await fireEvent.press(screen.getByTestId("routine-exercise-title"));

      expect(onEditingChange).toHaveBeenCalledWith(true);
    });

    it("has no Edit or Delete buttons on the card", async () => {
      await setup();

      expect(screen.queryByText("Editar")).toBeNull();
      expect(screen.queryByText("Eliminar")).toBeNull();
    });
  });

  describe("for a screen reader and for the end-to-end script", () => {
    it("keeps the position label that the e2e script reads", async () => {
      await setup({ index: 1 });

      expect(screen.getByTestId("routine-exercise-title").props.accessibilityLabel).toBe(
        `${CARD}, ejercicio 2 de 3`
      );
    });

    it("says how many sets there are without touching that label", async () => {
      await setup();

      expect(screen.getByTestId("routine-exercise-title").props.accessibilityValue).toEqual(
        expect.objectContaining({ text: "3 series" })
      );
    });

    it("is a button, because pressing it edits the sets", async () => {
      await setup();

      expect(screen.getByRole("button", { name: `${CARD}, ejercicio 1 de 3` })).toBeTruthy();
    });

    it("offers 'move up' and 'move down' according to its position", async () => {
      await setup({ index: 1 });
      const names = (screen.getByTestId("routine-exercise-title").props.accessibilityActions ?? []).map(
        (action: { name: string }) => action.name
      );

      expect(names).toEqual(["moveUp", "moveDown"]);
    });

    it("has no 'move up' on the first card and no 'move down' on the last", async () => {
      await setup({ index: 0 });
      const first = screen.getByTestId("routine-exercise-title").props.accessibilityActions;
      expect(first.map((action: { name: string }) => action.name)).toEqual(["moveDown"]);

      await screen.unmount();
      await setup({ index: 2 });
      const last = screen.getByTestId("routine-exercise-title").props.accessibilityActions;
      expect(last.map((action: { name: string }) => action.name)).toEqual(["moveUp"]);
    });

    it("offers no move actions while moving is not possible", async () => {
      await setup({ canMove: false });

      expect(screen.getByTestId("routine-exercise-title").props.accessibilityActions ?? []).toEqual([]);
    });

    it("moves the card and announces it when an action is used", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
      const { onMove } = await setup({ index: 1 });

      await fireEvent(screen.getByTestId("routine-exercise-title"), "accessibilityAction", {
        nativeEvent: { actionName: "moveUp" },
      });

      expect(onMove).toHaveBeenCalledWith(0);
      expect(announce).toHaveBeenCalledWith(`${CARD} ahora es el ejercicio 1 de 3`);
      announce.mockRestore();
    });
  });

  describe("drag handle", () => {
    it("shows the handle when there is something to reorder", async () => {
      await setup();

      expect(screen.getByTestId("drag-handle")).toBeTruthy();
    });

    it("has no handle for a single exercise", async () => {
      await setup({ total: 1 });

      expect(screen.queryByTestId("drag-handle")).toBeNull();
    });

    it("tells the handle when the card cannot be moved now", async () => {
      await setup({ canMove: false });

      expect(screen.getByTestId("drag-handle").props.accessibilityState).toEqual({ disabled: true });
    });
  });

  describe("editing", () => {
    it("shows the set editor in place of the card's button", async () => {
      await setup({ editing: true });

      expect(screen.getByRole("button", { name: "Listo" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: `${CARD}, ejercicio 1 de 3` })).toBeNull();
    });

    it("keeps the position, the name and the sets count in view", async () => {
      await setup({ editing: true });

      expect(screen.getByText(CARD)).toBeTruthy();
      expect(screen.getByText("Espalda alta · 3 series")).toBeTruthy();
    });

    it("has the delete button here and not on the card", async () => {
      await setup({ editing: true });

      expect(screen.getByRole("button", { name: `Eliminar ${CARD}` })).toBeTruthy();
      expect(screen.getByText("Eliminar ejercicio")).toBeTruthy();
    });

    it("asks before deleting, and deletes only once it is confirmed", async () => {
      const { onDelete } = await setup({ editing: true });

      await fireEvent.press(screen.getByRole("button", { name: `Eliminar ${CARD}` }));

      expect(onDelete).not.toHaveBeenCalled();
      expect(mockShowDialog).toHaveBeenCalledTimes(1);
      const { message, actions } = mockShowDialog.mock.calls[0][0];
      expect(message).toContain(CARD.toLowerCase());
      const confirm = actions.find((action: { variant?: string }) => action.variant === "destructive");
      confirm.onPress();
      expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it("has a swap button that asks to swap the exercise", async () => {
      const { onSwap, onDelete } = await setup({ editing: true });

      expect(screen.getByText("Cambiar ejercicio")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: `Cambiar ${CARD}` }));

      expect(onSwap).toHaveBeenCalledTimes(1);
      expect(onDelete).not.toHaveBeenCalled();
      expect(mockShowDialog).not.toHaveBeenCalled();
    });

    it("has no swap button on the closed card", async () => {
      await setup();

      expect(screen.queryByText("Cambiar ejercicio")).toBeNull();
    });

    it("cannot be swapped while it is being deleted", async () => {
      const { onSwap } = await setup({ editing: true, isDeleting: true });

      const button = screen.getByRole("button", { name: `Cambiar ${CARD}` });
      expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
      await fireEvent.press(button);
      expect(onSwap).not.toHaveBeenCalled();
    });

    it("cannot be deleted twice while the delete is on its way", async () => {
      await setup({ editing: true, isDeleting: true });

      const button = screen.getByRole("button", { name: `Eliminar ${CARD}` });
      expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true, busy: true }));
    });
  });
});
