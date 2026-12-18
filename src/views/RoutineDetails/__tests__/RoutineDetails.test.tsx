import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  useReorderRoutineExercises,
  useReplaceRoutineExerciseSets,
  useRoutineExercises,
  useSwapRoutineExercise,
} from "@/hooks/api/routineExercises";
import { deleteRoutineExercise } from "@/hooks/api/routineExercises/queries";
import { useRoutineAuthor } from "@/hooks/api/gymbros";
import { useRoutineCopyUpdate, useRoutines, useUpdateRoutineCopy } from "@/hooks/api/routines";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { DialogProvider } from "@/providers/DialogProvider";
import { ToastProvider } from "@/providers/ToastProvider";
import { makeRoutineExercise } from "@/test-utils/factories";
import RoutineDetail from "..";

// The toast and the list animate with Reanimated, whose native side (and the one of
// its worklets package) does not exist under Jest. Both ship a mock for it.
jest.mock("react-native-worklets", () => jest.requireActual("react-native-worklets/src/mock"));
jest.mock("react-native-reanimated", () => jest.requireActual("react-native-reanimated/mock"));
// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
// The preferences provider and the reorder hint read the device storage.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => ({ id: "r1" }),
}));

jest.mock("@/hooks/api/routineExercises", () => ({
  useRoutineExercises: jest.fn(),
  useReplaceRoutineExerciseSets: jest.fn(),
  useReorderRoutineExercises: jest.fn(),
  useSwapRoutineExercise: jest.fn(),
}));
jest.mock("@/hooks/api/routineExercises/queries", () => ({
  deleteRoutineExercise: jest.fn(),
}));
jest.mock("@/hooks/api/routines", () => ({
  useRoutines: jest.fn(),
  useRoutineCopyUpdate: jest.fn(),
  useUpdateRoutineCopy: jest.fn(),
}));
jest.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: "me" } }, isLoading: false }),
}));
jest.mock("@/hooks/api/gymbros", () => ({ useRoutineAuthor: jest.fn() }));
jest.mock("@/hooks/useStartRoutineWorkout", () => ({ useStartRoutineWorkout: jest.fn() }));

// The sortable list needs a native runtime. This one lays out every card in order and
// keeps its props, so a test can finish a drag the way the list reports it.
let mockGridProps: {
  data: unknown[];
  onDragEnd: (params: { data: unknown[]; fromIndex: number; toIndex: number }) => void;
};
jest.mock("react-native-sortables", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: {
      Grid: (props: {
        data: unknown[];
        renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
        keyExtractor: (item: unknown) => string;
        onDragEnd: typeof mockGridProps.onDragEnd;
      }) => {
        mockGridProps = props;
        return (
          <View>
            {props.data.map((item, index) => (
              <View key={props.keyExtractor(item)}>{props.renderItem({ item, index })}</View>
            ))}
          </View>
        );
      },
    },
  };
});
jest.mock("../components/DragHandle", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/AddExercisesSheet", () => ({ __esModule: true, default: () => null }));
// The edit sheet is tested on its own; here it only keeps what the screen gives it.
let mockEditSheetProps: { onDuplicated?: (routineId: string) => void } | null = null;
jest.mock("@/views/Routines/Components/AddRoutine", () => ({
  __esModule: true,
  default: (props: { onDuplicated?: (routineId: string) => void }) => {
    mockEditSheetProps = props;
    return null;
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const exercises = [
  makeRoutineExercise({ id: "a", position: 1, name: "sentadilla" }),
  makeRoutineExercise({ id: "b", position: 2, name: "press banca" }),
  makeRoutineExercise({ id: "c", position: 3, name: "remo" }),
];

const mockDelete = deleteRoutineExercise as jest.Mock;
const reorder = jest.fn();
let queryClient: QueryClient;

const mutation = (extra: object = {}) => ({ isPending: false, mutate: jest.fn(), mutateAsync: jest.fn(), ...extra });

beforeEach(() => {
  jest.useFakeTimers();
  mockDelete.mockReset().mockResolvedValue("a");
  mockPush.mockReset();
  (useRoutineAuthor as jest.Mock).mockReturnValue({ data: null });
  (useRoutineCopyUpdate as jest.Mock).mockReturnValue({ data: null });
  (useUpdateRoutineCopy as jest.Mock).mockReturnValue(mutation());
  reorder.mockReset();
  queryClient = new QueryClient();
  jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
  (useRoutineExercises as jest.Mock).mockReturnValue({
    data: exercises,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useRoutines as jest.Mock).mockReturnValue({
    data: [{ id: "r1", name: "Empuje", color: "#00D4FF", quantity: 3 }],
  });
  (useStartRoutineWorkout as jest.Mock).mockReturnValue({
    start: jest.fn(),
    isStarting: false,
    activeRoutineId: null,
  });
  (useReplaceRoutineExerciseSets as jest.Mock).mockReturnValue(mutation());
  (useSwapRoutineExercise as jest.Mock).mockReturnValue(mutation());
  (useReorderRoutineExercises as jest.Mock).mockReturnValue(mutation({ mutate: reorder }));
});

afterEach(() => jest.useRealTimers());

const App = ({ showScreen = true }: { showScreen?: boolean }) => (
  <QueryClientProvider client={queryClient}>
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastProvider>
        <DialogProvider>{showScreen && <RoutineDetail />}</DialogProvider>
      </ToastProvider>
    </SafeAreaProvider>
  </QueryClientProvider>
);

const setup = () => render(<App />);

const card = (name: string) => screen.queryByText(name);

const deleteExercise = async (name: string, n: number, total: number) => {
  await fireEvent.press(screen.getByRole("button", { name: `${name}, ejercicio ${n} de ${total}` }));
  await fireEvent.press(screen.getByRole("button", { name: `Eliminar ${name}` }));
};

const passTime = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
// Lets the delete answer and what follows it run.
const settle = () => act(async () => {});

describe("RoutineDetail, deleting an exercise", () => {
  it("hides it right away and offers to undo it", async () => {
    await setup();

    await deleteExercise("Press banca", 2, 3);

    expect(card("Press banca")).toBeNull();
    expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();
    // The others renumber without it.
    expect(screen.getByRole("button", { name: "Remo, ejercicio 2 de 2" })).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("brings it back in its place on undo, and never deletes it", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);

    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await passTime(10000);
    await settle();

    expect(screen.getByRole("button", { name: "Press banca, ejercicio 2 de 3" })).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes it on the server once the toast times out", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);

    await passTime(5100);
    await settle();

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith("b");
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["routineExercises", "r1"] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["routines"] });
    expect(card("Press banca")).toBeNull();
  });

  it("deletes it on the server when the toast is closed", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);

    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
    await settle();

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith("b");
    expect(card("Press banca")).toBeNull();
  });

  // Another toast never shortens an undo window.
  it("does not delete it yet when another toast shows within its undo time, and undo still brings it back", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);
    await passTime(1000);
    await deleteExercise("Remo", 2, 2);
    await settle();

    expect(mockDelete).not.toHaveBeenCalled();

    // The newer toast goes; the first one comes back with its "Undo".
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
    await settle();
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await passTime(10000);
    await settle();

    expect(mockDelete.mock.calls).toEqual([["c"]]);
    expect(screen.getByRole("button", { name: "Press banca, ejercicio 2 de 2" })).toBeTruthy();
  });

  // The first undo window only runs while its toast is on screen: covered at 4 s by the
  // second delete's toast (5 s), it comes back at 9 s with its 1 s left.
  it("deletes each one once, when its own visible undo time is over", async () => {
    await setup();
    await deleteExercise("Sentadilla", 1, 3);
    await passTime(4000);
    await deleteExercise("Press banca", 1, 2);

    await passTime(1100);
    await settle();
    expect(mockDelete).not.toHaveBeenCalled();

    await passTime(4000);
    await settle();
    expect(mockDelete.mock.calls).toEqual([["b"]]);
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();

    await passTime(1000);
    await settle();
    expect(mockDelete.mock.calls).toEqual([["b"], ["a"]]);

    await passTime(10000);
    await settle();
    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(card("Sentadilla")).toBeNull();
    expect(card("Press banca")).toBeNull();
  });

  it("never deletes it when Undo is pressed after its toast comes back", async () => {
    await setup();
    await deleteExercise("Sentadilla", 1, 3);
    await passTime(4000);
    await deleteExercise("Press banca", 1, 2);
    await passTime(5100);
    await settle();

    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await passTime(60000);
    await settle();

    expect(mockDelete.mock.calls).toEqual([["b"]]);
    expect(screen.getByRole("button", { name: "Sentadilla, ejercicio 1 de 2" })).toBeTruthy();
  });

  it("still deletes it when the screen is left before the toast goes away", async () => {
    const view = await setup();
    await deleteExercise("Press banca", 2, 3);

    await view.rerender(<App showScreen={false} />);
    await passTime(5100);
    await settle();

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith("b");
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["routineExercises", "r1"] });
  });

  it("brings it back with an error when the delete fails", async () => {
    mockDelete.mockRejectedValue(new Error("offline"));
    await setup();
    await deleteExercise("Press banca", 2, 3);

    await passTime(5100);
    await settle();

    expect(screen.getByRole("button", { name: "Press banca, ejercicio 2 de 3" })).toBeTruthy();
    expect(screen.getByText("No pudimos eliminar el ejercicio")).toBeTruthy();
  });

  it("sends every exercise when the list is reordered while a delete is pending", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);
    const [a, c] = mockGridProps.data;

    await act(() => mockGridProps.onDragEnd({ data: [c, a], fromIndex: 1, toIndex: 0 }));

    expect(reorder).toHaveBeenCalledTimes(1);
    expect(reorder.mock.calls[0][0]).toEqual(["c", "b", "a"]);
  });

  it("brings it back in its place after the list was reordered", async () => {
    const view = await setup();
    await deleteExercise("Press banca", 2, 3);
    const [a, c] = mockGridProps.data;
    await act(() => mockGridProps.onDragEnd({ data: [c, a], fromIndex: 1, toIndex: 0 }));
    // The saved order, as the refetch returns it.
    (useRoutineExercises as jest.Mock).mockReturnValue({
      data: [exercises[2], exercises[1], exercises[0]],
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
    await view.rerender(<App />);

    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await passTime(10000);
    await settle();

    expect(screen.getByRole("button", { name: "Press banca, ejercicio 2 de 3" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remo, ejercicio 1 de 3" })).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("never deletes an undone exercise when a later toast is closed", async () => {
    await setup();
    await deleteExercise("Press banca", 2, 3);
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await deleteExercise("Remo", 3, 3);

    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
    await passTime(10000);
    await settle();

    expect(mockDelete.mock.calls).toEqual([["c"]]);
    expect(screen.getByRole("button", { name: "Press banca, ejercicio 2 de 2" })).toBeTruthy();
  });
});

describe("RoutineDetail, a copy of someone else's routine", () => {
  const juan = {
    id: "u-juan",
    user_name: "juan",
    first_name: "Juan",
    last_name: "Pérez",
    avatar_url: null,
  };

  it("names the author and opens their profile", async () => {
    (useRoutineAuthor as jest.Mock).mockReturnValue({ data: juan });
    await setup();

    expect(useRoutineAuthor).toHaveBeenCalledWith("r1");
    await fireEvent.press(
      screen.getByRole("button", { name: "Basada en la rutina de @juan" })
    );

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user/[id]",
      params: { id: "u-juan" },
    });
  });

  it("shows nothing when there is no author to show", async () => {
    await setup();

    expect(screen.queryByText(/Basada en la rutina de/)).toBeNull();
  });
});

// S5, S9: a copy whose source changed offers to update it, after a warning.
describe("RoutineDetail, a copy whose source was updated", () => {
  const update = {
    source_routine_id: "src",
    source_changed_at: "2026-12-23T10:00:00.123456+00:00",
    author_id: "u-juan",
    author_user_name: "juan",
    author_first_name: "Juan",
    author_last_name: "Pérez",
  };
  let updateCopy: jest.Mock;

  beforeEach(() => {
    updateCopy = jest.fn().mockResolvedValue(undefined);
    (useRoutineCopyUpdate as jest.Mock).mockReturnValue({ data: update });
    (useUpdateRoutineCopy as jest.Mock).mockReturnValue(mutation({ mutateAsync: updateCopy }));
  });

  afterEach(() => onlineManager.setOnline(true));

  const updateButton = () => screen.getByRole("button", { name: "Actualizar mi copia" });

  it("says who updated the original and offers to update the copy", async () => {
    await setup();

    expect(useRoutineCopyUpdate).toHaveBeenCalledWith("r1");
    expect(screen.getByText("@juan actualizó la rutina original")).toBeTruthy();
    expect(updateButton()).toBeTruthy();
  });

  it("names the author by their name when they have no user name", async () => {
    (useRoutineCopyUpdate as jest.Mock).mockReturnValue({
      data: { ...update, author_user_name: null },
    });
    await setup();

    expect(screen.getByText("Juan Pérez actualizó la rutina original")).toBeTruthy();
  });

  it("says it plainly for a copy of the user's own routine", async () => {
    (useRoutineCopyUpdate as jest.Mock).mockReturnValue({ data: { ...update, author_id: "me" } });
    await setup();

    expect(screen.getByText("Actualizaste la rutina original")).toBeTruthy();
    expect(updateButton()).toBeTruthy();
  });

  it("shows nothing when the copy has no update", async () => {
    (useRoutineCopyUpdate as jest.Mock).mockReturnValue({ data: null });
    await setup();

    expect(screen.queryByText(/la rutina original/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Actualizar mi copia" })).toBeNull();
  });

  it("warns first, and updates to the version seen once confirmed", async () => {
    await setup();

    await fireEvent.press(updateButton());
    expect(screen.getByText("Vas a perder tus cambios en esta rutina")).toBeTruthy();
    expect(updateCopy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Actualizar" }));
    await settle();

    expect(updateCopy).toHaveBeenCalledWith({
      routineId: "r1",
      expectedSourceChangedAt: update.source_changed_at,
    });
    expect(screen.getByText("Tu copia está al día con la original")).toBeTruthy();
  });

  it("changes nothing when the warning is cancelled", async () => {
    await setup();

    await fireEvent.press(updateButton());
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    await settle();

    expect(updateCopy).not.toHaveBeenCalled();
    expect(screen.queryByText("Vas a perder tus cambios en esta rutina")).toBeNull();
  });

  it("says so when the original changed again in between", async () => {
    updateCopy.mockRejectedValue({ code: "PT409", message: "source routine changed again" });
    await setup();

    await fireEvent.press(updateButton());
    await fireEvent.press(screen.getByRole("button", { name: "Actualizar" }));
    await settle();

    expect(
      screen.getByText("La rutina original cambió otra vez. Revisa y vuelve a intentarlo")
    ).toBeTruthy();
  });

  it("says so when the update fails", async () => {
    updateCopy.mockRejectedValue(new Error("boom"));
    await setup();

    await fireEvent.press(updateButton());
    await fireEvent.press(screen.getByRole("button", { name: "Actualizar" }));
    await settle();

    expect(screen.getByText("No pudimos actualizar tu copia")).toBeTruthy();
  });

  it("can't be updated offline", async () => {
    await act(async () => onlineManager.setOnline(false));
    await setup();

    expect(updateButton()).toBeDisabled();
    await fireEvent.press(updateButton());

    expect(screen.queryByText("Vas a perder tus cambios en esta rutina")).toBeNull();
    expect(updateCopy).not.toHaveBeenCalled();
  });

  it("can't be pressed again while the update is on its way", async () => {
    (useUpdateRoutineCopy as jest.Mock).mockReturnValue(
      mutation({ mutateAsync: updateCopy, isPending: true })
    );
    await setup();

    await fireEvent.press(updateButton());

    expect(screen.queryByText("Vas a perder tus cambios en esta rutina")).toBeNull();
  });
});

// S3: once the routine is duplicated from its edit sheet, the copy opens.
describe("RoutineDetail, duplicating the routine", () => {
  beforeEach(() => {
    mockEditSheetProps = null;
  });

  it("opens the new routine", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Editar rutina" }));
    expect(mockEditSheetProps?.onDuplicated).toBeInstanceOf(Function);
    await act(async () => mockEditSheetProps?.onDuplicated?.("r2"));

    expect(mockPush).toHaveBeenCalledWith({ pathname: "/routine/[id]", params: { id: "r2" } });
  });
});
