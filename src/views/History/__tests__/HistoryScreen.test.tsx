import { fireEvent, render, screen } from "@testing-library/react-native";

import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useActiveSplitRoutines } from "@/hooks/api/splits";
import { useActiveWorkout, useLastWorkouts, useWorkoutHistory } from "@/hooks/api/workouts";
import type { HistoryWorkout, WorkoutRow } from "@/hooks/api/workouts/queries";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { makeProgressSession } from "@/test-utils/factories";
import HistoryScreen from "..";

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

// The light theme, where the routine colors are painted darker to stand out.
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush, back: mockBack }) }));

jest.mock("@/hooks/api/progress", () => ({ useProgressSessions: jest.fn() }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/splits", () => ({ useActiveSplitRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({
  useActiveWorkout: jest.fn(),
  useLastWorkouts: jest.fn(),
  useWorkoutHistory: jest.fn(),
}));
jest.mock("@/hooks/useStartRoutineWorkout", () => ({ useStartRoutineWorkout: jest.fn() }));

// Reanimated needs a native runtime; the screen only needs the placeholder to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

// "Today" is Sunday 29 Nov 2026, in the device's own time zone.
const now = new Date(2026, 10, 29, 12);
const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).toISOString();
const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });

const workouts: WorkoutRow[] = [
  { id: "w3", routine_id: "r1", started_at: at(11, 20, 9), finished_at: at(11, 20, 9, 52) },
  { id: "w2", routine_id: null, started_at: at(11, 18, 18), finished_at: at(11, 18, 18, 30) },
  { id: "w1", routine_id: "gone", started_at: at(11, 16, 7), finished_at: at(11, 16, 8) },
];

// w3 did three work sets for 1120 kg; w2 nothing that counts; w1 is not in the data either.
const sessions = [
  makeProgressSession({ workout_id: "w3", gymbro_exercise_id: "bench", sets: [set(70, 8), set(70, 8)] }),
  makeProgressSession({ workout_id: "w3", gymbro_exercise_id: "pullup", sets: [set(null, 9)] }),
];

const routines = [
  { id: "r1", name: "Empuje", color: "#C8FF00", quantity: 2, tags: [], split_id: "s1" },
  { id: "r2", name: "Pierna", color: "#00C8FF", quantity: 4, tags: [], split_id: "s1" },
];

const refetchHistory = jest.fn();
const refetchSessions = jest.fn();
const fetchNextPage = jest.fn();
const start = jest.fn();

type Setup = {
  pages?: (WorkoutRow | HistoryWorkout)[][];
  sessions?: ProgressSession[];
  loading?: boolean;
  error?: boolean;
  sessionsError?: boolean;
  hasNextPage?: boolean;
  dueRoutines?: typeof routines;
};

const setup = async ({
  pages = [workouts],
  sessions: data = sessions,
  loading = false,
  error = false,
  sessionsError = false,
  hasNextPage = false,
  dueRoutines = routines,
}: Setup = {}) => {
  (useWorkoutHistory as jest.Mock).mockReturnValue({
    data: loading || error ? undefined : { pages, pageParams: pages.map(() => null) },
    isLoading: loading,
    isError: error,
    refetch: refetchHistory,
    hasNextPage,
    isFetchingNextPage: false,
    fetchNextPage,
  });
  (useProgressSessions as jest.Mock).mockReturnValue({
    data: loading || sessionsError ? undefined : data,
    isLoading: loading,
    isError: sessionsError,
    refetch: refetchSessions,
  });
  (useRoutines as jest.Mock).mockReturnValue({ data: routines });
  (useActiveSplitRoutines as jest.Mock).mockReturnValue({ data: dueRoutines });
  // Empuje was done last, so Pierna is the one due.
  (useLastWorkouts as jest.Mock).mockReturnValue({
    data: [{ routine_id: "r1", finished_at: at(11, 20, 9, 52) }],
  });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null });
  (useStartRoutineWorkout as jest.Mock).mockReturnValue({
    start,
    isStarting: false,
    activeRoutineId: null,
  });
  return render(<HistoryScreen now={now} />);
};

describe("HistoryScreen", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockBack.mockReset();
    refetchHistory.mockReset();
    refetchSessions.mockReset();
    fetchNextPage.mockReset();
    start.mockReset();
  });

  it("has a title and a way back", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Historial" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockBack).toHaveBeenCalled();
  });

  it("shows each workout with its day, routine, duration, sets and volume", async () => {
    await setup();

    expect(screen.getByText("Viernes, 20 nov")).toBeTruthy();
    expect(screen.getByText("Empuje")).toBeTruthy();
    expect(screen.getByText("52 min · 3 series · 1,1 t")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Viernes, 20 nov, Empuje: 52 min, 3 series, 1,1 t" })
    ).toBeTruthy();
  });

  // "Uno dice 1,268 min y sus series ocuparon 35."
  it("times a workout up to its last set, not up to when it was finished", async () => {
    await setup({
      pages: [
        [
          {
            id: "long",
            routine_id: "r1",
            // Finished 1,268 minutes after it started; its sets took 35.
            started_at: at(11, 20, 9),
            finished_at: at(11, 21, 6, 8),
            completed_times: [at(11, 20, 9, 3), at(11, 20, 9, 35), at(11, 20, 9, 20)],
          },
        ],
      ],
      sessions: [],
    });

    expect(screen.getByText("35 min · 0 series · 0 kg")).toBeTruthy();
  });

  // "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series"
  it("dates a workout by the day most of its sets were checked", async () => {
    await setup({
      pages: [
        [
          {
            id: "late",
            routine_id: "r1",
            // Started at 23:30 on Friday the 20th; one set before midnight, two after it.
            started_at: at(11, 20, 23, 30),
            finished_at: at(11, 21, 0, 40),
            completed_times: [at(11, 20, 23, 50), at(11, 21, 0, 10), at(11, 21, 0, 20)],
          },
        ],
      ],
    });

    expect(screen.getByText("Sábado, 21 nov")).toBeTruthy();
    expect(screen.queryByText("Viernes, 20 nov")).toBeNull();
  });

  it("lists the workouts in the order they arrive, latest first", async () => {
    await setup();

    const rows = screen.getAllByRole("button", { name: /nov,/ });
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      expect.stringMatching(/^Viernes, 20 nov/),
      expect.stringMatching(/^Miércoles, 18 nov/),
      expect.stringMatching(/^Lunes, 16 nov/),
    ]);
  });

  // Every workout starts from a routine; deleting the routine empties the link (ON DELETE
  // SET NULL), so a workout without one had its routine deleted. It used to say "Entreno libre".
  it("says the routine was deleted when the workout has none, with nothing done counting zero", async () => {
    await setup();

    expect(
      screen.getByRole("button", { name: "Miércoles, 18 nov, Rutina eliminada: 30 min, 0 series, 0 kg" })
    ).toBeTruthy();
    expect(screen.queryByText("Entreno libre")).toBeNull();
  });

  it("says the routine was deleted when it no longer exists", async () => {
    await setup();

    expect(screen.getByRole("button", { name: /^Lunes, 16 nov, Rutina eliminada: 60 min/ })).toBeTruthy();
    expect(screen.getAllByText("Rutina eliminada")).toHaveLength(2);
  });

  it("paints the routine color in its light-theme tone", async () => {
    await setup();

    // Empuje is stored as #C8FF00, which the light theme paints as #6B8B00.
    expect(screen.getAllByTestId("history-row-bar")[0]).toHaveStyle({ backgroundColor: "#6B8B00" });
  });

  it("says the year of a workout from another year", async () => {
    const started = new Date(2025, 11, 10, 9).toISOString();
    const finished = new Date(2025, 11, 10, 10).toISOString();
    await setup({ pages: [[{ id: "w0", routine_id: "r1", started_at: started, finished_at: finished }]] });

    expect(screen.getByText("Miércoles, 10 de dic de 2025")).toBeTruthy();
  });

  it("opens the detail of the workout that is pressed", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: /^Viernes, 20 nov/ }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: "/history/[id]", params: { id: "w3" } });
  });

  it("loads the next page at the end of the list", async () => {
    await setup({ hasNextPage: true });

    await fireEvent(screen.getByTestId("history-list"), "onEndReached");

    expect(fetchNextPage).toHaveBeenCalled();
  });

  it("does not ask for more when every workout is loaded", async () => {
    await setup({ hasNextPage: false });

    await fireEvent(screen.getByTestId("history-list"), "onEndReached");

    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it("shows placeholders while the history loads", async () => {
    await setup({ loading: true });

    expect(screen.getByTestId("history-skeleton")).toBeTruthy();
  });

  it("says so and offers to try again when the history could not be loaded", async () => {
    await setup({ error: true });

    expect(screen.getByText("No pudimos cargar tu historial")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetchHistory).toHaveBeenCalled();
    expect(refetchSessions).toHaveBeenCalled();
  });

  it("also fails when the sets and volume could not be loaded", async () => {
    await setup({ sessionsError: true });

    expect(screen.getByText("No pudimos cargar tu historial")).toBeTruthy();
  });

  it("invites to start the routine that is due when there are no workouts yet", async () => {
    await setup({ pages: [[]], sessions: [] });

    expect(screen.getByText("Aún no terminaste ningún entrenamiento")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Empezar Pierna" }));
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: "r2", name: "Pierna" }));
  });

  it("invites to create a routine when there is none to start", async () => {
    await setup({ pages: [[]], sessions: [], dueRoutines: [] });

    await fireEvent.press(screen.getByRole("button", { name: "Crear una rutina" }));
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/routines");
  });
});
