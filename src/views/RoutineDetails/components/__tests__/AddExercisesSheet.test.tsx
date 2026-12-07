import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AddExercisesSheet from "../AddExercisesSheet";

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
jest.mock("expo-image", () => ({ Image: { prefetch: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The sheet needs a native runtime. Its list and input are the plain ones, and it is always open.
jest.mock("@gorhom/bottom-sheet", () => {
  const React = jest.requireActual("react");
  const { FlatList, TextInput } = jest.requireActual("react-native");
  class BottomSheetModal extends React.Component<{ children?: unknown }> {
    present() {}
    dismiss() {}
    render() {
      return this.props.children;
    }
  }
  return {
    __esModule: true,
    BottomSheetModal,
    BottomSheetFlatList: FlatList,
    BottomSheetTextInput: TextInput,
    BottomSheetBackdrop: () => null,
  };
});
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

const mockExercises = Array.from({ length: 30 }, (_, index) => ({
  id: `ex-${index + 1}`,
  name: `Ejercicio ${index + 1}`,
  image: "",
  category: "Fuerza",
  equipment: "Barra",
  gif_url: null,
  target: null,
}));
// The same object on every render, like a query that has not changed.
const mockPages = { pages: [mockExercises.slice(0, 20), mockExercises.slice(20)] };

jest.mock("@/hooks/api/exercises", () => ({
  useExercises: () => ({
    data: mockPages,
    fetchNextPage: jest.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useExercisesFilters: () => ({ data: { categories: [] } }),
}));

// What the routine already has, as a tiny store: adding an exercise changes it and the sheet
// re-renders, the way the query cache does for the real hooks.
let mockAdded: { gymbro_exercise_id: string }[] = [];
const mockListeners = new Set<() => void>();
const mockMutateAsync = jest.fn(async (id: string) => {
  await Promise.resolve();
  mockAdded = [...mockAdded, { gymbro_exercise_id: id }];
  mockListeners.forEach((listener) => listener());
});
jest.mock("@/hooks/api/routineExercises", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  return {
    useRoutineExercises: () => ({
      data: useSyncExternalStore(
        (listener: () => void) => {
          mockListeners.add(listener);
          return () => mockListeners.delete(listener);
        },
        () => mockAdded
      ),
    }),
    useAddRoutineExercise: () => ({ mutateAsync: mockMutateAsync }),
  };
});

// How many times each card was drawn. The real card is in `memo`, so this one is too: it only
// draws again when its props change.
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
    testID,
    accessibilityLabel,
  }: {
    exercise: { id: string; name: string };
    onPress?: () => void;
    onPeekStart?: () => void;
    onPeekEnd?: () => void;
    rightSlot?: unknown;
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
        {rightSlot as never}
      </Pressable>
    );
  };
  return { __esModule: true, default: memo(Card) };
});
jest.mock("../ExerciseInlineDetails", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>detalles abiertos</Text> };
});
jest.mock("../ExercisePeek", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>vista previa</Text> };
});

const setup = async () => {
  const view = await render(<AddExercisesSheet routineId="r1" onClose={jest.fn()} />);
  // The saved choice of the hint is read after mounting, which draws the sheet once more.
  await screen.findByText(/Mantén presionado un ejercicio/);
  return view;
};

const snapshotRenders = () => ({ ...mockCardRenders });
const drawnSince = (before: Record<string, number>) =>
  Object.keys(before).filter((id) => mockCardRenders[id] !== before[id]);

describe("AddExercisesSheet", () => {
  beforeEach(async () => {
    // Holding a row down saves that the hint was seen: start each test as a first visit.
    await AsyncStorage.clear();
    mockAdded = [];
    mockListeners.clear();
    mockMutateAsync.mockClear();
    Object.keys(mockCardRenders).forEach((id) => delete mockCardRenders[id]);
  });

  it("shows the exercises of the catalog", async () => {
    await setup();

    expect(screen.getByText("Ejercicio 1")).toBeTruthy();
    expect(screen.getByText("Ejercicio 5")).toBeTruthy();
  });

  // The list can hold hundreds of rows, each with an image: an action on one row must not
  // make the others draw again.
  describe("when something happens to one row", () => {
    it("draws again only the row that was added", async () => {
      await setup();
      const before = snapshotRenders();

      await fireEvent.press(screen.getByTestId("picker-exercise-row-ex-3"));
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith("ex-3"));
      await waitFor(() => expect(mockAdded).toHaveLength(1));

      expect(drawnSince(before)).toEqual(["ex-3"]);
    });

    it("draws again only the row that is held down for a preview, and none when it is let go", async () => {
      await setup();
      const before = snapshotRenders();

      await fireEvent(screen.getByTestId("picker-exercise-row-ex-4"), "longPress");
      expect(screen.getByText("vista previa")).toBeTruthy();
      expect(drawnSince(before)).toEqual([]);

      await fireEvent(screen.getByTestId("picker-exercise-row-ex-4"), "pressOut");
      expect(screen.queryByText("vista previa")).toBeNull();
      expect(drawnSince(before)).toEqual([]);
    });

    it("draws again only the row whose details are opened, and then the one that was open", async () => {
      await setup();
      const before = snapshotRenders();

      await fireEvent.press(screen.getByRole("button", { name: "Ver detalles de Ejercicio 5" }));
      expect(screen.getByText("detalles abiertos")).toBeTruthy();
      expect(drawnSince(before)).toEqual(["ex-5"]);

      await fireEvent.press(screen.getByRole("button", { name: "Ver detalles de Ejercicio 6" }));
      expect(drawnSince(before).sort()).toEqual(["ex-5", "ex-6"]);
    });
  });
});
