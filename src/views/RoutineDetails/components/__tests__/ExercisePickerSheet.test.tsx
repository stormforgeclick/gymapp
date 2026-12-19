import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { renderTypingSafeSheetBackdrop } from "@/components/ui/sheet";
import ExercisePickerSheet from "../ExercisePickerSheet";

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
  // Closing it tells the screen, the way the real sheet does once it has slid away.
  // It records how it was set up, which is what decides how it behaves on a phone.
  class BottomSheetModal extends React.Component<{ children?: unknown; onDismiss?: () => void }> {
    present() {}
    dismiss() {
      this.props.onDismiss?.();
    }
    render() {
      mockSheetProps.current = this.props as Record<string, unknown>;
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
const mockSheetProps: { current: Record<string, unknown> | null } = { current: null };
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

const mockExercises = Array.from({ length: 6 }, (_, index) => ({
  id: `ex-${index + 1}`,
  name: `Ejercicio ${index + 1}`,
  image: "",
  category: "Fuerza",
  equipment: "Barra",
  gif_url: null,
  target: null,
}));
const mockPages = { pages: [mockExercises] };

const mockResult = (overrides: Record<string, unknown> = {}) => ({
  data: mockPages,
  fetchNextPage: jest.fn(),
  hasNextPage: false,
  isFetchingNextPage: false,
  isError: false,
  isPlaceholderData: false,
  refetch: jest.fn(),
  ...overrides,
});
const mockUseExercises = jest.fn((..._args: unknown[]) => mockResult());
jest.mock("@/hooks/api/exercises", () => ({
  useExercises: (...args: unknown[]) => mockUseExercises(...args),
  useExercisesFilters: () => ({ data: { categories: [] } }),
}));

jest.mock("@/views/Exercises/Components/ExerciseCard", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      exercise,
      onPress,
      rightSlot,
      testID,
      dimmed,
      accessibilityLabel,
    }: {
      exercise: { id: string; name: string };
      onPress?: () => void;
      rightSlot?: unknown;
      testID?: string;
      dimmed?: boolean;
      accessibilityLabel?: string;
    }) => (
      <Pressable
        testID={`${testID}-${exercise.id}`}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!dimmed }}
        onPress={onPress}
      >
        <Text>{exercise.name}</Text>
        {rightSlot as never}
      </Pressable>
    ),
  };
});
jest.mock("../ExerciseInlineDetails", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onAdd, addLabel }: { onAdd: () => void; addLabel?: string }) => (
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="elegir desde los detalles">
        <Text>{addLabel ?? "sin texto propio"}</Text>
      </Pressable>
    ),
  };
});
jest.mock("../ExercisePeek", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>vista previa</Text> };
});

type Props = React.ComponentProps<typeof ExercisePickerSheet>;

const setup = async (props: Partial<Props> = {}) => {
  const onClose = jest.fn();
  const view = await render(
    <ExercisePickerSheet
      title="AGREGAR AL ENTRENAMIENTO"
      addedIds={new Set(["ex-2"])}
      onClose={onClose}
      {...props}
    />
  );
  await screen.findByText(/Mantén presionado un ejercicio/);
  return { ...view, onClose };
};

const row = (id: string) => screen.getByTestId(`picker-exercise-row-${id}`);

/** Scroll events reach the list from any row inside it, shaped like the native ones. */
const scrollEvent = {
  nativeEvent: {
    contentOffset: { x: 0, y: 0 },
    contentSize: { width: 400, height: 4000 },
    layoutMeasurement: { width: 400, height: 800 },
    velocity: { x: 0, y: 0 },
    zoomScale: 1,
  },
};
const listEvent = (event: string) => fireEvent(row("ex-1"), event, scrollEvent);

describe("ExercisePickerSheet", () => {
  // S1: the sheet follows the app's keyboard handling (adjustResize) and gives the layout back
  // when the keyboard goes; only the handle drags it, so flinging the list can't close it.
  it("is set up for the keyboard and to close only from its handle", async () => {
    await setup({ onPick: jest.fn() });

    expect(mockSheetProps.current).toMatchObject({
      android_keyboardInputMode: "adjustResize",
      keyboardBehavior: "interactive",
      keyboardBlurBehavior: "restore",
      enableContentPanningGesture: false,
      backdropComponent: renderTypingSafeSheetBackdrop,
    });
  });

  // S1: the list keeps its rows (and its height) while the next search loads.
  it("keeps the previous results while a search loads, instead of skeletons", async () => {
    await setup();
    mockUseExercises.mockClear();

    await fireEvent.changeText(screen.getByLabelText("Buscar"), "press");

    // The field waits for a pause in the typing before it searches.
    await waitFor(() =>
      expect(mockUseExercises).toHaveBeenLastCalledWith({ category: undefined }, "press", "es", {
        keepPreviousResults: true,
      })
    );
  });

  it("shows the previous rows, not skeletons, while they stand in for the next search", async () => {
    mockUseExercises.mockImplementation(() =>
      mockResult({ hasNextPage: true, isPlaceholderData: true })
    );
    try {
      await setup();

      expect(row("ex-1")).toBeTruthy();
      expect(row("ex-6")).toBeTruthy();
    } finally {
      mockUseExercises.mockImplementation(() => mockResult());
    }
  });

  describe("a tap while the list moves", () => {
    let now = 0;
    beforeEach(() => {
      now = 10_000;
      jest.spyOn(Date, "now").mockImplementation(() => now);
    });
    afterEach(() => jest.restoreAllMocks());

    // S1: on Android the finger that stops a fling also taps the row under it.
    it("does not swap the exercise under the finger that stopped the list", async () => {
      const onPick = jest.fn();
      const { onClose } = await setup({ onPick });

      await listEvent("momentumScrollBegin");
      now += 20;
      await listEvent("touchStart");
      await listEvent("momentumScrollEnd");
      now += 300;
      await fireEvent.press(row("ex-4"));

      expect(onPick).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("does not add an exercise while the list is dragged", async () => {
      const onAdd = jest.fn(() => Promise.resolve());
      await setup({ onAdd });

      await listEvent("scrollBeginDrag");
      await fireEvent.press(row("ex-3"));

      expect(onAdd).not.toHaveBeenCalled();
    });

    it("swaps on the next tap once the list is still", async () => {
      const onPick = jest.fn();
      const { onClose } = await setup({ onPick });

      await listEvent("momentumScrollBegin");
      await listEvent("touchStart");
      await listEvent("momentumScrollEnd");
      now += 1_000;
      await listEvent("touchStart");
      await fireEvent.press(row("ex-4"));

      expect(onPick).toHaveBeenCalledWith("ex-4");
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("shows the title it is given", async () => {
    await setup();

    expect(screen.getByText("AGREGAR AL ENTRENAMIENTO")).toBeTruthy();
  });

  // S3: the search is left to the native field, so typing mid-word keeps the cursor.
  it("leaves the search to the field: it starts empty and shows what is typed", async () => {
    await setup();
    const search = screen.getByLabelText("Buscar");

    expect(search.props.value).toBeUndefined();
    expect(search.props.defaultValue).toBe("");
    await fireEvent.changeText(search, "press");
    expect(search).toHaveDisplayValue("press");
  });

  describe("add mode", () => {
    it("dims the exercises it is told are already there, and only those", async () => {
      await setup({ onAdd: jest.fn(() => Promise.resolve()) });

      expect(row("ex-2")).toBeDisabled();
      expect(row("ex-3")).not.toBeDisabled();
      expect(screen.getAllByTestId("picker-row-added")).toHaveLength(1);
      expect(screen.getByLabelText("Ejercicio 2. Ya agregado")).toBeTruthy();
    });

    it("adds the tapped exercise through onAdd", async () => {
      const onAdd = jest.fn(() => Promise.resolve());
      const { onClose } = await setup({ onAdd });

      await fireEvent.press(row("ex-3"));

      await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
      expect(onAdd).toHaveBeenCalledWith("ex-3");
      expect(onClose).not.toHaveBeenCalled();
    });

    it("does not add an exercise that is already there", async () => {
      const onAdd = jest.fn(() => Promise.resolve());
      await setup({ onAdd });

      await fireEvent.press(row("ex-2"));

      expect(onAdd).not.toHaveBeenCalled();
    });

    it("closes once the exercise is added when it is told to", async () => {
      const onAdd = jest.fn(() => Promise.resolve());
      const { onClose } = await setup({ onAdd, closeOnAdd: true });

      await fireEvent.press(row("ex-3"));

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onAdd).toHaveBeenCalledWith("ex-3");
    });

    it("stays open and shows the error in the row when adding fails", async () => {
      const onAdd = jest.fn(() => Promise.reject(new Error("offline")));
      const { onClose } = await setup({ onAdd, closeOnAdd: true });

      await fireEvent.press(row("ex-3"));

      expect(await screen.findByText("Error al agregar")).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("labels the action in the details with the text it is given", async () => {
      await setup({ onAdd: jest.fn(() => Promise.resolve()), addLabel: "Agregar al entrenamiento" });

      await fireEvent.press(screen.getByRole("button", { name: "Ver detalles de Ejercicio 4" }));

      expect(screen.getByText("Agregar al entrenamiento")).toBeTruthy();
    });
  });

  describe("swap mode", () => {
    it("hands over the tapped exercise and closes, without adding it", async () => {
      const onAdd = jest.fn(() => Promise.resolve());
      const onPick = jest.fn();
      const { onClose } = await setup({ onAdd, onPick });

      await fireEvent.press(row("ex-4"));

      expect(onPick).toHaveBeenCalledTimes(1);
      expect(onPick).toHaveBeenCalledWith("ex-4");
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onAdd).not.toHaveBeenCalled();
    });

    it("cannot pick an exercise that is already there", async () => {
      const onPick = jest.fn();
      const { onClose } = await setup({ onPick });

      await fireEvent.press(row("ex-2"));

      expect(onPick).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
