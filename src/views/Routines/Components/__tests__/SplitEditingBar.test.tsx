import { fireEvent, render, screen } from "@testing-library/react-native";

import { useSplits } from "@/hooks/api/splits";
import { useSplitEditing } from "@/providers/SplitEditingProvider";
import SplitEditingBar from "../SplitEditingBar";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock("@/providers/SplitEditingProvider", () => ({ useSplitEditing: jest.fn() }));
jest.mock("@/hooks/api/splits", () => ({ useSplits: jest.fn() }));

const finish = jest.fn();
const finishIdle = jest.fn();

const session = (overrides = {}) => ({
  splitId: "s1",
  routineIds: ["r1"],
  startedAt: 1,
  lastChangeAt: 1,
  finishRequested: false,
  ...overrides,
});

const editing = (sessions: ReturnType<typeof session>[], finishing: string[] = []) =>
  (useSplitEditing as jest.Mock).mockReturnValue({
    sessions,
    finish,
    finishIdle,
    isFinishing: (splitId: string) => finishing.includes(splitId),
  });

beforeEach(() => {
  finish.mockReset();
  finishIdle.mockReset();
  (useSplits as jest.Mock).mockReturnValue({
    data: [
      { id: "s1", name: "PPL", privacy: "gymbros" },
      { id: "s2", name: "Torso", privacy: "private" },
    ],
  });
});

// S2, S7: "Editando · Finalizar" at the split layer while a session is open.
describe("SplitEditingBar", () => {
  it("shows nothing while no split is being edited", async () => {
    editing([]);
    await render(<SplitEditingBar />);
    expect(screen.queryByText(/Editando/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows Editando with Finalizar for each split being edited", async () => {
    editing([session(), session({ splitId: "s2" })]);
    await render(<SplitEditingBar />);

    expect(screen.getByText("Editando · PPL")).toBeTruthy();
    expect(screen.getByText("Editando · Torso")).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("button", { name: "Finalizar la edición de PPL y avisar a tus gymbros" })
    );
    expect(finish).toHaveBeenCalledWith("s1");
  });

  it("says it will tell them once back online", async () => {
    editing([session({ finishRequested: true })]);
    await render(<SplitEditingBar />);
    expect(screen.getByText("Avisaremos a tus gymbros cuando vuelvas a tener conexión")).toBeTruthy();
  });

  it("can't be pressed again while it is telling them", async () => {
    editing([session()], ["s1"]);
    await render(<SplitEditingBar />);
    const button = screen.getByRole("button", {
      name: "Finalizar la edición de PPL y avisar a tus gymbros",
    });
    await fireEvent.press(button);
    expect(finish).not.toHaveBeenCalled();
  });

  // S7: focusing the routines screen finishes sessions idle for 30 minutes.
  it("finishes the idle sessions when the screen is focused", async () => {
    editing([]);
    await render(<SplitEditingBar />);
    expect(finishIdle).toHaveBeenCalledTimes(1);
  });
});
