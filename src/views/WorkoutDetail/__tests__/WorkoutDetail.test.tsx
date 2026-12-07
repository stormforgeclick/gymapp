import { fireEvent, render, screen } from "@testing-library/react-native";

import type { ProgressSet } from "@/hooks/api/progress/queries";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useWorkout, useWorkoutExercises } from "@/hooks/api/workouts";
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
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: "w3" }),
}));

jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({ useWorkout: jest.fn(), useWorkoutExercises: jest.fn() }));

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

// Every set logged, including the warm-up and the one left undone.
const exercises = [
  makeWorkoutExercise({
    id: "we-1",
    gymbro_exercise_id: "bench",
    name: "press banca",
    sets: [
      makeSet({ id: "s1", position: 1, weight: 40, reps: 10, completed: true, set_type: "warmup" }),
      makeSet({ id: "s2", position: 2, weight: 70, reps: 8, completed: true }),
      makeSet({ id: "s3", position: 3, weight: 70, reps: 8, completed: true }),
      makeSet({ id: "s4", position: 4, weight: 70, reps: 6, completed: false, set_type: "failure" }),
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

type Setup = {
  workout?: WorkoutRow | null;
  loading?: boolean;
  error?: boolean;
};

const setup = async ({ workout = finishedWorkout, loading = false, error = false }: Setup = {}) => {
  (useWorkout as jest.Mock).mockReturnValue({
    data: loading || error ? undefined : workout,
    isLoading: loading,
    isError: error,
    refetch: refetchWorkout,
  });
  (useWorkoutExercises as jest.Mock).mockReturnValue({
    data: loading ? undefined : exercises,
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
  // "Today" is 29 Nov 2026, so the date needs no year.
  return render(<WorkoutDetailScreen now={new Date(2026, 10, 29, 12)} />);
};

describe("WorkoutDetailScreen", () => {
  beforeEach(() => {
    mockBack.mockReset();
    refetchWorkout.mockReset();
    refetchExercises.mockReset();
    refetchSessions.mockReset();
  });

  it("names the day and the routine of the workout", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Viernes, 20 nov" })).toBeTruthy();
    expect(screen.getByText("Empuje")).toBeTruthy();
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

  it("compares the workout with the one before of the routine, and lists its records", async () => {
    await setup();

    expect(screen.getByText("+520 kg de volumen y +1 serie vs. la última vez")).toBeTruthy();
    expect(screen.getByLabelText("Récord en Press banca: 70×8, 1RM est. 88,7 kg")).toBeTruthy();
  });

  it("lists every exercise with every set logged, its label and weight × reps", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Press banca" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Dominadas" })).toBeTruthy();
    expect(screen.getByLabelText("Serie W, calentamiento: 40×10, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 1, normal: 70×8, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 2, normal: 70×8, hecha")).toBeTruthy();
    expect(screen.getByLabelText("Serie 1, normal: ×9, hecha")).toBeTruthy();
    expect(screen.getByText("W")).toBeTruthy();
    expect(screen.getByText("40×10")).toBeTruthy();
    expect(screen.getAllByText("70×8")).toHaveLength(2);
    expect(screen.getByText("×9")).toBeTruthy();
  });

  it("marks a set that was not done", async () => {
    await setup();

    expect(screen.getByLabelText("Serie F, al fallo: 70×6, sin hacer")).toBeTruthy();
    expect(screen.getByText("Sin hacer")).toBeTruthy();
  });

  it("has nothing to edit", async () => {
    await setup();

    // The only thing to press is the way back, and no value sits in a field.
    expect(screen.getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual(["Volver"]);
    expect(screen.queryByDisplayValue("70")).toBeNull();
    expect(screen.queryByDisplayValue("8")).toBeNull();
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
