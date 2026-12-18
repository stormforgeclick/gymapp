import { fireEvent, render, screen } from "@testing-library/react-native";

import { makeProgressSession } from "@/test-utils/factories";
import { trainedExercises } from "@/lib/progress";
import ExercisePickerList from "../components/ExercisePickerList";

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

const at = (month: number, day: number) => new Date(2026, month - 1, day, 10).toISOString();
const row = (workout: string, exercise: string, name: string, finished: string, weight: number) =>
  makeProgressSession({
    workout_id: workout,
    gymbro_exercise_id: exercise,
    name,
    finished_at: finished,
    sets: [{ weight, reps: 10 }],
  });

// Bench improved over its two sessions, squat got worse, and pull-ups were done once.
const exercises = trainedExercises([
  row("w1", "bench", "Press banca", at(11, 1), 60),
  row("w2", "bench", "Press banca", at(11, 8), 65),
  row("w1", "squat", "Sentadilla", at(11, 1), 100),
  row("w2", "squat", "Sentadilla", at(11, 8), 90),
  row("w3", "pullup", "Dominadas", at(11, 15), 0),
]);

const setup = async (props: Partial<React.ComponentProps<typeof ExercisePickerList>> = {}) => {
  const onSelect = jest.fn();
  const view = await render(
    <ExercisePickerList
      exercises={exercises}
      selectedId="bench"
      onSelect={onSelect}
      {...props}
    />
  );
  return { ...view, onSelect };
};

describe("ExercisePickerList", () => {
  it("lists what was trained, with the number of sessions and the latest figure", async () => {
    await setup();

    expect(screen.getByText("Press banca")).toBeTruthy();
    expect(screen.getByText("Sentadilla")).toBeTruthy();
    expect(screen.getByText("Dominadas")).toBeTruthy();
    expect(screen.getAllByText("2 sesiones")).toHaveLength(2);
    expect(screen.getByText("1 sesión")).toBeTruthy();
    expect(screen.getByText("86,7 kg")).toBeTruthy();
  });

  it("tells a screen reader how each exercise is going", async () => {
    await setup();

    expect(
      screen.getByRole("button", { name: "Press banca, 2 sesiones, 86,7 kg, Mejorando" })
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sentadilla, 2 sesiones, 120 kg, Bajó" })).toBeTruthy();
  });

  it("says which exercise is the one on the chart", async () => {
    await setup({ selectedId: "squat" });

    expect(
      screen.getByRole("button", { name: /^Sentadilla/, selected: true })
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Press banca/, selected: false })).toBeTruthy();
  });

  it("hands over the exercise that is pressed", async () => {
    const { onSelect } = await setup();

    await fireEvent.press(screen.getByRole("button", { name: /^Sentadilla/ }));

    expect(onSelect).toHaveBeenCalledWith("squat");
  });

  it("narrows the list as the person types, ignoring capitals and accents", async () => {
    await setup();

    await fireEvent.changeText(screen.getByLabelText("Buscar ejercicio"), "SENTA");

    expect(screen.getByText("Sentadilla")).toBeTruthy();
    expect(screen.queryByText("Press banca")).toBeNull();
    expect(screen.queryByText("Dominadas")).toBeNull();
  });

  // S3: the search is left to the native field, so typing mid-word keeps the cursor.
  it("leaves the search to the field: it starts empty and shows what is typed", async () => {
    await setup();
    const search = screen.getByLabelText("Buscar ejercicio");

    expect(search.props.value).toBeUndefined();
    expect(search.props.defaultValue).toBe("");
    await fireEvent.changeText(search, "press");
    expect(search).toHaveDisplayValue("press");
  });

  it("says so when nothing matches", async () => {
    await setup();

    await fireEvent.changeText(screen.getByLabelText("Buscar ejercicio"), "zzz");

    expect(screen.getByText("Ningún ejercicio coincide")).toBeTruthy();
  });
});
