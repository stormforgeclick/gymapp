import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  useImportRoutine,
  useOwnCopy,
  useSharedRoutine,
  useSharedRoutineExercises,
} from "@/hooks/api/gymbros";
import { useActiveSplit } from "@/hooks/api/splits";
import { ToastProvider } from "@/providers/ToastProvider";
import { makeRoutineExercise } from "@/test-utils/factories";
import SharedRoutineScreen from "..";

// The toast animates with Reanimated, whose native side does not exist under Jest.
jest.mock("react-native-worklets", () => jest.requireActual("react-native-worklets/src/mock"));
jest.mock("react-native-reanimated", () => jest.requireActual("react-native-reanimated/mock"));
// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => ({ id: "r1" }),
}));

jest.mock("@/hooks/api/gymbros", () => ({
  useImportRoutine: jest.fn(),
  useOwnCopy: jest.fn(),
  useSharedRoutine: jest.fn(),
  useSharedRoutineExercises: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({ useActiveSplit: jest.fn() }));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const importMutate = jest.fn();

beforeEach(() => {
  mockPush.mockReset();
  importMutate.mockReset();
  (useSharedRoutine as jest.Mock).mockReturnValue({
    data: {
      id: "r1",
      name: "Empuje",
      color: "#00D4FF",
      quantity: 1,
      owner_id: "u-juan",
      owner_user_name: "juan",
      owner_first_name: "Juan",
      owner_last_name: null,
      owner_avatar_url: null,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useSharedRoutineExercises as jest.Mock).mockReturnValue({
    data: [makeRoutineExercise({ id: "a", name: "sentadilla" })],
    isLoading: false,
  });
  (useImportRoutine as jest.Mock).mockReturnValue({ mutate: importMutate, isPending: false });
  (useOwnCopy as jest.Mock).mockReturnValue({ data: null, isLoading: false });
  (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: { name: "Volumen" } });
});

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastProvider>
        <SharedRoutineScreen />
      </ToastProvider>
    </SafeAreaProvider>
  );

describe("SharedRoutine, saving a copy", () => {
  it("offers the normal save when the user has no copy yet", async () => {
    await setup();

    expect(useOwnCopy).toHaveBeenCalledWith("r1");
    expect(screen.queryByText("Ya la tienes")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis rutinas" }));

    expect(importMutate).toHaveBeenCalledWith("r1", expect.anything());
  });

  it("says the user already has it, and opens that copy", async () => {
    (useOwnCopy as jest.Mock).mockReturnValue({ data: "copy-1", isLoading: false });
    await setup();

    expect(screen.getByText("Ya la tienes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar en mis rutinas" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Abrir en mis rutinas" }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: "/routine/[id]", params: { id: "copy-1" } });
    expect(importMutate).not.toHaveBeenCalled();
  });

  it("still saves another copy when asked", async () => {
    (useOwnCopy as jest.Mock).mockReturnValue({ data: "copy-1", isLoading: false });
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar otra copia" }));

    expect(importMutate).toHaveBeenCalledWith("r1", expect.anything());
  });

  it("switches to the saved copy once saved", async () => {
    importMutate.mockImplementation((_id, { onSuccess }) => onSuccess("copy-2"));
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis rutinas" }));

    expect(screen.getByText("Rutina guardada en Volumen")).toBeTruthy();
    expect(screen.getByText("Ya la tienes")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Abrir en mis rutinas" }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/routine/[id]", params: { id: "copy-2" } });
  });

  it("explains when the routine can no longer be copied", async () => {
    importMutate.mockImplementation((_id, { onError }) =>
      onError({ message: "Source routine not found or unavailable" })
    );
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis rutinas" }));

    expect(screen.getByText("Esta rutina ya no está disponible")).toBeTruthy();
  });

  it("keeps the save error for any other failure", async () => {
    importMutate.mockImplementation((_id, { onError }) =>
      onError({ message: "Target split not found or not owned by current user" })
    );
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis rutinas" }));

    expect(screen.getByText("No pudimos guardar la rutina")).toBeTruthy();
  });

  it("waits to know about a copy before offering to save", async () => {
    (useOwnCopy as jest.Mock).mockReturnValue({ data: undefined, isLoading: true });
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar en mis rutinas" }));

    expect(importMutate).not.toHaveBeenCalled();
  });
});

describe("SharedRoutine, planned sets", () => {
  it("shows a rep range with an en dash", async () => {
    (useSharedRoutineExercises as jest.Mock).mockReturnValue({
      data: [
        makeRoutineExercise({
          id: "a",
          name: "sentadilla",
          sets: [{ id: "s1", position: 1, min_reps: 8, max_reps: 12, weight: null }],
        }),
      ],
      isLoading: false,
    });
    await setup();

    expect(screen.getByText("8–12 reps")).toBeTruthy();
    expect(screen.queryByText("8-12 reps")).toBeNull();
  });
});
