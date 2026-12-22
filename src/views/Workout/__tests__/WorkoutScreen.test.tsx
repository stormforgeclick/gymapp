import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { Text } from "react-native";

import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import {
  useActiveWorkout,
  useAddWorkoutExercise,
  useAddWorkoutSet,
  useDeleteWorkoutSet,
  useDiscardWorkout,
  useFinishWorkout,
  useRestoreWorkoutSet,
  useSwapWorkoutExercise,
  useUpdateWorkoutSet,
  useWorkoutExercises,
  useWorkoutSync,
} from "@/hooks/api/workouts";
import type { WorkoutExercise } from "@/hooks/api/workouts/queries";
import {
  cancelRestNotification,
  enableRestAlerts,
  getRestAlertsPermission,
  scheduleRestNotification,
} from "@/lib/restNotifications";
import { RestTimerProvider } from "@/providers/RestTimerProvider";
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

jest.mock("@/hooks/api/profile", () => ({ useMyProfile: jest.fn(() => ({ data: { rest_timer_seconds: 90 } })) }));
jest.mock("@/lib/restNotifications", () => ({
  scheduleRestNotification: jest.fn(() => Promise.resolve("notif-1")),
  cancelRestNotification: jest.fn(() => Promise.resolve()),
  getRestAlertsPermission: jest.fn(() => Promise.resolve("granted")),
  enableRestAlerts: jest.fn(() => Promise.resolve("granted")),
}));
jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({
  useActiveWorkout: jest.fn(),
  useAddWorkoutExercise: jest.fn(),
  useAddWorkoutSet: jest.fn(),
  useDeleteWorkoutSet: jest.fn(),
  useDiscardWorkout: jest.fn(),
  useFinishWorkout: jest.fn(),
  useRestoreWorkoutSet: jest.fn(),
  useSwapWorkoutExercise: jest.fn(),
  useUpdateWorkoutSet: jest.fn(),
  useWorkoutExercises: jest.fn(),
  useWorkoutSync: jest.fn(),
}));

// The picker has its own tests; here it is a stand-in that shows what it was given and
// chooses "ge-9" the way its mode says: adding it, or handing it over for a swap.
jest.mock("@/views/RoutineDetails/components/ExercisePickerSheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      title,
      addedIds,
      onAdd,
      onPick,
      onClose,
    }: {
      title: string;
      addedIds: ReadonlySet<string>;
      onAdd?: (id: string) => Promise<void>;
      onPick?: (id: string) => void;
      onClose: () => void;
    }) => (
      <View>
        <Text>{title}</Text>
        <Text>{`ya en el entrenamiento: ${[...addedIds].sort().join(",")}`}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="elegir ge-9"
          onPress={() => {
            if (onPick) {
              onPick("ge-9");
              onClose();
            } else {
              onAdd?.("ge-9").catch(() => {});
            }
          }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="cerrar selector" onPress={onClose} />
      </View>
    ),
  };
});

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
  swap?: Outcome;
  /** What adding an exercise answers: its new id, or a failure. */
  addExercise?: () => Promise<string>;
  /** The connection and the changes of this workout still to upload. */
  sync?: { isOnline: boolean; pending: number; uploading: boolean; stuck?: boolean };
};

const bench = (sets = [makeSet({ id: "s1", completed: true }), makeSet({ id: "s2", position: 2, completed: true })]) =>
  makeWorkoutExercise({ id: "we-1", name: "press banca", sets });

const setup = async ({
  exercises = [bench()],
  finish = "success",
  remove = "success",
  swap = "success",
  addExercise = () => Promise.resolve("we-new"),
  sync = { isOnline: true, pending: 0, uploading: false },
}: Setup = {}) => {
  const mutations = {
    updateSet: mutation(),
    finish: mutation(finish),
    remove: mutation(remove),
    restore: mutation(),
    swap: mutation(swap),
    discard: mutation(),
    addExercise: { ...mutation(), mutateAsync: jest.fn(addExercise), isPending: false },
  };
  (useWorkoutSync as jest.Mock).mockReturnValue(sync);
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: { id: "w1", routine_id: null } });
  (useRoutines as jest.Mock).mockReturnValue({ data: [] });
  (useProgressSessions as jest.Mock).mockReturnValue({ data: [] });
  (useWorkoutExercises as jest.Mock).mockReturnValue({
    data: exercises,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useUpdateWorkoutSet as jest.Mock).mockReturnValue(mutations.updateSet);
  (useAddWorkoutSet as jest.Mock).mockReturnValue(mutation());
  (useDeleteWorkoutSet as jest.Mock).mockReturnValue(mutations.remove);
  (useRestoreWorkoutSet as jest.Mock).mockReturnValue(mutations.restore);
  (useFinishWorkout as jest.Mock).mockReturnValue(mutations.finish);
  (useDiscardWorkout as jest.Mock).mockReturnValue(mutations.discard);
  (useAddWorkoutExercise as jest.Mock).mockReturnValue(mutations.addExercise);
  (useSwapWorkoutExercise as jest.Mock).mockReturnValue(mutations.swap);
  // The rest timer lives above the navigator, so it outlives the screen.
  const view = await render(<WorkoutScreen />, { wrapper: RestTimerProvider });
  return { ...mutations, view };
};

// Removing sets is a mode of the table: its trash button turns each row's
// check into a delete button for that row.
const startRemoving = () =>
  fireEvent.press(screen.getByRole("button", { name: "Eliminar series" }));
const removeButton = (n: number) =>
  screen.getByRole("button", { name: `Eliminar serie ${n}` });

describe("WorkoutScreen", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    // The rest is kept on the phone; each test starts without one.
    await AsyncStorage.clear();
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

  // Only this workout changes: the routine stays the same.
  describe("adding an exercise", () => {
    const row = makeWorkoutExercise({
      id: "we-new",
      gymbro_exercise_id: "ge-9",
      position: 2,
      name: "remo con barra",
      sets: [makeSet({ id: "s-new", target_min_reps: null, target_max_reps: null })],
    });
    const showData = (data: WorkoutExercise[]) =>
      (useWorkoutExercises as jest.Mock).mockReturnValue({
        data,
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
      });
    const openAdd = () => fireEvent.press(screen.getByRole("button", { name: "Agregar ejercicio" }));

    it("opens the picker to add, with this workout's exercises already marked", async () => {
      await setup({
        exercises: [bench(), makeWorkoutExercise({ id: "we-2", gymbro_exercise_id: "ge-2", position: 2 })],
      });

      expect(screen.queryByText("AGREGAR AL ENTRENAMIENTO")).toBeNull();
      await openAdd();

      expect(screen.getByText("AGREGAR AL ENTRENAMIENTO")).toBeTruthy();
      expect(screen.getByText("ya en el entrenamiento: ge-1,ge-2")).toBeTruthy();
    });

    it("adds the chosen exercise and then shows it", async () => {
      const { view, addExercise } = await setup();

      await openAdd();
      showData([bench(), row]);
      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));
      });
      await view.rerender(<WorkoutScreen />);

      expect(addExercise.mutateAsync).toHaveBeenCalledTimes(1);
      expect(addExercise.mutateAsync).toHaveBeenCalledWith("ge-9");
      expect(screen.getByText("Remo con barra")).toBeTruthy();
      expect(screen.getByText("EJERCICIO 2 DE 2")).toBeTruthy();
      expect(mockShowToast).toHaveBeenCalledWith("Ejercicio agregado a este entrenamiento");
    });

    it("reports an add that failed and stays on the same exercise", async () => {
      const { addExercise } = await setup({
        addExercise: () => Promise.reject(new Error("offline")),
      });

      await openAdd();
      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));
      });

      expect(addExercise.mutateAsync).toHaveBeenCalledWith("ge-9");
      expect(mockShowToast).toHaveBeenCalledWith("No se pudo agregar el ejercicio", { tone: "error" });
      expect(screen.getByText("EJERCICIO 1 DE 1")).toBeTruthy();
    });
  });

  describe("swapping an exercise", () => {
    const openSwap = () =>
      fireEvent.press(screen.getByRole("button", { name: "Cambiar ejercicio: Press banca" }));

    it("opens the picker to choose a replacement for the exercise on screen", async () => {
      await setup();

      await openSwap();

      expect(screen.getByText("CAMBIAR EJERCICIO")).toBeTruthy();
      expect(screen.getByText("ya en el entrenamiento: ge-1")).toBeTruthy();
    });

    it("swaps the exercise on screen for the chosen one", async () => {
      // The first exercise still has a set to do, so the workout opens on it.
      const { swap } = await setup({
        exercises: [
          bench([makeSet({ id: "s1" })]),
          makeWorkoutExercise({ id: "we-2", gymbro_exercise_id: "ge-2", position: 2 }),
        ],
      });

      await openSwap();
      await fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));

      expect(swap.mutate).toHaveBeenCalledTimes(1);
      expect(swap.mutate).toHaveBeenCalledWith(
        { workoutExerciseId: "we-1", gymbroExerciseId: "ge-9" },
        expect.anything()
      );
      expect(mockShowToast).toHaveBeenCalledWith("Ejercicio cambiado en este entrenamiento");
      expect(screen.queryByText("CAMBIAR EJERCICIO")).toBeNull();
    });

    it("reports a swap that failed", async () => {
      await setup({ swap: "error" });

      await openSwap();
      await fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));

      expect(mockShowToast).toHaveBeenCalledWith("No se pudo cambiar el ejercicio", { tone: "error" });
    });

    it("closing the picker swaps nothing", async () => {
      const { swap } = await setup();

      await openSwap();
      await fireEvent.press(screen.getByRole("button", { name: "cerrar selector" }));

      expect(swap.mutate).not.toHaveBeenCalled();
      expect(screen.queryByText("CAMBIAR EJERCICIO")).toBeNull();
    });
  });

  // What is logged stays on the phone and is sent once there is a connection.
  describe("without connection", () => {
    const offline = (pending = 0) => ({ isOnline: false, pending, uploading: false });
    const pressFinish = () =>
      fireEvent.press(screen.getAllByRole("button", { name: "Terminar" })[0]);

    it("says how many changes are waiting to be uploaded", async () => {
      await setup({ sync: offline(3) });

      expect(screen.getByText("Sin conexión · 3 cambios por subir")).toBeTruthy();
    });

    it("says one change in singular", async () => {
      await setup({ sync: offline(1) });

      expect(screen.getByText("Sin conexión · 1 cambio por subir")).toBeTruthy();
    });

    it("says the sets are kept on the phone when nothing is waiting", async () => {
      await setup({ sync: offline() });

      expect(screen.getByText("Sin conexión · tus series se guardan en el teléfono")).toBeTruthy();
    });

    it("says it is uploading once the connection is back", async () => {
      await setup({ sync: { isOnline: true, pending: 2, uploading: true } });

      expect(screen.getByText("Subiendo cambios…")).toBeTruthy();
    });

    // Even a change sent after a restart, which no screen started, is reported here.
    it("says when queued changes were refused and the workout is read again", async () => {
      await setup({ sync: { isOnline: true, pending: 0, uploading: false } });
      const [workoutId, onRefused] = (useWorkoutSync as jest.Mock).mock.calls[0];

      await act(async () => onRefused());

      expect(workoutId).toBe("w1");
      expect(mockShowToast).toHaveBeenCalledWith(
        "No pudimos subir algunos cambios. Recargamos el entrenamiento.",
        { tone: "error" }
      );
    });

    // A change keeps failing: it is held, and the person learns why Finish waits.
    it("says when changes keep failing to upload, instead of uploading", async () => {
      await setup({ sync: { isOnline: true, pending: 2, uploading: true, stuck: true } });

      expect(
        screen.getByText("No podemos subir tus cambios. Seguimos intentando; no cierres sesión.")
      ).toBeTruthy();
      expect(screen.queryByText("Subiendo cambios…")).toBeNull();
    });

    it("says nothing while online with everything saved", async () => {
      await setup();

      expect(screen.queryByText(/Sin conexión|Subiendo cambios/)).toBeNull();
    });

    it("does not finish offline, and says the sets are kept", async () => {
      const { finish } = await setup({ sync: offline(2) });

      await pressFinish();

      expect(finish.mutate).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledWith(
        "Necesitas conexión para terminar; tus series quedan guardadas"
      );
      expect(mockReplace).not.toHaveBeenCalled();
    });

    // The finish waits behind the changes still being uploaded (see useFinishWorkout).
    it("finishes online while changes are still uploading", async () => {
      const { finish } = await setup({ sync: { isOnline: true, pending: 2, uploading: true } });

      await pressFinish();

      expect(finish.mutate).toHaveBeenCalledWith("w1", expect.anything());
    });

    it("does not discard offline", async () => {
      const { discard } = await setup({ sync: offline(1) });

      await fireEvent.press(screen.getByRole("button", { name: "Salir del entrenamiento" }));
      const leave = mockShowDialog.mock.calls[0][0];
      await act(async () =>
        leave.actions.find((a: { label: string }) => a.label === "Descartar entrenamiento").onPress()
      );
      const confirm = mockShowDialog.mock.calls[1][0];
      await act(async () =>
        confirm.actions.find((a: { variant?: string }) => a.variant === "destructive").onPress()
      );

      expect(discard.mutate).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledWith(
        "Necesitas conexión para descartar el entrenamiento"
      );
    });

    it("queues an exercise added offline and says when it will be added", async () => {
      const { addExercise } = await setup({ sync: offline() });

      await fireEvent.press(screen.getByRole("button", { name: "Agregar ejercicio" }));
      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));
      });

      expect(addExercise.mutateAsync).not.toHaveBeenCalled();
      expect(addExercise.mutate).toHaveBeenCalledWith("ge-9", expect.anything());
      expect(mockShowToast).toHaveBeenCalledWith(
        "Sin conexión: el ejercicio se agregará cuando vuelvas a tener conexión"
      );
      expect(mockShowToast).not.toHaveBeenCalledWith("No se pudo agregar el ejercicio", {
        tone: "error",
      });
    });

    it("queues a swap made offline and says when it will be made", async () => {
      const { swap } = await setup({ sync: offline(), swap: "pending" });

      await fireEvent.press(screen.getByRole("button", { name: "Cambiar ejercicio: Press banca" }));
      await fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));

      expect(swap.mutate).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(
        "Sin conexión: el ejercicio se cambiará cuando vuelvas a tener conexión"
      );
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

  describe("guided set-by-set rest flow", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
      (getRestAlertsPermission as jest.Mock).mockResolvedValue("granted");
      (enableRestAlerts as jest.Mock).mockResolvedValue("granted");
    });

    const ALARM_OFF = "La alarma no sonará: activa las notificaciones.";

    const startResting = async () => {
      const sets = [
        makeSet({ id: "s1", position: 1, target_min_reps: 10 }),
        makeSet({ id: "s2", position: 2, target_min_reps: 10 }),
      ];
      const mutations = await setup({ exercises: [bench(sets)] });
      showData([bench([{ ...sets[0], reps: 10, completed: true }, sets[1]])]);
      await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/2  →" }));
      await mutations.view.rerender(<WorkoutScreen />);
      return mutations;
    };

    it.each(["blocked", "askable"])(
      "warns that the alarm won't ring when permission is %s, enables alerts on press, and keeps counting",
      async (permission) => {
        (getRestAlertsPermission as jest.Mock).mockResolvedValue(permission);
        await startResting();

        expect(await screen.findByText(ALARM_OFF)).toBeTruthy();
        expect(screen.getByText("1:30")).toBeTruthy();

        await act(async () => {
          jest.advanceTimersByTime(15_000);
        });
        expect(screen.getByText("1:15")).toBeTruthy();

        await fireEvent.press(screen.getByRole("button", { name: "Activar alertas" }));
        expect(enableRestAlerts).toHaveBeenCalledWith("Descanso entre series");
        expect(screen.queryByText(ALARM_OFF)).toBeNull();
        expect(screen.getByText("1:15")).toBeTruthy();
      }
    );

    it.each(["granted", "unsupported"])(
      "shows no alarm notice when permission is %s",
      async (permission) => {
        (getRestAlertsPermission as jest.Mock).mockResolvedValue(permission);
        await startResting();
        await act(async () => {});

        expect(screen.getByText("1:30")).toBeTruthy();
        expect(screen.queryByText(ALARM_OFF)).toBeNull();
        expect(screen.queryByRole("button", { name: "Activar alertas" })).toBeNull();
      }
    );

    afterEach(() => {
      jest.useRealTimers();
    });

    const showData = (data: WorkoutExercise[]) =>
      (useWorkoutExercises as jest.Mock).mockReturnValue({
        data,
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
      });

    it("completes set 1, stays on the same exercise, and starts the rest countdown", async () => {
      const sets = [
        makeSet({ id: "s1", position: 1, weight: 60, reps: null, target_min_reps: 10 }),
        makeSet({ id: "s2", position: 2, weight: 60, reps: null, target_min_reps: 10 }),
        makeSet({ id: "s3", position: 3, weight: 60, reps: null, target_min_reps: 10 }),
      ];
      const { updateSet, view } = await setup({ exercises: [bench(sets)] });

      await fireEvent.changeText(screen.getByLabelText("Repeticiones de la serie 1"), "12");
      showData([
        bench([
          { ...sets[0], reps: 12, completed: true },
          sets[1],
          sets[2],
        ]),
      ]);
      await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/3  →" }));
      await view.rerender(<WorkoutScreen />);

      expect(updateSet.mutate).toHaveBeenCalledWith(
        { setId: "s1", patch: { completed: true, reps: 12 } },
        expect.anything()
      );
      expect(screen.getByText("EJERCICIO 1 DE 1")).toBeTruthy();
      expect(screen.getByText("Descanso")).toBeTruthy();
      expect(screen.getByText("1:30")).toBeTruthy();
      // S2 amended (L6): one tap per set — the button keeps naming the set to do.
      expect(screen.getByRole("button", { name: "Siguiente · Serie 2/3  →" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Iniciar serie/ })).toBeNull();
    });

    // S1: the rest-complete alert names the next set and uses the accent color; the permission is never asked here (#67).
    it("tells the rest notification the next set of this exercise and the accent color, without asking for permission", async () => {
      const sets = [
        makeSet({ id: "s1", position: 1, target_min_reps: 10 }),
        makeSet({ id: "s2", position: 2, completed: true, reps: 10 }),
        makeSet({ id: "s3", position: 3, target_min_reps: 10 }),
      ];
      const { view } = await setup({ exercises: [bench(sets)] });
      showData([bench([{ ...sets[0], reps: 10, completed: true }, sets[1], sets[2]])]);
      await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/3  →" }));
      await view.rerender(<WorkoutScreen />);

      expect(scheduleRestNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          seconds: 90,
          subtitle: "Siguiente: Press banca · serie 3",
          color: "#4D6600",
        })
      );
      expect(enableRestAlerts).not.toHaveBeenCalled();
    });

    // S2 (T2): the rest outlives the screen; before, leaving it cancelled the end alert.
    it("keeps the rest alert when the workout screen goes away mid-rest, and shows the same time left on return", async () => {
      const { view } = await startResting();
      expect(screen.getByText("1:30")).toBeTruthy();

      // Another tab or screen takes the workout screen's place.
      await view.rerender(<Text>otra pantalla</Text>);
      expect(screen.queryByText("Descanso")).toBeNull();
      expect(cancelRestNotification).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(20_000);
      });
      expect(cancelRestNotification).not.toHaveBeenCalled();

      await view.rerender(<WorkoutScreen />);
      expect(screen.getByText("Descanso")).toBeTruthy();
      expect(screen.getByText("1:10")).toBeTruthy();
      // The last set of the only exercise: the button finishes the workout.
      expect(screen.getAllByRole("button", { name: "Terminar" })).toHaveLength(2);
    });

    const closeWith = async (label: string) => {
      await fireEvent.press(screen.getByRole("button", { name: "Salir del entrenamiento" }));
      const leave = mockShowDialog.mock.calls[0][0];
      await act(async () =>
        leave.actions.find((a: { label: string }) => a.label === label).onPress()
      );
    };

    it("keeps the rest and its alert when the workout is kept for later", async () => {
      await startResting();

      await closeWith("Seguir después");

      expect(cancelRestNotification).not.toHaveBeenCalled();
      expect(screen.getByText("1:30")).toBeTruthy();
    });

    it("clears the rest and cancels its alert when the workout is discarded", async () => {
      const { discard } = await startResting();

      await closeWith("Descartar entrenamiento");
      const confirm = mockShowDialog.mock.calls[1][0];
      await act(async () =>
        confirm.actions.find((a: { variant?: string }) => a.variant === "destructive").onPress()
      );

      expect(discard.mutate).toHaveBeenCalledWith("w1", expect.anything());
      expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
      expect(screen.queryByText("Descanso")).toBeNull();
    });

    it("clears the rest and cancels its alert when the workout is finished", async () => {
      const { finish } = await startResting();

      await fireEvent.press(screen.getAllByRole("button", { name: "Terminar" })[0]);
      const confirm = mockShowDialog.mock.calls[0][0];
      await act(async () =>
        confirm.actions.find((a: { label: string }) => a.label === "Terminar de todos modos").onPress()
      );

      expect(finish.mutate).toHaveBeenCalledWith("w1", expect.anything());
      expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
      expect(screen.queryByText("Descanso")).toBeNull();
    });

    it("adjusts (-15s / +15s) and skips the rest timer", async () => {
      const sets = [
        makeSet({ id: "s1", position: 1, target_min_reps: 8 }),
        makeSet({ id: "s2", position: 2, target_min_reps: 8 }),
      ];
      const { view } = await setup({ exercises: [bench(sets)] });

      showData([bench([{ ...sets[0], reps: 8, completed: true }, sets[1]])]);
      await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/2  →" }));
      await view.rerender(<WorkoutScreen />);

      expect(screen.getByText("1:30")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Restar 15 segundos al descanso" }));
      expect(screen.getByText("1:15")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Sumar 15 segundos al descanso" }));
      expect(screen.getByText("1:30")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Omitir descanso" }));
      expect(screen.queryByText("Descanso")).toBeNull();
      expect(screen.getAllByRole("button", { name: "Terminar" })).toHaveLength(2);
    });

    // S2 amended (L6): one tap per set, with the button or the row check.
    describe("one tap per set", () => {
      const threeSets = [
        makeSet({ id: "s1", position: 1, target_min_reps: 10 }),
        makeSet({ id: "s2", position: 2, target_min_reps: 10 }),
        makeSet({ id: "s3", position: 3, target_min_reps: 10 }),
      ];
      const done = (set: (typeof threeSets)[number]) => ({ ...set, reps: 10, completed: true });

      // Set 1 is done with the button and its rest is running.
      const restAfterSet1 = async () => {
        const mutations = await setup({ exercises: [bench(threeSets)] });
        showData([bench([done(threeSets[0]), threeSets[1], threeSets[2]])]);
        await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/3  →" }));
        await mutations.view.rerender(<WorkoutScreen />);
        expect(screen.getByText("1:30")).toBeTruthy();
        return mutations;
      };

      const expectRestartedForSet3 = () => {
        expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
        expect(scheduleRestNotification).toHaveBeenCalledTimes(2);
        expect(scheduleRestNotification).toHaveBeenLastCalledWith(
          expect.objectContaining({ seconds: 90, subtitle: "Siguiente: Press banca · serie 3" })
        );
        expect(screen.getByText("Descanso")).toBeTruthy();
        expect(screen.getByText("1:30")).toBeTruthy();
      };

      it("while resting, the button completes the active set and restarts the rest", async () => {
        const { updateSet, view } = await restAfterSet1();
        await act(async () => {
          jest.advanceTimersByTime(30_000);
        });
        expect(screen.getByText("1:00")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Iniciar serie/ })).toBeNull();

        showData([bench([done(threeSets[0]), done(threeSets[1]), threeSets[2]])]);
        await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 2/3  →" }));
        await view.rerender(<WorkoutScreen />);

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: { completed: true, reps: 10 } },
          expect.anything()
        );
        expectRestartedForSet3();
        expect(screen.getAllByRole("button", { name: "Terminar" })).toHaveLength(2);
      });

      it("keeps the finished card, without any tap, until the next set is completed with the button", async () => {
        const { updateSet, view } = await restAfterSet1();
        await act(async () => {
          jest.advanceTimersByTime(90_000);
        });
        expect(screen.getByText("¡Descanso terminado!")).toBeTruthy();
        expect(screen.getByText("Listo para la serie 2")).toBeTruthy();

        // Nothing to confirm: it simply stays.
        await act(async () => {
          jest.advanceTimersByTime(120_000);
        });
        expect(screen.getByText("¡Descanso terminado!")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Iniciar serie/ })).toBeNull();

        showData([bench([done(threeSets[0]), done(threeSets[1]), threeSets[2]])]);
        await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 2/3  →" }));
        await view.rerender(<WorkoutScreen />);

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: { completed: true, reps: 10 } },
          expect.anything()
        );
        expect(screen.queryByText("¡Descanso terminado!")).toBeNull();
        expect(scheduleRestNotification).toHaveBeenCalledTimes(2);
        expect(scheduleRestNotification).toHaveBeenLastCalledWith(
          expect.objectContaining({ seconds: 90, subtitle: "Siguiente: Press banca · serie 3" })
        );
        expect(screen.getByText("1:30")).toBeTruthy();
      });

      it("a row check on a pending set starts the rest naming the next set, on the same exercise", async () => {
        const squat = makeWorkoutExercise({
          id: "we-2",
          gymbro_exercise_id: "ge-2",
          position: 2,
          name: "sentadilla",
          sets: [makeSet({ id: "s4", position: 1 })],
        });
        const { updateSet } = await setup({ exercises: [bench(threeSets), squat] });

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: expect.objectContaining({ completed: true }) },
          expect.anything()
        );
        expect(scheduleRestNotification).toHaveBeenCalledTimes(1);
        expect(scheduleRestNotification).toHaveBeenCalledWith(
          expect.objectContaining({ seconds: 90, subtitle: "Siguiente: Press banca · serie 1" })
        );
        expect(screen.getByText("Descanso")).toBeTruthy();
        expect(screen.getByText("1:30")).toBeTruthy();
        expect(screen.getByText("EJERCICIO 1 DE 2")).toBeTruthy();
      });

      it("a row check while resting restarts the rest with the full time", async () => {
        const { updateSet } = await restAfterSet1();
        await act(async () => {
          jest.advanceTimersByTime(30_000);
        });

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: expect.objectContaining({ completed: true }) },
          expect.anything()
        );
        expectRestartedForSet3();
        expect(screen.getByText("EJERCICIO 1 DE 1")).toBeTruthy();
      });

      it("unchecking a set neither starts nor cancels a rest", async () => {
        const { updateSet } = await restAfterSet1();
        await act(async () => {
          jest.advanceTimersByTime(10_000);
        });

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 1 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s1", patch: { completed: false } },
          expect.anything()
        );
        expect(scheduleRestNotification).toHaveBeenCalledTimes(1);
        expect(cancelRestNotification).not.toHaveBeenCalled();
        expect(screen.getByText("1:20")).toBeTruthy();
      });

      it("unchecking a set starts no rest while idle", async () => {
        const { updateSet } = await setup();

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: { completed: false } },
          expect.anything()
        );
        expect(scheduleRestNotification).not.toHaveBeenCalled();
        expect(screen.queryByText("Descanso")).toBeNull();
      });

      it("checking the last pending set of the workout starts no rest and clears a running one", async () => {
        const sets = [
          makeSet({ id: "s1", position: 1, target_min_reps: 10 }),
          makeSet({ id: "s2", position: 2, target_min_reps: 10 }),
        ];
        const { updateSet, finish, view } = await setup({ exercises: [bench(sets)] });
        showData([bench([done(sets[0]), sets[1]])]);
        await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/2  →" }));
        await view.rerender(<WorkoutScreen />);
        expect(screen.getByText("1:30")).toBeTruthy();

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: expect.objectContaining({ completed: true }) },
          expect.anything()
        );
        expect(scheduleRestNotification).toHaveBeenCalledTimes(1);
        expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
        expect(screen.queryByText("Descanso")).toBeNull();
        // The check never finishes the workout by itself.
        expect(finish.mutate).not.toHaveBeenCalled();
      });

      it("checking the last pending set of the workout while idle starts no rest", async () => {
        await setup({
          exercises: [bench([makeSet({ id: "s1", completed: true, reps: 10 }), makeSet({ id: "s2", position: 2 })])],
        });

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(scheduleRestNotification).not.toHaveBeenCalled();
        expect(screen.queryByText("Descanso")).toBeNull();
      });
    });

    // S2 amended (L5): the rest also runs between exercises; before, it went straight on without one.
    it("starts the rest when the last set of an exercise is done, naming the next exercise, and shows it", async () => {
      const firstSets = [
        makeSet({ id: "s1", position: 1, completed: true, reps: 10 }),
        makeSet({ id: "s2", position: 2, completed: false, target_min_reps: 10 }),
      ];
      const second = makeWorkoutExercise({
        id: "we-2",
        gymbro_exercise_id: "ge-2",
        position: 2,
        name: "sentadilla",
        sets: [makeSet({ id: "s3", position: 1, completed: false, target_min_reps: 8 })],
      });
      const { updateSet, view } = await setup({ exercises: [bench(firstSets), second] });

      showData([
        bench([firstSets[0], { ...firstSets[1], reps: 10, completed: true }]),
        second,
      ]);
      await fireEvent.press(screen.getByRole("button", { name: "Siguiente ejercicio  →" }));
      await view.rerender(<WorkoutScreen />);

      expect(updateSet.mutate).toHaveBeenCalledWith(
        { setId: "s2", patch: { completed: true, reps: 10 } },
        expect.anything()
      );
      expect(screen.getByText("EJERCICIO 2 DE 2")).toBeTruthy();
      expect(screen.getByText("Sentadilla")).toBeTruthy();
      expect(scheduleRestNotification).toHaveBeenCalledTimes(1);
      expect(scheduleRestNotification).toHaveBeenCalledWith(
        expect.objectContaining({ seconds: 90, subtitle: "Siguiente: Sentadilla · serie 1" })
      );
      expect(screen.getByText("Descanso")).toBeTruthy();
      expect(screen.getByText("1:30")).toBeTruthy();
      // S2 amended (L6): the button keeps naming what to do (the squat's only set finishes).
      expect(screen.getAllByRole("button", { name: "Terminar" })).toHaveLength(2);
      expect(screen.queryByRole("button", { name: /Iniciar serie/ })).toBeNull();
    });

    // S2 amended (L5): changing exercise never cuts a running rest.
    describe("across exercises", () => {
      const firstSets = [
        makeSet({ id: "s1", position: 1, target_min_reps: 10 }),
        makeSet({ id: "s2", position: 2, target_min_reps: 10 }),
      ];
      const squat = makeWorkoutExercise({
        id: "we-2",
        gymbro_exercise_id: "ge-2",
        position: 2,
        name: "sentadilla",
        sets: [makeSet({ id: "s3", position: 1, target_min_reps: 8 })],
      });
      const afterSet1 = () => [
        bench([{ ...firstSets[0], reps: 10, completed: true }, firstSets[1]]),
        squat,
      ];

      // Set 1 of the bench is done and its rest is running.
      const restOnBench = async (options: Setup = {}) => {
        const mutations = await setup({ exercises: [bench(firstSets), squat], ...options });
        showData(afterSet1());
        await fireEvent.press(screen.getByRole("button", { name: "Siguiente · Serie 1/2  →" }));
        await mutations.view.rerender(<WorkoutScreen />);
        expect(screen.getByText("1:30")).toBeTruthy();
        return mutations;
      };

      const expectRestKept = (time = "1:30") => {
        expect(cancelRestNotification).not.toHaveBeenCalled();
        expect(screen.getByText("Descanso")).toBeTruthy();
        expect(screen.getByText(time)).toBeTruthy();
      };

      it("keeps the rest when another exercise is selected", async () => {
        await restOnBench();
        await act(async () => {
          jest.advanceTimersByTime(10_000);
        });

        await fireEvent.press(screen.getByRole("button", { name: "sentadilla, ejercicio 2 de 2" }));

        expect(screen.getByText("EJERCICIO 2 DE 2")).toBeTruthy();
        expectRestKept("1:20");
        expect(screen.getAllByRole("button", { name: "Terminar" })).toHaveLength(2);
      });

      it("keeps a ready rest when another exercise is selected", async () => {
        await restOnBench();
        await act(async () => {
          jest.advanceTimersByTime(90_000);
        });
        expect(screen.getByText("¡Descanso terminado!")).toBeTruthy();

        await fireEvent.press(screen.getByRole("button", { name: "sentadilla, ejercicio 2 de 2" }));

        expect(screen.getByText("EJERCICIO 2 DE 2")).toBeTruthy();
        expect(screen.getByText("¡Descanso terminado!")).toBeTruthy();
      });

      it("keeps the rest when an exercise is added", async () => {
        const { view, addExercise } = await restOnBench();
        const row = makeWorkoutExercise({
          id: "we-new",
          gymbro_exercise_id: "ge-9",
          position: 3,
          name: "remo con barra",
          sets: [makeSet({ id: "s-new" })],
        });

        await fireEvent.press(screen.getByRole("button", { name: "Agregar ejercicio" }));
        showData([...afterSet1(), row]);
        await act(async () => {
          fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));
        });
        await view.rerender(<WorkoutScreen />);

        expect(addExercise.mutateAsync).toHaveBeenCalledWith("ge-9");
        expect(screen.getByText("Remo con barra")).toBeTruthy();
        expectRestKept();
      });

      it("keeps the rest when an exercise is added offline", async () => {
        const { addExercise } = await restOnBench({
          sync: { isOnline: false, pending: 0, uploading: false },
        });

        await fireEvent.press(screen.getByRole("button", { name: "Agregar ejercicio" }));
        await act(async () => {
          fireEvent.press(screen.getByRole("button", { name: "elegir ge-9" }));
        });

        expect(addExercise.mutate).toHaveBeenCalledWith("ge-9", expect.anything());
        expectRestKept();
      });

      it("moves on with the primary button when the exercise has no set left, starting no rest", async () => {
        await setup({
          exercises: [bench(), squat],
        });
        // The bench is complete, so the workout opens on the squat; go back to it.
        await fireEvent.press(screen.getByRole("button", { name: "press banca, ejercicio 1 de 2, completo" }));

        await fireEvent.press(screen.getByRole("button", { name: "Siguiente ejercicio  →" }));

        expect(screen.getByText("EJERCICIO 2 DE 2")).toBeTruthy();
        expect(scheduleRestNotification).not.toHaveBeenCalled();
        expect(cancelRestNotification).not.toHaveBeenCalled();
        expect(screen.queryByText("Descanso")).toBeNull();
      });

      // S2 amended (L6): the check restarts the rest, naming the next exercise, and stays put.
      it("restarts the rest naming the next exercise when the last set of an exercise is checked in its row", async () => {
        const { updateSet } = await restOnBench();
        await act(async () => {
          jest.advanceTimersByTime(10_000);
        });

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(updateSet.mutate).toHaveBeenLastCalledWith(
          { setId: "s2", patch: expect.objectContaining({ completed: true }) },
          expect.anything()
        );
        expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
        expect(scheduleRestNotification).toHaveBeenCalledTimes(2);
        expect(scheduleRestNotification).toHaveBeenLastCalledWith(
          expect.objectContaining({ seconds: 90, subtitle: "Siguiente: Sentadilla · serie 1" })
        );
        expect(screen.getByText("1:30")).toBeTruthy();
        expect(screen.getByText("EJERCICIO 1 DE 2")).toBeTruthy();
      });

      it("restarts a ready rest when a set is checked in its row", async () => {
        await restOnBench();
        await act(async () => {
          jest.advanceTimersByTime(90_000);
        });
        expect(screen.getByText("¡Descanso terminado!")).toBeTruthy();

        await fireEvent.press(screen.getByRole("checkbox", { name: "Serie 2 hecha" }));

        expect(screen.queryByText("¡Descanso terminado!")).toBeNull();
        expect(screen.getByText("Descanso")).toBeTruthy();
        expect(screen.getByText("1:30")).toBeTruthy();
        expect(scheduleRestNotification).toHaveBeenCalledTimes(2);
        expect(screen.getByText("EJERCICIO 1 DE 2")).toBeTruthy();
      });
    });

    it("finishes the workout directly when completing the last set of the last exercise", async () => {
      const sets = [
        makeSet({ id: "s1", position: 1, completed: true, reps: 10 }),
        makeSet({ id: "s2", position: 2, completed: false, target_min_reps: 10 }),
      ];
      const { finish, updateSet } = await setup({ exercises: [bench(sets)] });

      await fireEvent.press(screen.getAllByRole("button", { name: "Terminar" })[1]);

      expect(updateSet.mutate).toHaveBeenCalledWith(
        { setId: "s2", patch: { completed: true, reps: 10 } },
        expect.anything()
      );
      expect(mockShowDialog).not.toHaveBeenCalled();
      expect(finish.mutate).toHaveBeenCalledWith("w1", expect.anything());
      // The last exercise ends the workout: no rest after it.
      expect(scheduleRestNotification).not.toHaveBeenCalled();
      expect(screen.queryByText("Descanso")).toBeNull();
    });
  });
});
