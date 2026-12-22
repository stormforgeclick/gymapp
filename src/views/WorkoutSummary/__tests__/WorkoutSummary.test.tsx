import { fireEvent, render, screen } from "@testing-library/react-native";

import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useWorkout } from "@/hooks/api/workouts";
import { makeProgressSession } from "@/test-utils/factories";
import WorkoutSummaryScreen from "..";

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

const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, dismissTo: mockDismissTo }),
  useLocalSearchParams: () => ({ id: "w3" }),
}));

jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({ useWorkout: jest.fn() }));

// Reanimated needs a native runtime; the screen only needs the placeholder to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

const at = (day: number) => new Date(Date.UTC(2026, 10, day, 10)).toISOString();
const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });
const row = (workout: string, exercise: string, name: string, day: number, sets: ProgressSet[]) =>
  makeProgressSession({
    workout_id: workout,
    routine_id: "r1",
    gymbro_exercise_id: exercise,
    name,
    started_at: at(day),
    finished_at: at(day),
    sets,
  });

const finishedWorkout = {
  id: "w3",
  routine_id: "r1",
  started_at: new Date(Date.UTC(2026, 10, 20, 9, 8)).toISOString(),
  finished_at: at(20),
};

// Bench beats its earlier best; pull-ups do one rep less than last time.
// The previous Empuje workout lifted 600 kg in 2 sets; this one 1120 kg in 3.
const sessions = [
  row("w1", "bench", "press banca", 10, [set(60, 10)]),
  row("w1", "pullup", "dominadas", 10, [set(null, 10)]),
  row("w3", "bench", "press banca", 20, [set(70, 8), set(70, 8)]),
  row("w3", "pullup", "dominadas", 20, [set(null, 9)]),
];

const refetchWorkout = jest.fn();
const refetchSessions = jest.fn();

type Setup = {
  sessions?: ProgressSession[];
  loading?: boolean;
  error?: boolean;
};

const setup = async ({ sessions: data = sessions, loading = false, error = false }: Setup = {}) => {
  (useWorkout as jest.Mock).mockReturnValue({
    data: loading ? undefined : finishedWorkout,
    isLoading: loading,
    isError: false,
    refetch: refetchWorkout,
  });
  (useProgressSessions as jest.Mock).mockReturnValue({
    data: loading || error ? undefined : data,
    isLoading: loading,
    isFetching: loading,
    isError: error,
    refetch: refetchSessions,
  });
  (useRoutines as jest.Mock).mockReturnValue({
    data: [{ id: "r1", name: "Empuje", color: "#C8FF00", quantity: 2, tags: [], split_id: "s1" }],
  });
  return render(<WorkoutSummaryScreen />);
};

describe("WorkoutSummaryScreen", () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockDismissTo.mockReset();
    refetchWorkout.mockReset();
    refetchSessions.mockReset();
  });

  it("says the workout was saved, with its routine", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Entrenamiento guardado" })).toBeTruthy();
    expect(screen.getByText("Empuje")).toBeTruthy();
  });

  it("shows the duration, volume and sets of the workout", async () => {
    await setup();

    expect(screen.getByLabelText("Duración: 52 min")).toBeTruthy();
    expect(screen.getByLabelText("Volumen: 1,1 t")).toBeTruthy();
    expect(screen.getByLabelText("Series: 3")).toBeTruthy();
  });

  // "Uno dice 1,268 min y sus series ocuparon 35."
  it("times the workout up to its last set, not up to when it was finished", async () => {
    const start = Date.parse(finishedWorkout.started_at);
    const minutes = (count: number) => new Date(start + count * 60_000).toISOString();
    (useWorkout as jest.Mock).mockReturnValue({
      data: { ...finishedWorkout, finished_at: minutes(1268) },
      isLoading: false,
      isError: false,
      refetch: refetchWorkout,
    });
    (useProgressSessions as jest.Mock).mockReturnValue({
      data: sessions.map((session) =>
        session.workout_id === "w3"
          ? { ...session, checked_times: [minutes(3), minutes(20), minutes(35)] }
          : session
      ),
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: refetchSessions,
    });
    (useRoutines as jest.Mock).mockReturnValue({ data: [] });
    await render(<WorkoutSummaryScreen />);

    expect(screen.getByLabelText("Duración: 35 min")).toBeTruthy();
  });

  it("compares the workout with the last one of the routine", async () => {
    await setup();

    expect(screen.getByText("+520 kg de volumen y +1 serie vs. la última vez")).toBeTruthy();
  });

  it("lists the records beaten in the workout", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Récords" })).toBeTruthy();
    expect(screen.getByLabelText("Récord en Press banca: 70×8, 1RM est. 88,7 kg")).toBeTruthy();
    expect(screen.queryByLabelText(/Récord en Dominadas/)).toBeNull();
  });

  it("leaves the records out when none was beaten", async () => {
    await setup({ sessions: [row("w3", "bench", "press banca", 20, [set(70, 8)])] });

    expect(screen.queryByRole("header", { name: "Récords" })).toBeNull();
    expect(screen.queryByText(/vs. la última vez/)).toBeNull();
  });

  it("lists each exercise with its sets, best set and the change since last time", async () => {
    await setup();

    expect(screen.getByText("2 series · Mejor serie 70×8")).toBeTruthy();
    expect(screen.getByLabelText("Subió 8,7 kg vs. la última vez")).toBeTruthy();
    expect(screen.getByText("1 serie · Mejor serie ×9")).toBeTruthy();
    expect(screen.getByLabelText("Bajó 1 rep vs. la última vez")).toBeTruthy();
  });

  it("says so when nothing was done, still with the duration", async () => {
    await setup({ sessions: [] });

    expect(screen.getByText("No registraste series en este entrenamiento")).toBeTruthy();
    expect(screen.getByText("Duración: 52 min")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Listo" })).toBeTruthy();
  });

  it("shows placeholders while the data loads", async () => {
    await setup({ loading: true });

    expect(screen.getByTestId("summary-skeleton")).toBeTruthy();
  });

  it("offers to try again when the data could not be loaded, and still lets the person leave", async () => {
    await setup({ error: true });

    expect(screen.getByText("No pudimos cargar el resumen")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetchSessions).toHaveBeenCalled();
    expect(refetchWorkout).toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)");
  });

  it("goes back home when the person is done", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));

    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)");
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
