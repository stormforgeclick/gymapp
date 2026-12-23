import { act, fireEvent, render, screen } from "@testing-library/react-native";

import type { ProgressSet } from "@/hooks/api/progress/queries";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import {
  useDeleteFinishedSet,
  useDeleteFinishedWorkout,
  useEditFinishedSet,
  useMoveFinishedWorkout,
  useWorkout,
  useWorkoutExercises,
} from "@/hooks/api/workouts";
import type { WorkoutRow } from "@/hooks/api/workouts/queries";
import { makeProgressSession, makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import WorkoutDetailScreen from "..";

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

const mockBack = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, dismissTo: mockDismissTo }),
  useLocalSearchParams: () => ({ id: "w3" }),
}));

// The dialog and the toast are checked through what the screen asks them to show.
const mockDialogShow = jest.fn();
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: mockDialogShow }) }));
const mockToastShow = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToastShow }) }));

jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({
  useWorkout: jest.fn(),
  useWorkoutExercises: jest.fn(),
  useEditFinishedSet: jest.fn(),
  useDeleteFinishedSet: jest.fn(),
  useDeleteFinishedWorkout: jest.fn(),
  useMoveFinishedWorkout: jest.fn(),
}));

// The calendar sheet needs a native runtime; this one says which day it opened on
// and picks a day the way the real one does: it confirms, then closes.
jest.mock("../components/MoveDateSheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      currentDay,
      onConfirm,
      onClose,
    }: {
      currentDay: Date;
      onConfirm: (day: Date) => void;
      onClose: () => void;
    }) => (
      <View testID="move-date-sheet">
        <Text>{`current ${currentDay.getDate()}`}</Text>
        {[17, 22].map((date) => (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={`Elegir ${date}`}
            onPress={() => {
              onConfirm(new Date(2026, 10, date));
              onClose();
            }}
          />
        ))}
        {/* Two confirms before the sheet has gone. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Elegir 17 dos veces"
          onPress={() => {
            onConfirm(new Date(2026, 10, 17));
            onConfirm(new Date(2026, 10, 17));
            onClose();
          }}
        />
      </View>
    ),
  };
});

// Reanimated needs a native runtime; the screen only needs the placeholder to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();
const done = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });

const finishedWorkout: WorkoutRow = {
  id: "w3",
  routine_id: "r1",
  started_at: at(20, 9),
  finished_at: at(20, 9, 52),
};

// The earlier Empuje lifted 600 kg in 2 sets; this one 1120 kg in 3, a bench record.
const sessions = [
  makeProgressSession({
    workout_id: "w1",
    routine_id: "r1",
    gymbro_exercise_id: "bench",
    name: "press banca",
    started_at: at(10, 9),
    finished_at: at(10, 10),
    sets: [done(60, 10)],
  }),
  makeProgressSession({
    workout_id: "w1",
    routine_id: "r1",
    gymbro_exercise_id: "pullup",
    name: "dominadas",
    started_at: at(10, 9),
    finished_at: at(10, 10),
    sets: [done(null, 10)],
  }),
  makeProgressSession({
    workout_id: "w3",
    routine_id: "r1",
    gymbro_exercise_id: "bench",
    name: "press banca",
    started_at: at(20, 9),
    finished_at: at(20, 9, 52),
    sets: [done(70, 8), done(70, 8)],
  }),
  makeProgressSession({
    workout_id: "w3",
    routine_id: "r1",
    gymbro_exercise_id: "pullup",
    name: "dominadas",
    started_at: at(20, 9),
    finished_at: at(20, 9, 52),
    sets: [done(null, 9)],
  }),
];

// Every set logged, including the one left undone.
const exercises = [
  makeWorkoutExercise({
    id: "we-1",
    gymbro_exercise_id: "bench",
    name: "press banca",
    sets: [
      makeSet({ id: "s1", position: 1, weight: 40, reps: 10, completed: true }),
      makeSet({ id: "s2", position: 2, weight: 70, reps: 8, completed: true }),
      makeSet({ id: "s3", position: 3, weight: 70, reps: 8, completed: true }),
      makeSet({ id: "s4", position: 4, weight: 70, reps: 6, completed: false }),
    ],
  }),
  makeWorkoutExercise({
    id: "we-2",
    gymbro_exercise_id: "pullup",
    position: 2,
    name: "dominadas",
    sets: [makeSet({ id: "s5", position: 1, weight: null, reps: 9, completed: true })],
  }),
];

const refetchWorkout = jest.fn();
const refetchExercises = jest.fn();
const refetchSessions = jest.fn();
const editSet = jest.fn();
const deleteSet = jest.fn();
const deleteWorkout = jest.fn();
const moveWorkout = jest.fn();

type Setup = {
  workout?: WorkoutRow | null;
  logged?: typeof exercises;
  loading?: boolean;
  error?: boolean;
};

const setup = async ({
  workout = finishedWorkout,
  logged = exercises,
  loading = false,
  error = false,
}: Setup = {}) => {
  (useWorkout as jest.Mock).mockReturnValue({
    data: loading || error ? undefined : workout,
    isLoading: loading,
    isError: error,
    refetch: refetchWorkout,
  });
  (useWorkoutExercises as jest.Mock).mockReturnValue({
    data: loading ? undefined : logged,
    isLoading: loading,
    isError: false,
    refetch: refetchExercises,
  });
  (useProgressSessions as jest.Mock).mockReturnValue({
    data: loading ? undefined : sessions,
    isLoading: loading,
    isError: false,
    refetch: refetchSessions,
  });
  (useRoutines as jest.Mock).mockReturnValue({
    data: [{ id: "r1", name: "Empuje", color: "#C8FF00", quantity: 2, tags: [], split_id: "s1" }],
  });
  (useEditFinishedSet as jest.Mock).mockReturnValue({ mutate: editSet });
  (useDeleteFinishedSet as jest.Mock).mockReturnValue({ mutate: deleteSet });
  (useDeleteFinishedWorkout as jest.Mock).mockReturnValue({ mutate: deleteWorkout });
  (useMoveFinishedWorkout as jest.Mock).mockReturnValue({ mutate: moveWorkout });
  // "Today" is 29 Nov 2026, so the date needs no year.
  return render(<WorkoutDetailScreen now={new Date(2026, 10, 29, 12)} />);
};

describe("WorkoutDetailScreen", () => {
  beforeEach(() => {
    mockBack.mockReset();
    refetchWorkout.mockReset();
    refetchExercises.mockReset();
    refetchSessions.mockReset();
    mockDismissTo.mockReset();
    mockDialogShow.mockReset();
    mockToastShow.mockReset();
    editSet.mockReset();
    deleteSet.mockReset();
    deleteWorkout.mockReset();
    moveWorkout.mockReset();
  });

  const buttonNames = () =>
    screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);

  const startEditing = () => fireEvent.press(screen.getByRole("button", { name: "Editar entrenamiento" }));

  /** The options of the last dialog the screen opened. */
  const lastDialog = () => mockDialogShow.mock.calls[mockDialogShow.mock.calls.length - 1][0];
  const destructiveAction = () =>
    lastDialog().actions.find((action: { variant?: string }) => action.variant === "destructive");

  it("names the day and the routine of the workout", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Viernes, 20 nov" })).toBeTruthy();
    expect(screen.getByText("Empuje")).toBeTruthy();
  });

  // Deleting a routine empties the workout's link to it; the history row says the same.
  // "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series"
  it("names the day most of the sets were checked, not the day the workout was started", async () => {
    const checkedAt = (day: number, hour: number, minute: number) =>
      makeSet({ id: `s-${day}-${hour}-${minute}`, weight: 70, reps: 8, completed: true, completed_at: at(day, hour, minute) });
    await setup({
      // Started at 23:30 on Friday the 20th; one set before midnight, two after it.
      workout: { ...finishedWorkout, started_at: at(20, 23, 30), finished_at: at(21, 0, 40) },
      logged: [
        makeWorkoutExercise({
          id: "we-1",
          gymbro_exercise_id: "bench",
          name: "press banca",
          sets: [checkedAt(20, 23, 50), checkedAt(21, 0, 10), checkedAt(21, 0, 20), makeSet({ id: "s-pending" })],
        }),
      ],
    });

    expect(screen.getByRole("header", { name: "Sábado, 21 nov" })).toBeTruthy();
  });

  it("names the day the workout was started when its sets have no time", async () => {
    await setup({ workout: { ...finishedWorkout, started_at: at(20, 23, 30), finished_at: at(21, 0, 40) } });

    expect(screen.getByRole("header", { name: "Viernes, 20 nov" })).toBeTruthy();
  });

  it("says the routine was deleted when the workout no longer has one", async () => {
    await setup({ workout: { ...finishedWorkout, routine_id: null } });

    expect(screen.getByText("Rutina eliminada")).toBeTruthy();
    expect(screen.queryByText("Entreno libre")).toBeNull();
  });

  it("goes back to the history", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));

    expect(mockBack).toHaveBeenCalled();
  });

  it("shows the duration, volume and work sets of the workout", async () => {
    await setup();

    expect(screen.getByLabelText("Duración: 52 min")).toBeTruthy();
    expect(screen.getByLabelText("Volumen: 1,1 t")).toBeTruthy();
    expect(screen.getByLabelText("Series: 3")).toBeTruthy();
  });

  // "Uno dice 1,268 min y sus series ocuparon 35."
  it("times the workout up to its last set, not up to when it was finished", async () => {
    const checkedAt = (id: string, minute: number) =>
      makeSet({ id, weight: 70, reps: 8, completed: true, completed_at: at(20, 9, minute) });
    await setup({
      // Finished 1,268 minutes after it started; its sets took 35.
      workout: { ...finishedWorkout, started_at: at(20, 9), finished_at: at(21, 6, 8) },
      logged: [
        makeWorkoutExercise({
          id: "we-1",
          gymbro_exercise_id: "bench",
          name: "press banca",
          sets: [checkedAt("s1", 3), checkedAt("s2", 35), checkedAt("s3", 20), makeSet({ id: "s4" })],
        }),
      ],
    });

    expect(screen.getByLabelText("Duración: 35 min")).toBeTruthy();
  });

  it("compares the workout with the one before of the routine, and lists its records", async () => {
    await setup();

    expect(screen.getByText("+520 kg de volumen y +1 serie vs. la última vez")).toBeTruthy();
    expect(screen.getByLabelText("Récord en Press banca: 70×8, 1RM est. 88,7 kg")).toBeTruthy();
  });

  it("lists every exercise with every set logged, its number and weight × reps", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Press banca" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Dominadas" })).toBeTruthy();
    expect(screen.getByLabelText("Serie 1: 40×10, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 2: 70×8, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 3: 70×8, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 1: ×9, hecha")).toBeTruthy();
    expect(screen.getByText("40×10")).toBeTruthy();
    expect(screen.getAllByText("70×8")).toHaveLength(2);
    expect(screen.getByText("×9")).toBeTruthy();
  });

  it("marks a set that was not done", async () => {
    await setup();

    expect(screen.getByLabelText("Serie 4: 70×6, sin hacer")).toBeTruthy();
    expect(screen.getByText("Sin hacer")).toBeTruthy();
  });

  it("has nothing to edit until edit mode is on", async () => {
    await setup();

    // Only the way back and the way into edit mode can be pressed, and no value sits in a field.
    expect(buttonNames()).toEqual(["Volver", "Editar entrenamiento"]);
    expect(screen.queryByDisplayValue("70")).toBeNull();
    expect(screen.queryByDisplayValue("8")).toBeNull();
    expect(screen.queryByText("Eliminar entrenamiento")).toBeNull();
  });

  it("shows every set in fields with a delete button in edit mode, until Listo", async () => {
    await setup();

    await startEditing();

    expect(screen.getAllByLabelText("Peso de la serie 1, en kilogramos").map((input) => input.props.value)).toEqual([
      "40",
      "",
    ]);
    expect(screen.getAllByLabelText("Repeticiones de la serie 1").map((input) => input.props.value)).toEqual([
      "10",
      "9",
    ]);
    expect(screen.getByLabelText("Peso de la serie 4, en kilogramos").props.value).toBe("70");
    expect(buttonNames().filter((name) => name.startsWith("Eliminar la serie"))).toEqual([
      "Eliminar la serie 1",
      "Eliminar la serie 2",
      "Eliminar la serie 3",
      "Eliminar la serie 4",
      "Eliminar la serie 1",
    ]);
    expect(screen.getByRole("button", { name: "Eliminar entrenamiento" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));

    expect(buttonNames()).toEqual(["Volver", "Editar entrenamiento"]);
    expect(screen.queryByDisplayValue("40")).toBeNull();
  });

  it("saves a corrected weight and reps when the field loses focus", async () => {
    await setup();
    await startEditing();

    const weight = screen.getByLabelText("Peso de la serie 3, en kilogramos");
    await fireEvent.changeText(weight, "72,5");
    expect(editSet).not.toHaveBeenCalled();
    await fireEvent(weight, "blur");

    const reps = screen.getByLabelText("Repeticiones de la serie 4");
    await fireEvent.changeText(reps, "7");
    await fireEvent(reps, "blur");

    expect(editSet).toHaveBeenCalledTimes(2);
    expect(editSet).toHaveBeenCalledWith({ setId: "s3", patch: { weight: 72.5 } }, expect.anything());
    expect(editSet).toHaveBeenCalledWith({ setId: "s4", patch: { reps: 7 } }, expect.anything());
  });

  it("puts back a value that is not a number, and does not save an unchanged one", async () => {
    await setup();
    await startEditing();

    const reps = screen.getByLabelText("Repeticiones de la serie 4");
    await fireEvent.changeText(reps, "6,5");
    await fireEvent(reps, "blur");
    const weight = screen.getByLabelText("Peso de la serie 4, en kilogramos");
    await fireEvent(weight, "blur");

    expect(editSet).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Repeticiones de la serie 4").props.value).toBe("6");
  });

  it("says so when a correction could not be saved", async () => {
    editSet.mockImplementation((_vars, options) => options.onError(new Error("refused")));
    await setup();
    await startEditing();

    const weight = screen.getByLabelText("Peso de la serie 4, en kilogramos");
    await fireEvent.changeText(weight, "72,5");
    await fireEvent(weight, "blur");

    expect(mockToastShow).toHaveBeenCalledWith("No se pudo guardar el cambio", { tone: "error" });
  });

  it("asks before deleting a set, saying it is for good, and then deletes it", async () => {
    await setup();
    await startEditing();

    await fireEvent.press(screen.getByRole("button", { name: "Eliminar la serie 4" }));

    expect(deleteSet).not.toHaveBeenCalled();
    expect(lastDialog()).toMatchObject({
      title: "¿Eliminar la serie 4?",
      message: "Se eliminará para siempre. No podrás deshacerlo ni agregar series a un entrenamiento terminado.",
    });
    expect(lastDialog().actions).toContainEqual({ label: "Cancelar", variant: "cancel" });

    destructiveAction().onPress();

    expect(destructiveAction().label).toBe("Eliminar serie");
    expect(deleteSet).toHaveBeenCalledWith("s4", expect.objectContaining({ onError: expect.any(Function) }));
  });

  it("asks before deleting the workout, then deletes it and goes back to the history", async () => {
    deleteWorkout.mockImplementation((_id, options) => options.onSuccess());
    await setup();
    await startEditing();

    await fireEvent.press(screen.getByRole("button", { name: "Eliminar entrenamiento" }));

    expect(deleteWorkout).not.toHaveBeenCalled();
    expect(lastDialog()).toMatchObject({
      title: "¿Eliminar este entrenamiento?",
      message:
        "Se eliminarán todos sus ejercicios y series, y dejará de contar en tu progreso. No podrás deshacerlo.",
    });
    expect(lastDialog().actions).toContainEqual({ label: "Cancelar", variant: "cancel" });
    expect(mockDismissTo).not.toHaveBeenCalled();

    destructiveAction().onPress();

    expect(deleteWorkout).toHaveBeenCalledWith("w3", expect.anything());
    expect(mockToastShow).toHaveBeenCalledWith("Entrenamiento eliminado");
    expect(mockDismissTo).toHaveBeenCalledWith("/history");
  });

  it("stays and says so when the workout could not be deleted", async () => {
    deleteWorkout.mockImplementation((_id, options) => options.onError(new Error("refused")));
    await setup();
    await startEditing();

    await fireEvent.press(screen.getByRole("button", { name: "Eliminar entrenamiento" }));
    destructiveAction().onPress();

    expect(mockToastShow).toHaveBeenCalledWith("No pudimos eliminar el entrenamiento", { tone: "error" });
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  it("shows the done mark in edit mode without letting it change", async () => {
    await setup();
    await startEditing();

    expect(screen.getAllByLabelText("Serie 1: hecha")).toHaveLength(2);
    expect(screen.getByLabelText("Serie 4: sin hacer")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(buttonNames().some((name) => /hecha|sin hacer/i.test(name))).toBe(false);
  });

  describe("moving it to another day", () => {
    const dateButton = (date: string) => screen.getByRole("button", { name: `Fecha: ${date}` });

    it("opens the calendar from the date in edit mode, on the workout's day", async () => {
      await setup();

      // Outside edit mode the date is only a title.
      expect(screen.queryByRole("button", { name: /^Fecha:/ })).toBeNull();
      await startEditing();
      expect(screen.queryByTestId("move-date-sheet")).toBeNull();

      const date = dateButton("Viernes, 20 nov");
      expect(date.props.accessibilityHint).toBe("Abre un calendario para mover el entrenamiento a otro día");
      await fireEvent.press(date);

      expect(screen.getByTestId("move-date-sheet")).toBeTruthy();
      expect(screen.getByText("current 20")).toBeTruthy();
    });

    it("moves the workout by the days to the chosen one, then shows the new date", async () => {
      moveWorkout.mockImplementation((_days, options) => {
        // What the cache holds once it is moved: three days earlier.
        (useWorkout as jest.Mock).mockReturnValue({
          data: { ...finishedWorkout, started_at: at(17, 9), finished_at: at(17, 9, 52) },
          isLoading: false,
          isError: false,
          refetch: refetchWorkout,
        });
        options.onSuccess();
      });
      await setup();
      await startEditing();

      await fireEvent.press(dateButton("Viernes, 20 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17" }));

      expect(moveWorkout).toHaveBeenCalledWith({ days: -3, expectedStartedAt: at(20, 9) }, expect.anything());
      expect(mockToastShow).toHaveBeenCalledWith("Entrenamiento movido al 17 de noviembre");
      expect(screen.queryByTestId("move-date-sheet")).toBeNull();
      expect(dateButton("Martes, 17 nov")).toBeTruthy();
    });

    // Started at 23:30 on Friday the 20th, but most sets were checked on Saturday the
    // 21st: the day it shows. Saturday to Sunday the 22nd is one day, not two.
    it("counts the days from the day it shows, past local midnight", async () => {
      const checkedAt = (day: number, hour: number, minute: number) =>
        makeSet({ id: `s-${day}-${hour}-${minute}`, weight: 70, reps: 8, completed: true, completed_at: at(day, hour, minute) });
      await setup({
        workout: { ...finishedWorkout, started_at: at(20, 23, 30), finished_at: at(21, 0, 40) },
        logged: [
          makeWorkoutExercise({
            id: "we-1",
            gymbro_exercise_id: "bench",
            name: "press banca",
            sets: [checkedAt(20, 23, 50), checkedAt(21, 0, 10), checkedAt(21, 0, 20)],
          }),
        ],
      });
      await startEditing();

      await fireEvent.press(dateButton("Sábado, 21 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 22" }));

      expect(moveWorkout).toHaveBeenCalledWith({ days: 1, expectedStartedAt: at(20, 23, 30) }, expect.anything());
    });

    it("sends one move for two quick confirms", async () => {
      await setup();
      await startEditing();

      await fireEvent.press(dateButton("Viernes, 20 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17 dos veces" }));

      expect(moveWorkout).toHaveBeenCalledTimes(1);
    });

    it("sends nothing while a move is still being saved", async () => {
      const { rerender } = await setup();
      await startEditing();
      await fireEvent.press(dateButton("Viernes, 20 nov"));
      // With the calendar open, a move is on its way.
      (useMoveFinishedWorkout as jest.Mock).mockReturnValue({ mutate: moveWorkout, isPending: true });
      await rerender(<WorkoutDetailScreen now={new Date(2026, 10, 29, 12)} />);

      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17" }));

      expect(moveWorkout).not.toHaveBeenCalled();
    });

    // "si confirmás otro día mientras el anterior todavía se guarda, se descarta sin aviso"
    it("can't open the calendar while a move is being saved, and can once it is done", async () => {
      const { rerender } = await setup();
      (useMoveFinishedWorkout as jest.Mock).mockReturnValue({ mutate: moveWorkout, isPending: true });
      await startEditing();

      const busy = dateButton("Viernes, 20 nov");
      expect(busy.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true, busy: true }));
      await fireEvent.press(busy);
      expect(screen.queryByTestId("move-date-sheet")).toBeNull();

      (useMoveFinishedWorkout as jest.Mock).mockReturnValue({ mutate: moveWorkout, isPending: false });
      await rerender(<WorkoutDetailScreen now={new Date(2026, 10, 29, 12)} />);

      const free = dateButton("Viernes, 20 nov");
      expect(free.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false, busy: false }));
      await fireEvent.press(free);
      expect(screen.getByTestId("move-date-sheet")).toBeTruthy();
    });

    it("can't open the calendar from the moment a move is sent until it is settled", async () => {
      let settle = () => {};
      moveWorkout.mockImplementation((_move, options) => {
        settle = () => options.onSettled();
      });
      await setup();
      await startEditing();

      await fireEvent.press(dateButton("Viernes, 20 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17" }));

      // Sent, and the hook does not say it is pending yet: the date waits anyway.
      expect(dateButton("Viernes, 20 nov").props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true, busy: true })
      );
      await fireEvent.press(dateButton("Viernes, 20 nov"));
      expect(screen.queryByTestId("move-date-sheet")).toBeNull();

      await act(() => settle());

      expect(dateButton("Viernes, 20 nov").props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: false, busy: false })
      );
      await fireEvent.press(dateButton("Viernes, 20 nov"));
      expect(screen.getByTestId("move-date-sheet")).toBeTruthy();
    });

    // The first try was saved but its answer was lost, so the repeat is refused.
    it("reads the workout again and says the date had already changed when it was already moved", async () => {
      moveWorkout.mockImplementation((_move, options) =>
        options.onError({ code: "P0409", message: "workout was already moved" })
      );
      await setup();
      await startEditing();

      await fireEvent.press(dateButton("Viernes, 20 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17" }));

      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(mockToastShow).toHaveBeenCalledWith("La fecha ya había cambiado; te mostramos la actual.");
      expect(refetchWorkout).toHaveBeenCalled();
      expect(refetchExercises).toHaveBeenCalled();
    });

    it("says so when the workout could not be moved", async () => {
      moveWorkout.mockImplementation((_days, options) => options.onError(new Error("refused")));
      await setup();
      await startEditing();

      await fireEvent.press(dateButton("Viernes, 20 nov"));
      await fireEvent.press(screen.getByRole("button", { name: "Elegir 17" }));

      expect(mockToastShow).toHaveBeenCalledWith("No pudimos mover el entrenamiento", { tone: "error" });
      expect(dateButton("Viernes, 20 nov")).toBeTruthy();
    });
  });

  it("shows placeholders while the workout loads", async () => {
    await setup({ loading: true });

    expect(screen.getByTestId("workout-detail-skeleton")).toBeTruthy();
  });

  it("says so and offers to try again when the workout could not be loaded", async () => {
    await setup({ error: true });

    expect(screen.getByText("No pudimos cargar el entrenamiento")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetchWorkout).toHaveBeenCalled();
    expect(refetchExercises).toHaveBeenCalled();
    expect(refetchSessions).toHaveBeenCalled();
  });

  it("says the workout was not found when there is no such workout", async () => {
    await setup({ workout: null });

    expect(screen.getByText("No encontramos este entrenamiento")).toBeTruthy();
    expect(screen.queryByText("Reintentar")).toBeNull();
  });

  // An open workout belongs on the workout screen, not in the history.
  it("says the workout was not found when it is still open", async () => {
    await setup({ workout: { ...finishedWorkout, finished_at: null } });

    expect(screen.getByText("No encontramos este entrenamiento")).toBeTruthy();
    expect(screen.queryByLabelText("Duración: 52 min")).toBeNull();
  });
});
