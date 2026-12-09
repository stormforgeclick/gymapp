import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import {
  useActiveWorkout,
  useAddWorkoutSet,
  useDeleteWorkoutSet,
  useDiscardWorkout,
  useFinishWorkout,
  useRestoreWorkoutSet,
  useUpdateWorkoutSet,
  useWorkoutExercises,
} from "@/hooks/api/workouts";
import type { WorkoutExercise } from "@/hooks/api/workouts/queries";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import WorkoutScreen from "..";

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
// Reanimated (and its worklets package) needs a native runtime; both ship a mock.
jest.mock("react-native-worklets", () => jest.requireActual("react-native-worklets/src/mock"));
// The mock leaves out `useReducedMotion`, which the screen and its progress bar read.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated/mock"),
  useReducedMotion: () => true,
}));
// The vibration motor is native; the test only checks which effect is asked for.
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm", Virtual_Key: "virtual-key" },
}));
jest.mock("expo-image", () => ({ Image: { prefetch: jest.fn() } }));

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: "w1" }),
}));

const mockShowToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockShowToast }) }));
const mockShowDialog = jest.fn();
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: mockShowDialog }) }));

jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({
  useActiveWorkout: jest.fn(),
  useAddWorkoutSet: jest.fn(),
  useDeleteWorkoutSet: jest.fn(),
  useDiscardWorkout: jest.fn(),
  useFinishWorkout: jest.fn(),
  useRestoreWorkoutSet: jest.fn(),
  useUpdateWorkoutSet: jest.fn(),
  useWorkoutExercises: jest.fn(),
}));

jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

type Outcome = "success" | "error" | "pending";
type Callbacks = { onSuccess?: () => void; onError?: () => void };

// A mutation whose `mutate` settles right away, the way it is told to.
const mutation = (outcome: Outcome = "success") => ({
  // "pending" never answers, like a server that has not replied yet.
  mutate: jest.fn((_vars: unknown, callbacks?: Callbacks) => {
    if (outcome === "success") callbacks?.onSuccess?.();
    else if (outcome === "error") callbacks?.onError?.();
  }),
  mutateAsync: jest.fn(() => Promise.resolve()),
  isPending: false,
});

type Setup = {
  exercises?: WorkoutExercise[];
  finish?: Outcome;
  remove?: Outcome;
};

const bench = (sets = [makeSet({ id: "s1", completed: true }), makeSet({ id: "s2", position: 2, completed: true })]) =>
  makeWorkoutExercise({ id: "we-1", name: "press banca", sets });

const setup = async ({ exercises = [bench()], finish = "success", remove = "success" }: Setup = {}) => {
  const mutations = {
    finish: mutation(finish),
    remove: mutation(remove),
    restore: mutation(),
  };
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: { id: "w1", routine_id: null } });
  (useRoutines as jest.Mock).mockReturnValue({ data: [] });
  (useProgressSessions as jest.Mock).mockReturnValue({ data: [] });
  (useWorkoutExercises as jest.Mock).mockReturnValue({
    data: exercises,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useUpdateWorkoutSet as jest.Mock).mockReturnValue(mutation());
  (useAddWorkoutSet as jest.Mock).mockReturnValue(mutation());
  (useDeleteWorkoutSet as jest.Mock).mockReturnValue(mutations.remove);
  (useRestoreWorkoutSet as jest.Mock).mockReturnValue(mutations.restore);
  (useFinishWorkout as jest.Mock).mockReturnValue(mutations.finish);
  (useDiscardWorkout as jest.Mock).mockReturnValue(mutation());
  const view = await render(<WorkoutScreen />);
  return { ...mutations, view };
};

// Removing sets is a mode of the table: its trash button turns each row's
// check into a delete button for that row.
const startRemoving = () =>
  fireEvent.press(screen.getByRole("button", { name: "Eliminar series" }));
const removeButton = (n: number) =>
  screen.getByRole("button", { name: `Eliminar serie ${n}` });

describe("WorkoutScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("planned repetitions", () => {
    const repsPlaceholder = (n: number) =>
      screen.getByLabelText(`Repeticiones de la serie ${n}`).props.placeholder;

    it("shows the planned range while the reps are empty", async () => {
      await setup({
        exercises: [bench([makeSet({ id: "s1", target_min_reps: 8, target_max_reps: 12 })])],
      });

      expect(repsPlaceholder(1)).toBe("8–12");
    });

    it("shows a single number when the plan is a fixed count", async () => {
      await setup({
        exercises: [bench([makeSet({ id: "s1", target_min_reps: 10, target_max_reps: 10 })])],
      });

      expect(repsPlaceholder(1)).toBe("10");
    });

    it("gives a set added during the workout the range of the set above", async () => {
      await setup({
        exercises: [
          bench([
            makeSet({ id: "s1", target_min_reps: 8, target_max_reps: 12 }),
            makeSet({ id: "s2", position: 2, target_min_reps: null, target_max_reps: null }),
          ]),
        ],
      });

      expect(repsPlaceholder(2)).toBe("8–12");
    });

    it("gives an added set the reps done in the set above when it had no plan", async () => {
      await setup({
        exercises: [
          bench([
            makeSet({ id: "s1", reps: 9, target_min_reps: null, target_max_reps: null }),
            makeSet({ id: "s2", position: 2, target_min_reps: null, target_max_reps: null }),
          ]),
        ],
      });

      expect(repsPlaceholder(2)).toBe("9");
    });

    // Rows read from an older cache may lack the plan fields entirely.
    it("gives a set with no plan fields at all the range of the set above", async () => {
      await setup({
        exercises: [
          bench([
            makeSet({ id: "s1", target_min_reps: 8, target_max_reps: 12 }),
            makeSet({
              id: "s2",
              position: 2,
              target_min_reps: undefined as unknown as null,
              target_max_reps: undefined as unknown as null,
            }),
          ]),
        ],
      });

      expect(repsPlaceholder(2)).toBe("8–12");
    });
  });

  describe("removing a set", () => {
    const three = () =>
      bench([
        makeSet({ id: "s1", position: 1, weight: 40, reps: 10, completed: true, target_min_reps: 8, target_max_reps: 12 }),
        makeSet({ id: "s2", position: 2, weight: 45, reps: 8, completed: true, target_min_reps: 6, target_max_reps: 8 }),
        makeSet({ id: "s3", position: 3, target_min_reps: 10, target_max_reps: 10 }),
      ]);

    it("removes exactly the set whose button was pressed", async () => {
      const { remove } = await setup({ exercises: [three()] });

      await startRemoving();
      await fireEvent.press(removeButton(2));

      expect(remove.mutate).toHaveBeenCalledTimes(1);
      expect(remove.mutate).toHaveBeenCalledWith("s2", expect.anything());
      expect(mockShowToast).toHaveBeenCalledWith("Serie 2 eliminada", {
        action: { label: "Deshacer", onPress: expect.any(Function) },
      });
    });

    // Positions are not renumbered, so each remaining set keeps its own plan.
    it("keeps the other sets with their planned ranges", async () => {
      const { view } = await setup({ exercises: [three()] });
      const [s1, , s3] = three().sets;
      (useWorkoutExercises as jest.Mock).mockReturnValue({
        data: [bench([s1, s3])],
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
      });

      await view.rerender(<WorkoutScreen />);

      expect(screen.getByLabelText("Repeticiones de la serie 1").props.placeholder).toBe("8–12");
      expect(screen.getByLabelText("Repeticiones de la serie 2").props.placeholder).toBe("10");
      expect(screen.queryByLabelText("Repeticiones de la serie 3")).toBeNull();
    });

    it("undo brings the same set back, with what it had", async () => {
      const { restore } = await setup({ exercises: [three()] });

      await startRemoving();
      await fireEvent.press(removeButton(2));
      const [, options] = mockShowToast.mock.calls[0];
      await act(async () => options.action.onPress());

      expect(restore.mutateAsync).toHaveBeenCalledWith({
        workoutExerciseId: "we-1",
        set: three().sets[1],
      });
    });

    it("cannot remove the only set of an exercise", async () => {
      const { remove } = await setup({ exercises: [bench([makeSet({ id: "s1" })])] });

      expect(screen.getByRole("button", { name: "Eliminar series" })).toBeDisabled();
      await startRemoving();

      expect(screen.queryByRole("button", { name: "Eliminar serie 1" })).toBeNull();
      expect(remove.mutate).not.toHaveBeenCalled();
    });

    it("disables the last remaining set while removing", async () => {
      const { view, remove } = await setup();
      await startRemoving();
      (useWorkoutExercises as jest.Mock).mockReturnValue({
        data: [bench([makeSet({ id: "s1" })])],
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
      });

      await view.rerender(<WorkoutScreen />);
      await fireEvent.press(removeButton(1));

      expect(removeButton(1)).toBeDisabled();
      expect(remove.mutate).not.toHaveBeenCalled();
    });

    it("leaves the mode with Listo, bringing the done checks back", async () => {
      await setup();
      await startRemoving();

      expect(screen.queryByLabelText("Serie 1 hecha")).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "Listo" }));

      expect(screen.getByLabelText("Serie 1 hecha")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Eliminar serie 1" })).toBeNull();
    });
  });

  describe("haptics", () => {
    it("plays the success effect once the workout is finished", async () => {
      await setup();

      await fireEvent.press(screen.getAllByRole("button", { name: "Terminar" })[0]);

      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/workout-summary/[id]",
        params: { id: "w1" },
      });
      expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
      expect(Haptics.notificationAsync).toHaveBeenCalledWith("success");
    });

    it("plays no success effect when finishing fails", async () => {
      await setup({ finish: "error" });

      await fireEvent.press(screen.getAllByRole("button", { name: "Terminar" })[0]);

      expect(mockShowToast).toHaveBeenCalledWith("No se pudo guardar el cambio", { tone: "error" });
      expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    });

    it("gives a light tap when a set is removed", async () => {
      const { remove } = await setup();

      await startRemoving();
      await fireEvent.press(removeButton(2));

      expect(remove.mutate).toHaveBeenCalledWith("s2", expect.anything());
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
      expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    });

    // The set leaves the table at once, so the tap does not wait for the network.
    it("taps right away, before the server answers", async () => {
      const { remove } = await setup({ remove: "pending" });

      await startRemoving();
      await fireEvent.press(removeButton(1));

      expect(remove.mutate).toHaveBeenCalledWith("s1", expect.anything());
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
      expect(mockShowToast).not.toHaveBeenCalled();
    });

    it("still reports a delete that failed", async () => {
      await setup({ remove: "error" });

      await startRemoving();
      await fireEvent.press(removeButton(2));

      expect(mockShowToast).toHaveBeenCalledWith("No se pudo guardar el cambio", { tone: "error" });
    });
  });
});
