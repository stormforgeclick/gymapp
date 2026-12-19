import { fireEvent, render, screen } from "@testing-library/react-native";

import { renderTypingSafeSheetBackdrop } from "@/components/ui/sheet";
import { trainedExercises } from "@/lib/progress";
import { makeProgressSession } from "@/test-utils/factories";
import ExercisePickerSheet from "../components/ExercisePickerSheet";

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
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The sheet needs a native runtime. Its list and input are the plain ones, it is always open,
// and it records how it was set up, which is what decides how it behaves on a phone.
const mockSheetProps: { current: Record<string, unknown> | null } = { current: null };
jest.mock("@gorhom/bottom-sheet", () => {
  const React = jest.requireActual("react");
  const { FlatList, TextInput } = jest.requireActual("react-native");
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

const at = (day: number) => new Date(2026, 10, day, 10).toISOString();
const exercises = trainedExercises([
  makeProgressSession({
    workout_id: "w1",
    gymbro_exercise_id: "bench",
    name: "Press banca",
    finished_at: at(1),
    sets: [{ weight: 60, reps: 10 }],
  }),
  makeProgressSession({
    workout_id: "w1",
    gymbro_exercise_id: "squat",
    name: "Sentadilla",
    finished_at: at(1),
    sets: [{ weight: 100, reps: 10 }],
  }),
]);

const setup = async () => {
  const onSelect = jest.fn();
  const onClose = jest.fn();
  await render(
    <ExercisePickerSheet
      exercises={exercises}
      selectedId="bench"
      onSelect={onSelect}
      onClose={onClose}
    />
  );
  return { onSelect, onClose };
};

const squat = () => screen.getByRole("button", { name: /^Sentadilla/ });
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
const listEvent = (event: string) => fireEvent(squat(), event, scrollEvent);

describe("Progress ExercisePickerSheet", () => {
  // S1: dragging the list only scrolls it (the handle still closes the sheet), and the sheet
  // follows the app's keyboard handling.
  it("closes only from its handle and is set up for the keyboard", async () => {
    await setup();

    expect(mockSheetProps.current).toMatchObject({
      enableContentPanningGesture: false,
      android_keyboardInputMode: "adjustResize",
      keyboardBehavior: "interactive",
      keyboardBlurBehavior: "restore",
      backdropComponent: renderTypingSafeSheetBackdrop,
    });
  });

  it("hands over the exercise tapped on a still list and closes", async () => {
    const { onSelect, onClose } = await setup();

    await fireEvent.press(squat());

    expect(onSelect).toHaveBeenCalledWith("squat");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("a tap while the list moves", () => {
    let now = 0;
    beforeEach(() => {
      now = 10_000;
      jest.spyOn(Date, "now").mockImplementation(() => now);
    });
    afterEach(() => jest.restoreAllMocks());

    it("does not pick the exercise under the finger that stopped the list", async () => {
      const { onSelect, onClose } = await setup();

      await listEvent("momentumScrollBegin");
      now += 20;
      await listEvent("touchStart");
      await listEvent("momentumScrollEnd");
      now += 300;
      await fireEvent.press(squat());

      expect(onSelect).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("picks on the next tap once the list is still", async () => {
      const { onSelect } = await setup();

      await listEvent("scrollBeginDrag");
      await listEvent("scrollEndDrag");
      now += 1_000;
      await listEvent("touchStart");
      await fireEvent.press(squat());

      expect(onSelect).toHaveBeenCalledWith("squat");
    });
  });
});
