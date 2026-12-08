import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import PickerExerciseRow, { type PickerExercise } from "../PickerExerciseRow";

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

// How many times each card was drawn. The real card is in `memo`, so this one is too.
const mockCardRenders: Record<string, number> = {};
jest.mock("@/views/Exercises/Components/ExerciseCard", () => {
  const { memo } = jest.requireActual("react");
  const { Pressable, Text } = jest.requireActual("react-native");
  const Card = ({
    exercise,
    onPress,
    onPeekStart,
    onPeekEnd,
    rightSlot,
    dimmed,
    testID,
    accessibilityLabel,
  }: {
    exercise: { id: string; name: string };
    onPress?: () => void;
    onPeekStart?: () => void;
    onPeekEnd?: () => void;
    rightSlot?: unknown;
    dimmed?: boolean;
    testID?: string;
    accessibilityLabel?: string;
  }) => {
    mockCardRenders[exercise.id] = (mockCardRenders[exercise.id] ?? 0) + 1;
    return (
      <Pressable
        testID={`${testID}-${exercise.id}`}
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        onLongPress={onPeekStart}
        onPressOut={onPeekEnd}
      >
        <Text>{exercise.name}</Text>
        {dimmed ? <Text>(agregado)</Text> : null}
        {rightSlot as never}
      </Pressable>
    );
  };
  return { __esModule: true, default: memo(Card) };
});
jest.mock("../ExerciseInlineDetails", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onAdd }: { onAdd: () => void }) => (
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="agregar desde los detalles">
        <Text>detalles abiertos</Text>
      </Pressable>
    ),
  };
});

const exercise = (id: string): PickerExercise => ({
  id,
  name: `Ejercicio ${id}`,
  image: "",
  category: "Fuerza",
  equipment: "Barra",
  gif_url: null,
  target: null,
});

const handlers = () => ({
  onTap: jest.fn(),
  onPeekStart: jest.fn(),
  onPeekEnd: jest.fn(),
  onToggleExpanded: jest.fn(),
});

const setup = async (props: Partial<React.ComponentProps<typeof PickerExerciseRow>> = {}) => {
  const fns = handlers();
  const view = await render(
    <PickerExerciseRow
      item={exercise("1")}
      isAdded={false}
      isInFlight={false}
      rowError={null}
      expanded={false}
      {...fns}
      {...props}
    />
  );
  return { ...view, ...fns };
};

describe("PickerExerciseRow", () => {
  beforeEach(() => Object.keys(mockCardRenders).forEach((id) => delete mockCardRenders[id]));

  describe("what it shows", () => {
    it("shows the exercise and offers to add it", async () => {
      await setup();

      expect(screen.getByText("Ejercicio 1")).toBeTruthy();
      expect(screen.getByTestId("picker-row-add")).toBeTruthy();
      expect(screen.getByLabelText("Ejercicio 1. Agregar")).toBeTruthy();
    });

    it("shows a spinner while it is being added", async () => {
      await setup({ isInFlight: true });

      expect(screen.getByTestId("picker-row-adding")).toBeTruthy();
      expect(screen.queryByTestId("picker-row-add")).toBeNull();
      expect(screen.getByLabelText("Ejercicio 1. Agregando")).toBeTruthy();
    });

    it("shows a check and dims the card once it is added", async () => {
      await setup({ isAdded: true });

      expect(screen.getByTestId("picker-row-added")).toBeTruthy();
      expect(screen.getByText("(agregado)")).toBeTruthy();
      expect(screen.getByLabelText("Ejercicio 1. Ya agregado")).toBeTruthy();
    });

    it("shows the error of its row as an alert", async () => {
      await setup({ rowError: "Error al agregar" });

      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByText("Error al agregar")).toBeTruthy();
    });

    it("shows no error when there is none", async () => {
      await setup();

      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("adding", () => {
    it("asks to add the exercise when the row is pressed", async () => {
      const { onTap } = await setup();

      await fireEvent.press(screen.getByTestId("picker-exercise-row-1"));

      expect(onTap).toHaveBeenCalledTimes(1);
      expect(onTap).toHaveBeenCalledWith("1");
    });

    it("does nothing when the exercise is already added", async () => {
      const { onTap } = await setup({ isAdded: true });

      await fireEvent.press(screen.getByTestId("picker-exercise-row-1"));

      expect(onTap).not.toHaveBeenCalled();
    });

    it("does nothing while it is already being added", async () => {
      const { onTap } = await setup({ isInFlight: true });

      await fireEvent.press(screen.getByTestId("picker-exercise-row-1"));

      expect(onTap).not.toHaveBeenCalled();
    });
  });

  describe("swapping", () => {
    it("offers to choose the exercise instead of adding it", async () => {
      await setup({ swapping: true });

      expect(screen.getByLabelText("Ejercicio 1. Elegir")).toBeTruthy();
      expect(screen.queryByTestId("picker-row-add")).toBeNull();
    });

    it("hands over the exercise when the row is pressed", async () => {
      const { onTap } = await setup({ swapping: true });

      await fireEvent.press(screen.getByTestId("picker-exercise-row-1"));

      expect(onTap).toHaveBeenCalledWith("1");
    });

    it("does nothing for an exercise the routine already has", async () => {
      const { onTap } = await setup({ swapping: true, isAdded: true, expanded: true });

      await fireEvent.press(screen.getByTestId("picker-exercise-row-1"));
      await fireEvent.press(screen.getByRole("button", { name: "agregar desde los detalles" }));

      expect(onTap).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Ejercicio 1. Ya agregado")).toBeTruthy();
    });
  });

  describe("the preview", () => {
    it("starts it with the exercise when the row is held down, and ends it when it is let go", async () => {
      const item = exercise("1");
      const { onPeekStart, onPeekEnd } = await setup({ item });

      await fireEvent(screen.getByTestId("picker-exercise-row-1"), "longPress");
      expect(onPeekStart).toHaveBeenCalledWith(item);

      await fireEvent(screen.getByTestId("picker-exercise-row-1"), "pressOut");
      expect(onPeekEnd).toHaveBeenCalledTimes(1);
    });
  });

  describe("the details", () => {
    it("asks to open them from the information button", async () => {
      const { onToggleExpanded } = await setup();

      await fireEvent.press(screen.getByRole("button", { name: "Ver detalles de Ejercicio 1" }));

      expect(onToggleExpanded).toHaveBeenCalledWith("1");
    });

    it("shows them, and offers to hide them, when they are open", async () => {
      await setup({ expanded: true });

      expect(screen.getByText("detalles abiertos")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Ocultar detalles de Ejercicio 1" })).toBeTruthy();
    });

    it("keeps them closed otherwise", async () => {
      await setup();

      expect(screen.queryByText("detalles abiertos")).toBeNull();
    });

    it("adds the exercise from the details, with the same rules as the row", async () => {
      const { onTap } = await setup({ expanded: true });

      await fireEvent.press(screen.getByRole("button", { name: "agregar desde los detalles" }));

      expect(onTap).toHaveBeenCalledWith("1");
    });

    it("does not add it from the details when it is already added", async () => {
      const { onTap } = await setup({ expanded: true, isAdded: true });

      await fireEvent.press(screen.getByRole("button", { name: "agregar desde los detalles" }));

      expect(onTap).not.toHaveBeenCalled();
    });
  });

  // A list can hold hundreds of rows: when one changes, its neighbours must not draw again.
  describe("in a list", () => {
    const fns = handlers();
    const items = ["1", "2", "3"].map(exercise);

    const List = () => {
      const [added, setAdded] = useState<string | null>(null);
      return (
        <>
          {items.map((item) => (
            <PickerExerciseRow
              key={item.id}
              item={item}
              isAdded={added === item.id}
              isInFlight={false}
              rowError={null}
              expanded={false}
              {...fns}
            />
          ))}
          <PickerButton onPress={() => setAdded("2")} />
        </>
      );
    };
    const PickerButton = ({ onPress }: { onPress: () => void }) => {
      const { Pressable, Text } = jest.requireActual("react-native");
      return (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="agregar el 2">
          <Text>agregar el 2</Text>
        </Pressable>
      );
    };

    it("draws again only the row that changed", async () => {
      await render(<List />);
      expect(mockCardRenders).toEqual({ "1": 1, "2": 1, "3": 1 });

      await fireEvent.press(screen.getByRole("button", { name: "agregar el 2" }));

      expect(mockCardRenders).toEqual({ "1": 1, "2": 2, "3": 1 });
    });
  });
});
