import { fireEvent, render, screen, within } from "@testing-library/react-native";

import type { ExerciseMuscles, ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { useActiveSplit, useActiveSplitRoutines } from "@/hooks/api/splits";
import { useActiveWorkout, useLastWorkouts } from "@/hooks/api/workouts";
import { useExerciseMuscles, useProgressSessions } from "@/hooks/api/progress";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { makeProgressSession } from "@/test-utils/factories";
import ProgressScreen from "..";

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

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

jest.mock("@/hooks/api/progress", () => ({
  useProgressSessions: jest.fn(),
  useExerciseMuscles: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({
  useActiveSplit: jest.fn(),
  useActiveSplitRoutines: jest.fn(),
}));
jest.mock("@/hooks/api/workouts", () => ({
  useActiveWorkout: jest.fn(),
  useLastWorkouts: jest.fn(),
}));
jest.mock("@/hooks/useStartRoutineWorkout", () => ({ useStartRoutineWorkout: jest.fn() }));

// Reanimated and the bottom sheet need a native runtime; the screen only needs them to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});
jest.mock("@/components/ui/ActiveWorkoutBanner", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>banner</Text> };
});
jest.mock("../components/ExercisePickerSheet", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      exercises,
      onSelect,
    }: {
      exercises: { exerciseId: string; name: string }[];
      onSelect: (id: string) => void;
    }) => (
      <View testID="picker-sheet">
        {exercises.map((exercise) => (
          <Pressable
            key={exercise.exerciseId}
            accessibilityRole="button"
            accessibilityLabel={`pick ${exercise.name}`}
            onPress={() => onSelect(exercise.exerciseId)}
          />
        ))}
      </View>
    ),
  };
});

// "Today" is Sunday 29 Nov 2026; weeks run Monday to Sunday.
const now = new Date(2026, 10, 29, 12);
const at = (month: number, day: number) => new Date(2026, month - 1, day, 10).toISOString();
const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });
const row = (
  workout: string,
  exercise: string,
  name: string,
  finished: string,
  sets: ProgressSet[]
): ProgressSession =>
  makeProgressSession({
    workout_id: workout,
    gymbro_exercise_id: exercise,
    name,
    started_at: finished,
    finished_at: finished,
    sets,
  });

// Bench goes 80 -> 83.3 -> 86.7 -> 88.7 (1RM), with a record each time after the first.
// Pull-ups are bodyweight. Something was trained in each of the last five weeks.
const sessions = [
  row("b1", "bench", "Press banca", at(10, 12), [set(60, 10)]),
  row("b2", "bench", "Press banca", at(10, 26), [set(62.5, 10)]),
  row("b3", "bench", "Press banca", at(11, 9), [set(65, 10)]),
  row("b4", "bench", "Press banca", at(11, 24), [set(70, 8)]),
  row("s1", "squat", "Sentadilla", at(11, 3), [set(100, 5)]),
  row("s2", "squat", "Sentadilla", at(11, 17), [set(100, 5)]),
  row("p1", "pullup", "Dominadas", at(11, 20), [set(null, 8)]),
  row("p2", "pullup", "Dominadas", at(11, 27), [set(null, 10)]),
];

const routine = (id: string, name: string, quantity: number) => ({
  id,
  name,
  quantity,
  color: "#C8FF00",
  split_id: "split-1",
});
const routines = [routine("r1", "Pierna", 4), routine("r2", "Empuje", 3), routine("r3", "Tirón", 2)];
// Legs were never done, so they are the ones due.
const finished = [
  { routine_id: "r2", finished_at: at(11, 24) },
  { routine_id: "r3", finished_at: at(11, 27) },
];

const start = jest.fn();
const refetch = jest.fn();

type Setup = {
  now?: Date;
  sessions?: ProgressSession[];
  routines?: ReturnType<typeof routine>[] | undefined;
  hasSplit?: boolean;
  activeWorkout?: { id: string } | null;
  loading?: boolean;
  error?: boolean;
  /** The catalog muscles of each exercise (null: not loaded); none by default, so muscle load stays hidden. */
  muscles?: Record<string, ExerciseMuscles> | null;
};

const setup = async ({
  now: today = now,
  sessions: data = sessions,
  routines: routineData = routines,
  hasSplit = true,
  activeWorkout = null,
  loading = false,
  error = false,
  muscles = {},
}: Setup = {}) => {
  (useExerciseMuscles as jest.Mock).mockReturnValue({ data: muscles ?? undefined });
  (useProgressSessions as jest.Mock).mockReturnValue({
    data: loading || error ? undefined : data,
    isLoading: loading,
    isError: error,
    refetch,
  });
  (useActiveSplit as jest.Mock).mockReturnValue({
    activeSplit: hasSplit ? { id: "split-1" } : undefined,
  });
  (useActiveSplitRoutines as jest.Mock).mockReturnValue({ data: routineData });
  (useLastWorkouts as jest.Mock).mockReturnValue({ data: finished });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: activeWorkout });
  (useStartRoutineWorkout as jest.Mock).mockReturnValue({
    start,
    isStarting: false,
    activeRoutineId: null,
  });
  return render(<ProgressScreen now={today} />);
};

describe("ProgressScreen", () => {
  beforeEach(() => {
    mockPush.mockReset();
    start.mockReset();
    refetch.mockReset();
  });

  it("shows the title in capitals, like the other tabs", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "PROGRESO" })).toBeTruthy();
    expect(screen.queryByText("Progreso")).toBeNull();
  });

  it("opens the history of workouts from the header", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Ver historial de entrenos" }));

    expect(mockPush).toHaveBeenCalledWith("/history");
  });

  it("opens the history from its own labelled row", async () => {
    await setup();

    expect(screen.getByText("Historial")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Historial" }));

    expect(mockPush).toHaveBeenCalledWith("/history");
  });

  describe("without data", () => {
    it("shows placeholders while the data loads", async () => {
      await setup({ loading: true });

      expect(screen.getByTestId("progress-skeleton")).toBeTruthy();
    });

    it("says so and offers to try again when the data could not be loaded", async () => {
      await setup({ error: true });

      expect(screen.getByText("No pudimos cargar tu progreso")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
      expect(refetch).toHaveBeenCalled();
    });

    it("invites to start the routine that is due when nothing was trained yet", async () => {
      await setup({ sessions: [] });

      expect(screen.getByText("Tu progreso aparecerá aquí")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Empezar Pierna" }));
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", name: "Pierna" }));
    });

    it("invites to create a routine when there is none to start", async () => {
      await setup({ sessions: [], routines: [] });

      await fireEvent.press(screen.getByRole("button", { name: "Crear una rutina" }));
      expect(mockPush).toHaveBeenCalledWith("/(tabs)/routines");
    });
  });

  describe("this week", () => {
    it("counts the workouts of the week against the routines of the split", async () => {
      await setup();

      expect(screen.getByText("2 de 3")).toBeTruthy();
    });

    it("only counts the workouts when there is no split to take a goal from", async () => {
      await setup({ hasSplit: false });

      expect(screen.getByText("2 entrenamientos")).toBeTruthy();
      expect(screen.queryByText("2 de 3")).toBeNull();
    });

    it("counts the weeks in a row with a workout", async () => {
      await setup();

      expect(screen.getByText("5 semanas seguidas")).toBeTruthy();
    });

    it("offers to train the routine that is due", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("button", { name: "Entrenar Pierna" }));
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }));
    });

    it("shows the workout in progress instead of offering another", async () => {
      await setup({ activeWorkout: { id: "w-open" } });

      expect(screen.getByText("banner")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Entrenar Pierna" })).toBeNull();
    });

    it("tells a screen reader which days were trained", async () => {
      await setup();

      expect(screen.getByLabelText("martes: entrenaste")).toBeTruthy();
      expect(screen.getByLabelText("lunes: sin entrenar")).toBeTruthy();
    });
  });

  describe("progress by exercise", () => {
    it("opens on the exercise trained most often lately", async () => {
      await setup();

      expect(screen.getByRole("button", { name: "Ejercicio: Press banca. Cambiar ejercicio" })).toBeTruthy();
      expect(screen.getByText("88,7 kg")).toBeTruthy();
    });

    it("shows how much the figure changed over the period", async () => {
      await setup();

      expect(screen.getByText("+8,7 kg")).toBeTruthy();
      expect(screen.getByText("en 3 meses")).toBeTruthy();
    });

    it("measures something else when another metric is chosen", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("radio", { name: "Peso máx." }));

      expect(screen.getByText("70 kg")).toBeTruthy();
    });

    it("narrows the change to the period that is chosen", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("radio", { name: "1 m" }));

      expect(screen.getByText("+2 kg")).toBeTruthy();
      expect(screen.getByText("en el último mes")).toBeTruthy();
    });

    it("lists the latest sessions with their sets", async () => {
      await setup();

      expect(screen.getByText("Últimas sesiones")).toBeTruthy();
      expect(screen.getByText("70×8")).toBeTruthy();
      expect(screen.getByText("65×10")).toBeTruthy();
    });

    it("switches to the exercise the person picks", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("button", { name: "Ejercicio: Press banca. Cambiar ejercicio" }));
      await fireEvent.press(screen.getByRole("button", { name: "pick Sentadilla" }));

      expect(screen.getByRole("button", { name: "Ejercicio: Sentadilla. Cambiar ejercicio" })).toBeTruthy();
      expect(screen.getByText("116,7 kg")).toBeTruthy();
    });

    it("asks to train again when there is a single session to draw", async () => {
      await setup({ sessions: [row("b1", "bench", "Press banca", at(11, 24), [set(60, 10)])] });

      expect(screen.getByText("Entrena esto otra vez para ver tu tendencia")).toBeTruthy();
      expect(screen.getByText("80 kg")).toBeTruthy();
      expect(screen.queryByText(/en 3 meses/)).toBeNull();
    });

    describe("the chart's axis", () => {
      // The chart draws once it knows its width, which a real screen reports after layout.
      const measureChart = () =>
        fireEvent(screen.getByRole("image", { name: /Press banca/ }), "layout", {
          nativeEvent: { layout: { width: 320, height: 200, x: 0, y: 0 } },
        });
      // The chart's labels are SVG text, which carries its words in a prop, not as children.
      const chartLabels = () =>
        screen.container
          .queryAll((node) => node.type === "RNSVGTSpan")
          .map((node) => node.props.content);

      // Bench volume runs from 560 to 650 kg, so the axis goes 550, 600, 650.
      it("writes volume the way the readout does", async () => {
        await setup();
        await fireEvent.press(screen.getByRole("radio", { name: "Volumen" }));
        await measureChart();

        expect(screen.getByText("560 kg")).toBeTruthy();
        expect(chartLabels()).toEqual(expect.arrayContaining(["550 kg", "600 kg", "650 kg"]));
      });

      // Max weight runs from 60 to 70 kg.
      it("keeps weights as plain numbers of kilograms", async () => {
        await setup();
        await fireEvent.press(screen.getByRole("radio", { name: "Peso máx." }));
        await measureChart();

        expect(chartLabels()).toEqual(expect.arrayContaining(["60", "65", "70"]));
      });
    });

    it("measures a bodyweight exercise by its repetitions", async () => {
      await setup();
      await fireEvent.press(screen.getByRole("button", { name: "Ejercicio: Press banca. Cambiar ejercicio" }));
      await fireEvent.press(screen.getByRole("button", { name: "pick Dominadas" }));

      expect(screen.getByRole("radio", { name: "Reps máx." })).toBeTruthy();
      expect(screen.queryByRole("radio", { name: "1RM est." })).toBeNull();
      expect(screen.getByText("10 reps")).toBeTruthy();
    });
  });

  describe("recent records", () => {
    it("lists the records of the last 30 days", async () => {
      await setup();

      expect(screen.getByText("Récords recientes")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: /Récord en Press banca/ })).toHaveLength(2);
      expect(screen.getAllByRole("button", { name: /Récord en Dominadas/ })).toHaveLength(1);
    });

    it("leaves out records older than that", async () => {
      await setup();

      // The bench record of 26 Oct is 34 days old; the ones of 9 and 24 Nov are kept.
      expect(screen.getByRole("button", { name: /Récord en Press banca.*24 nov/ })).toBeTruthy();
      expect(screen.getByRole("button", { name: /Récord en Press banca.*9 nov/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Récord en .*26 oct/ })).toBeNull();
    });

    it("shows the exercise of a record on the chart when it is pressed", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("button", { name: /Récord en Dominadas/ }));

      expect(screen.getByRole("button", { name: "Ejercicio: Dominadas. Cambiar ejercicio" })).toBeTruthy();
      expect(screen.getByText("10 reps")).toBeTruthy();
    });

    it("widens the period when the record is older than the one on screen", async () => {
      // On 1 March, "1 m" starts on 1 Feb, but the record of 31 Jan is still among the last 30 days.
      const day = (month: number, date: number) => new Date(2027, month, date, 10).toISOString();
      await setup({
        now: new Date(2027, 2, 1, 12),
        sessions: [
          row("b1", "bench", "Press banca", day(0, 5), [set(60, 10)]),
          row("b2", "bench", "Press banca", day(0, 31), [set(65, 10)]),
        ],
      });
      await fireEvent.press(screen.getByRole("radio", { name: "1 m" }));
      expect(screen.getByText("No hay sesiones en este periodo")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: /Récord en Press banca/ }));

      expect(screen.queryByText("No hay sesiones en este periodo")).toBeNull();
      expect(screen.getByText("86,7 kg")).toBeTruthy();
      expect(screen.getByRole("radio", { name: "Todo", selected: true })).toBeTruthy();
    });

    it("encourages the next workout when there are no recent records", async () => {
      await setup({ sessions: [row("b1", "bench", "Press banca", at(11, 24), [set(60, 10)])] });

      expect(screen.getByText(/Aún no hay récords nuevos/)).toBeTruthy();
    });
  });

  // "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series"
  describe("a workout started late on Sunday and done mostly on Monday", () => {
    // Started at 23:30 on Sunday the 22nd (last week); one set before midnight, two after it.
    // It was only finished on Tuesday morning.
    const checkedAt = (day: number, hour: number, minute: number): ProgressSet => ({
      weight: 70,
      reps: 8,
      completed_at: new Date(2026, 10, day, hour, minute).toISOString(),
    });
    const late = makeProgressSession({
      workout_id: "late",
      gymbro_exercise_id: "bench",
      name: "Press banca",
      started_at: new Date(2026, 10, 22, 23, 30).toISOString(),
      finished_at: new Date(2026, 10, 24, 8, 0).toISOString(),
      sets: [checkedAt(22, 23, 50), checkedAt(23, 0, 10), checkedAt(23, 0, 20)],
    });

    it("counts it on Monday, in this week", async () => {
      await setup({ sessions: [late], hasSplit: false });

      expect(screen.getByLabelText("lunes: entrenaste")).toBeTruthy();
      expect(screen.getByText("1 entrenamiento")).toBeTruthy();
      expect(screen.getByText("Semana del 23 nov: 1 entrenamiento")).toBeTruthy();
    });

    it("puts its session on Monday on the exercise chart", async () => {
      await setup({ sessions: [late] });

      expect(screen.getByLabelText("23 nov: 70×8 · 70×8 · 70×8")).toBeTruthy();
      expect(screen.queryByLabelText(/^2[24] nov/)).toBeNull();
    });
  });

  describe("workouts per week", () => {
    it("says how many workouts the current week has", async () => {
      await setup();

      expect(screen.getByText("Entrenos por semana")).toBeTruthy();
      expect(screen.getByText("Semana del 23 nov: 2 entrenamientos")).toBeTruthy();
    });

    it("says how many another week had when its bar is pressed", async () => {
      await setup();

      await fireEvent.press(screen.getByRole("button", { name: "Semana del 9 nov: 1 entrenamiento" }));

      expect(screen.getAllByText("Semana del 9 nov: 1 entrenamiento").length).toBeGreaterThan(0);
    });
  });

  describe("muscle load", () => {
    const HOUR = 60 * 60 * 1000;
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();
    const checked = (workout: string, exercise: string, count: number, time: string) =>
      makeProgressSession({
        workout_id: workout,
        gymbro_exercise_id: exercise,
        name: exercise,
        started_at: time,
        finished_at: time,
        sets: Array.from({ length: count }, () => ({ weight: 50, reps: 8, completed_at: time })),
        checked_times: Array.from({ length: count }, () => time),
      });

    /** Secondary muscles as the view returns them for an uncorrected exercise: 0.5 each. */
    const half = (...muscles: string[]) => muscles.map((muscle) => ({ muscle, weight: 0.5 }));
    const catalog: Record<string, ExerciseMuscles> = {
      squat: { target: "quads", secondary: half("glutes", "quadriceps") },
      bench: { target: "pectorals", secondary: half("triceps") },
      curl: { target: "biceps", secondary: [] },
    };
    // Legs a lot 60 h ago, chest 20 h ago (still recovering), and biceps well
    // above the 4 weeks before (0.5 a week on average).
    const loadSessions = [
      checked("old-curl", "curl", 2, hoursAgo(15 * 24)),
      checked("legs", "squat", 22, hoursAgo(60)),
      checked("arms", "curl", 2, hoursAgo(60)),
      checked("chest", "bench", 3, hoursAgo(20)),
    ];

    const rows = () => screen.getAllByTestId("muscle-load-row");

    it("lists the muscles trained, the most sets this week first, each read as one label", async () => {
      await setup({ sessions: loadSessions, muscles: catalog });

      expect(screen.getByRole("header", { name: "Carga por músculo" })).toBeTruthy();
      expect(screen.getByText("Estimación a partir de las series que registraste.")).toBeTruthy();
      expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
        "Cuádriceps: 22 series esta semana, 22 directas. Mucho.",
        "Glúteos: 11 series esta semana, 11 indirectas. En rango.",
        "Pecho: 3 series esta semana, 3 directas. Poco. Recuperándose, hace 20 h.",
        "Bíceps: 2 series esta semana, 2 directas. Poco. Subiste rápido.",
        "Tríceps: 1,5 series esta semana, 1,5 indirectas. Poco. Recuperándose, hace 20 h.",
      ]);
    });

    it("shows on each row its sets, its state and its note", async () => {
      await setup({ sessions: loadSessions, muscles: catalog });
      const [quads, glutes, chest, biceps, triceps] = rows();

      expect(within(quads).getByText("Cuádriceps")).toBeTruthy();
      expect(within(quads).getByText("22 series")).toBeTruthy();
      expect(within(quads).getByText("Mucho")).toBeTruthy();
      expect(within(glutes).getByText("En rango")).toBeTruthy();
      // Only from secondary muscles: no direct part.
      expect(within(glutes).getByText("11 indirectas")).toBeTruthy();
      expect(within(glutes).queryByText(/\bdirectas/)).toBeNull();
      expect(within(chest).getByText("Poco")).toBeTruthy();
      expect(within(chest).getByText("Recuperándose · hace 20 h")).toBeTruthy();
      expect(within(biceps).getByText("Subiste rápido")).toBeTruthy();
      expect(within(biceps).queryByText(/Recuperándose/)).toBeNull();
      // One decimal only for a half set.
      expect(within(triceps).getByText("1,5 series")).toBeTruthy();
      expect(screen.queryByText(/sobreentrenad/i)).toBeNull();
    });

    describe("direct and indirect sets", () => {
      const splitCatalog: Record<string, ExerciseMuscles> = {
        press: { target: "delts", secondary: [] },
        dip: { target: "triceps", secondary: half("shoulders") },
      };
      const splitSessions = [
        checked("shoulders", "press", 19, hoursAgo(60)),
        checked("dips", "dip", 21, hoursAgo(60)),
      ];

      it("shows where the sets come from: direct and indirect", async () => {
        await setup({ sessions: splitSessions, muscles: splitCatalog });
        const [shoulders] = rows();

        expect(within(shoulders).getByText("Hombros")).toBeTruthy();
        expect(within(shoulders).getByText("29,5 series")).toBeTruthy();
        expect(within(shoulders).getByText("19 directas · 10,5 indirectas")).toBeTruthy();
      });

      it("shows only the direct sets when there are no indirect ones", async () => {
        await setup({ sessions: splitSessions, muscles: splitCatalog });
        const [, triceps] = rows();

        expect(within(triceps).getByText("21 directas")).toBeTruthy();
        expect(within(triceps).queryByText(/indirectas/)).toBeNull();
      });

      it("reads the split in each row's label", async () => {
        await setup({ sessions: splitSessions, muscles: splitCatalog });

        expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
          "Hombros: 29,5 series esta semana, 19 directas y 10,5 indirectas. Mucho.",
          "Tríceps: 21 series esta semana, 21 directas. Mucho.",
        ]);
      });
    });

    it("lists the adductors on their own and counts the muscles and weights the database gives", async () => {
      await setup({
        sessions: [checked("legs", "adduction", 12, hoursAgo(60)), checked("legs", "legPress", 6, hoursAgo(60))],
        // As the view returns two corrected exercises: an adduction alone, a leg press
        // with the glutes at 0.5 and the hamstrings at 0.25.
        muscles: {
          adduction: { target: "adductors", secondary: [] },
          legPress: {
            target: "quads",
            secondary: [
              { muscle: "glutes", weight: 0.5 },
              { muscle: "hamstrings", weight: 0.25 },
            ],
          },
        },
      });
      const [adductors] = rows();

      expect(within(adductors).getByText("Aductores")).toBeTruthy();
      expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
        "Aductores: 12 series esta semana, 12 directas. En rango.",
        "Cuádriceps: 6 series esta semana, 6 directas. Poco.",
        "Glúteos: 3 series esta semana, 3 indirectas. Poco.",
        "Isquiotibiales: 1,5 series esta semana, 1,5 indirectas. Poco.",
      ]);
    });

    it("asks for the muscles of the exercises of the last 5 weeks only", async () => {
      await setup({
        sessions: [...loadSessions, checked("long-ago", "press", 3, hoursAgo(40 * 24))],
        muscles: catalog,
      });

      const ids = (useExerciseMuscles as jest.Mock).mock.calls.at(-1)?.[0];
      expect([...ids].sort()).toEqual(["bench", "curl", "squat"]);
    });

    it("is hidden while the muscles of the exercises are not there", async () => {
      await setup({ sessions: loadSessions, muscles: null });

      expect(screen.queryByText("Carga por músculo")).toBeNull();
    });

    describe("by calendar week", () => {
      const previous = () => screen.getByRole("button", { name: "Semana anterior" });
      const next = () => screen.getByRole("button", { name: "Semana siguiente" });
      const disabled = (button: ReturnType<typeof previous>) => button.props.accessibilityState?.disabled;
      const shownWeek = () => screen.getByTestId("muscle-load-week").props.children;
      const askedIds = () => [...(useExerciseMuscles as jest.Mock).mock.calls.at(-1)?.[0]].sort();

      it("shows this week, from Monday 00:00 to now, with the way back and no way forward", async () => {
        await setup({
          // Sunday 22 Nov at 23:59 is last week: it is not in this week's sets.
          sessions: [...loadSessions, checked("sunday", "curl", 5, new Date(2026, 10, 22, 23, 59).toISOString())],
          muscles: catalog,
        });

        expect(shownWeek()).toBe("Esta semana");
        expect(disabled(previous())).toBe(false);
        expect(disabled(next())).toBe(true);
        expect(rows()[3].props.accessibilityLabel).toBe("Bíceps: 2 series esta semana, 2 directas. Poco.");
      });

      it("goes back a week: its dates, the muscles trained that week, no recovery", async () => {
        const sessions = [
          ...loadSessions,
          checked("last-week", "bench", 4, new Date(2026, 10, 22, 23, 0).toISOString()),
          checked("last-week-curl", "curl", 3, new Date(2026, 10, 16, 0, 0).toISOString()),
        ];
        await setup({ sessions, muscles: catalog });

        await fireEvent.press(previous());

        expect(shownWeek()).toBe("16 nov – 22 nov");
        expect(screen.getByTestId("muscle-load-week").props.accessibilityLabel).toBe("Semana del 16 nov al 22 nov");
        expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
          "Pecho: 4 series la semana del 16 nov al 22 nov, 4 directas. Poco.",
          // Against its own 4 weeks before: 2 sets on 14 Nov, an average of 0.5.
          "Bíceps: 3 series la semana del 16 nov al 22 nov, 3 directas. Poco. Subiste rápido.",
          "Tríceps: 2 series la semana del 16 nov al 22 nov, 2 indirectas. Poco.",
        ]);
        expect(screen.queryByText(/Recuperándose/)).toBeNull();
        // The muscles of that week and its 4 before: not this week's squats.
        expect(askedIds()).toEqual(["bench", "curl"]);
        expect(disabled(next())).toBe(false);

        await fireEvent.press(next());

        expect(shownWeek()).toBe("Esta semana");
        expect(screen.getByTestId("muscle-load-week").props.accessibilityLabel).toBe("Esta semana");
        expect(rows()).toHaveLength(5);
      });

      it("goes back no further than the week of the first workout", async () => {
        // The first workout is Saturday 14 Nov: the week of Monday 9 Nov, two weeks back.
        await setup({ sessions: loadSessions, muscles: catalog });

        await fireEvent.press(previous());
        await fireEvent.press(previous());

        expect(shownWeek()).toBe("9 nov – 15 nov");
        expect(disabled(previous())).toBe(true);
        expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
          "Bíceps: 2 series la semana del 9 nov al 15 nov, 2 directas. Poco.",
        ]);

        await fireEvent.press(previous());

        expect(shownWeek()).toBe("9 nov – 15 nov");
      });

      it("says so when the week has no sets", async () => {
        await setup({ sessions: loadSessions, muscles: catalog });

        await fireEvent.press(previous());

        expect(shownWeek()).toBe("16 nov – 22 nov");
        expect(screen.getByText("No registraste series en esta semana.")).toBeTruthy();
        expect(screen.queryAllByTestId("muscle-load-row")).toHaveLength(0);
      });

      it("stays reachable after 28 days without training, to look at the weeks before", async () => {
        // Saturday 31 Oct: 29 days ago, four weeks back.
        await setup({ sessions: [checked("old", "squat", 5, hoursAgo(29 * 24))], muscles: catalog });

        expect(screen.getByText("Carga por músculo")).toBeTruthy();
        expect(screen.getByText("No registraste series en esta semana.")).toBeTruthy();
        expect(screen.queryAllByTestId("muscle-load-row")).toHaveLength(0);

        for (let week = 0; week < 4; week += 1) await fireEvent.press(previous());

        expect(shownWeek()).toBe("26 oct – 1 nov");
        expect(rows().map((row) => row.props.accessibilityLabel)).toEqual([
          "Cuádriceps: 5 series la semana del 26 oct al 1 nov, 5 directas. Poco.",
          "Glúteos: 2,5 series la semana del 26 oct al 1 nov, 2,5 indirectas. Poco.",
        ]);
        expect(disabled(previous())).toBe(true);
      });

      it("keeps the card and its arrows while the muscles of a past week load", async () => {
        await setup({ sessions: loadSessions, muscles: catalog });
        (useExerciseMuscles as jest.Mock).mockReturnValue({ data: undefined });

        await fireEvent.press(previous());

        expect(shownWeek()).toBe("16 nov – 22 nov");
        expect(disabled(next())).toBe(false);
        expect(screen.queryByText("No registraste series en esta semana.")).toBeNull();
      });
    });
  });
});
