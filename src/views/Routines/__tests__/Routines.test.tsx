import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Colors } from "@/constants/theme";

import {
  useDeleteRoutine,
  useDuplicateRoutine,
  useReorderRoutines,
} from "@/hooks/api/routines";
import {
  useActiveSplit,
  useActiveSplitRoutines,
  useMoveRoutine,
  useRenameSplit,
  useSplits,
} from "@/hooks/api/splits";
import { useActiveWorkout } from "@/hooks/api/workouts";
import { DialogProvider } from "@/providers/DialogProvider";
import RoutinesScreen from "..";

jest.mock("react-native-worklets", () => jest.requireActual("react-native-worklets/src/mock"));
jest.mock("react-native-reanimated", () => jest.requireActual("react-native-reanimated/mock"));
// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ back: jest.fn(), push: mockPush }),
    // Focused once, when it mounts.
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

// Editing sessions (S2) finish on their own: the screen only asks for it.
const mockFinishIdle = jest.fn();
jest.mock("@/providers/SplitEditingProvider", () => ({
  useSplitEditing: () => ({ finishIdle: mockFinishIdle }),
}));

const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock("@/hooks/api/routines", () => ({
  useReorderRoutines: jest.fn(),
  useDuplicateRoutine: jest.fn(),
  useDeleteRoutine: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({
  useActiveSplit: jest.fn(),
  useActiveSplitRoutines: jest.fn(),
  useMoveRoutine: jest.fn(),
  useRenameSplit: jest.fn(),
  useSplits: jest.fn(),
}));
jest.mock("@/hooks/api/workouts", () => ({ useActiveWorkout: jest.fn() }));

// Tested on their own; here they only show they are there.
jest.mock("@/views/Splits/SplitSwitcher", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <Text>split-switcher</Text> };
});
jest.mock("@/components/ui/ActiveWorkoutBanner", () => ({ __esModule: true, default: () => null }));
let mockSheetProps: { routineToEdit?: { id: string } | null } | null = null;
jest.mock("../Components/AddRoutine", () => ({
  __esModule: true,
  default: (props: { routineToEdit?: { id: string } | null }) => {
    mockSheetProps = props;
    return null;
  },
}));
jest.mock("@/views/RoutineDetails/components/DragHandle", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ enabled }: { enabled: boolean }) => (
      <View testID={enabled ? "routine-handle" : "routine-handle-disabled"} />
    ),
  };
});

// The sortable list needs a native runtime. This one lays out every routine in
// order and keeps its props, so a test can finish a drag the way the list reports it.
let mockGridProps: {
  data: { id: string }[];
  sortEnabled: boolean;
  onDragEnd: (params: { data: unknown[]; fromIndex: number; toIndex: number }) => void;
};
jest.mock("react-native-sortables", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: {
      Grid: (props: {
        data: { id: string }[];
        sortEnabled: boolean;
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

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const routine = (id: string, name: string) => ({
  id,
  name,
  color: "#00D4FF",
  quantity: 2,
  tags: [],
  split_id: "s1",
});
const routines = [routine("r1", "Push"), routine("r2", "Pull"), routine("r3", "Legs")];
const split = { id: "s1", name: "PPL", privacy: "gymbros", is_active: true, routines: 3, created_at: "" };
const other = { id: "s2", name: "Torso", privacy: "private", is_active: false, routines: 0, created_at: "" };

const mutation = (extra: object = {}) => ({
  isPending: false,
  mutate: jest.fn(),
  mutateAsync: jest.fn().mockResolvedValue(undefined),
  ...extra,
});

let reorder: ReturnType<typeof mutation>;
let duplicate: ReturnType<typeof mutation>;
let remove: ReturnType<typeof mutation>;
let move: ReturnType<typeof mutation>;
let rename: ReturnType<typeof mutation>;

beforeEach(() => {
  jest.clearAllMocks();
  mockSheetProps = null;
  onlineManager.setOnline(true);
  reorder = mutation();
  duplicate = mutation({ mutateAsync: jest.fn().mockResolvedValue({ id: "r9", split_id: "s1" }) });
  remove = mutation();
  move = mutation();
  rename = mutation();
  (useReorderRoutines as jest.Mock).mockReturnValue(reorder);
  (useDuplicateRoutine as jest.Mock).mockReturnValue(duplicate);
  (useDeleteRoutine as jest.Mock).mockReturnValue(remove);
  (useMoveRoutine as jest.Mock).mockReturnValue(move);
  (useRenameSplit as jest.Mock).mockReturnValue(rename);
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null });
  (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: split, isLoading: false });
  (useSplits as jest.Mock).mockReturnValue({ data: [split, other] });
  (useActiveSplitRoutines as jest.Mock).mockReturnValue({
    data: routines,
    isLoading: false,
    isError: false,
    isRefetching: false,
    refetch: jest.fn(),
  });
});

afterEach(() => onlineManager.setOnline(true));

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DialogProvider>
        <RoutinesScreen />
      </DialogProvider>
    </SafeAreaProvider>
  );

const editButton = () => screen.getByRole("button", { name: "Editar el split PPL" });
const startEditing = async () => {
  await setup();
  await fireEvent.press(editButton());
};
const openMenu = (name: string) =>
  fireEvent.press(screen.getByRole("button", { name: `Opciones de ${name}` }));
const dialogButton = (label: string) => screen.getByRole("button", { name: label });

// A text action: only its label, in the accent color (no border, fill nor
// icon), as the last thing in its row, so «Editar» and «Listo» share the spot.
const expectTextActionAtRowEnd = (testID: string, label: string) => {
  const action = screen.getByTestId(testID);
  const style = StyleSheet.flatten(action.props.style);
  expect(style.borderWidth ?? 0).toBe(0);
  expect(style.backgroundColor).toBe("transparent");
  expect(action.children).toHaveLength(1);
  expect([Colors.light.accentText, Colors.dark.accentText]).toContain(
    StyleSheet.flatten(screen.getByText(label).props.style).color
  );
  const row = action.parent;
  expect(row?.children[row.children.length - 1]).toBe(action);
};
// What takes the rest of the row, before the action.
type Node = ReturnType<typeof screen.getByTestId>;
const expectFirstInRow = (testID: string, find: () => Node) => {
  let node: Node | null = find();
  const row = screen.getByTestId(testID).parent;
  while (node && node.parent !== row) node = node.parent;
  expect(node).toBe(row?.children[0]);
};

// S1: "Botón «Editar» junto al nombre del split en Rutinas".
describe("Routines, outside the split edit mode", () => {
  it("shows Editar next to the split name, without handles or menus", async () => {
    await setup();

    expect(screen.getByText("split-switcher")).toBeTruthy();
    expect(editButton()).toBeTruthy();
    expect(screen.queryByTestId("routine-handle")).toBeNull();
    expect(screen.queryByRole("button", { name: "Opciones de Push" })).toBeNull();
  });

  it("Editar is a text action in the accent color at the right end of the split's row", async () => {
    await setup();

    expectTextActionAtRowEnd("edit-split-button", "Editar");
    expectFirstInRow("edit-split-button", () => screen.getByText("split-switcher"));
  });

  // S2 (L10): no «Editando · Finalizar» bar; the gymbros are told on their own.
  it("shows no Editando bar nor Finalizar", async () => {
    await setup();

    expect(screen.queryByText(/Editando/)).toBeNull();
    expect(screen.queryByText("Finalizar")).toBeNull();
    expect(screen.queryByText(/Avisaremos a tus gymbros/)).toBeNull();
  });

  it("finishes the idle editing sessions when the screen is focused", async () => {
    await setup();

    expect(mockFinishIdle).toHaveBeenCalledTimes(1);
  });

  it("tapping a routine opens it, as before", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Push, 2 ejercicios" }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: "/routine/[id]", params: { id: "r1" } });
  });
});

describe("Routines, in the split edit mode", () => {
  it("makes the split name editable and gives each routine a handle and ⋯", async () => {
    await startEditing();

    expect(screen.getByTestId("split-name-input").props.defaultValue).toBe("PPL");
    expect(screen.getByTestId("split-name-input").props.value).toBeUndefined();
    expect(screen.queryByText("split-switcher")).toBeNull();
    expect(screen.getAllByTestId("routine-handle")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Opciones de Pull" })).toBeTruthy();
    expect(mockGridProps.sortEnabled).toBe(true);
  });

  it("tapping a routine does not open it", async () => {
    await startEditing();

    await fireEvent.press(screen.getByText("Push"));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it("Listo is a text action in the same spot Editar was", async () => {
    await startEditing();

    expectTextActionAtRowEnd("split-edit-done", "Listo");
    expectFirstInRow("split-edit-done", () => screen.getByTestId("split-name-input"));
  });

  it("Listo leaves the edit mode", async () => {
    await startEditing();

    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));

    expect(screen.queryByTestId("split-name-input")).toBeNull();
    expect(screen.queryByTestId("routine-handle")).toBeNull();
    expect(editButton()).toBeTruthy();
    expect(rename.mutateAsync).not.toHaveBeenCalled();
  });

  it("dragging saves the split's new order", async () => {
    await startEditing();
    const [a, b, c] = routines;

    await act(() => mockGridProps.onDragEnd({ data: [c, a, b], fromIndex: 2, toIndex: 0 }));

    expect(reorder.mutate).toHaveBeenCalledWith(
      { splitId: "s1", ids: ["r3", "r1", "r2"] },
      expect.anything()
    );
  });

  it("a drop in the same place saves nothing", async () => {
    await startEditing();

    await act(() => mockGridProps.onDragEnd({ data: routines, fromIndex: 1, toIndex: 1 }));

    expect(reorder.mutate).not.toHaveBeenCalled();
  });

  it("says so when the new order could not be saved", async () => {
    reorder.mutate.mockImplementation((_input, options: { onError: () => void }) => options.onError());
    await startEditing();
    const [a, b, c] = routines;

    await act(() => mockGridProps.onDragEnd({ data: [b, a, c], fromIndex: 1, toIndex: 0 }));

    expect(mockToast).toHaveBeenCalledWith("No pudimos guardar el nuevo orden", { tone: "error" });
  });

  it("offers move up and down to screen readers", async () => {
    await startEditing();
    const row = screen.getByLabelText("Pull, rutina 2 de 3");

    expect(row.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual([
      "moveUp",
      "moveDown",
    ]);
    await act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: "moveDown" } }));

    expect(reorder.mutate).toHaveBeenCalledWith(
      { splitId: "s1", ids: ["r1", "r3", "r2"] },
      expect.anything()
    );
  });

  it("Duplicar makes the copy and stays in the list", async () => {
    await startEditing();

    await openMenu("Push");
    await fireEvent.press(dialogButton("Duplicar"));
    await act(async () => {});

    expect(duplicate.mutateAsync).toHaveBeenCalledWith({ id: "r1", name: "Push (copia)" });
    expect(mockToast).toHaveBeenCalledWith("Rutina duplicada");
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByTestId("split-name-input")).toBeTruthy();
  });

  it("says so when the copy could not be made", async () => {
    duplicate.mutateAsync.mockRejectedValue(new Error("boom"));
    await startEditing();

    await openMenu("Push");
    await fireEvent.press(dialogButton("Duplicar"));
    await act(async () => {});

    expect(mockToast).toHaveBeenCalledWith("No pudimos duplicar la rutina. Inténtalo de nuevo.", {
      tone: "error",
    });
  });

  it("Editar opens the routine's edit sheet", async () => {
    await startEditing();

    await openMenu("Pull");
    await fireEvent.press(dialogButton("Editar"));

    expect(mockSheetProps?.routineToEdit).toEqual(routines[1]);
  });

  it("Mover a otro split asks where to and moves it", async () => {
    await startEditing();

    await openMenu("Legs");
    await fireEvent.press(dialogButton("Mover a otro split"));
    await fireEvent.press(dialogButton("Torso · Privado"));

    expect(move.mutate).toHaveBeenCalledWith(
      { routineId: "r3", splitId: "s2" },
      expect.anything()
    );
  });

  it("Eliminar asks first and deletes only once confirmed", async () => {
    await startEditing();

    await openMenu("Push");
    await fireEvent.press(dialogButton("Eliminar"));

    expect(screen.getByText("Eliminar rutina")).toBeTruthy();
    expect(remove.mutateAsync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("dialog-action-destructive"));
    await act(async () => {});

    expect(remove.mutateAsync).toHaveBeenCalledWith("r1");
    expect(mockToast).toHaveBeenCalledWith("Rutina eliminada");
  });

  it("cancelling the deletion keeps the routine", async () => {
    await startEditing();

    await openMenu("Push");
    await fireEvent.press(dialogButton("Eliminar"));
    await fireEvent.press(screen.getByTestId("dialog-action-cancel"));

    expect(remove.mutateAsync).not.toHaveBeenCalled();
  });
});

// S1: "nombre del split editable" (same rules as renaming a split).
describe("Routines, renaming the split in place", () => {
  it("saves the new name when done typing", async () => {
    await startEditing();
    const input = screen.getByTestId("split-name-input");

    await fireEvent.changeText(input, "  Push Pull Legs ");
    await fireEvent(input, "submitEditing");
    await act(async () => {});

    expect(rename.mutateAsync).toHaveBeenCalledWith({ id: "s1", name: "Push Pull Legs" });
    expect(mockToast).toHaveBeenCalledWith("Split renombrado");
  });

  it("Listo saves a name still being typed once, then leaves", async () => {
    await startEditing();
    const input = screen.getByTestId("split-name-input");

    await fireEvent.changeText(input, "Nuevo");
    await fireEvent(input, "blur");
    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    await act(async () => {});

    expect(rename.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("split-name-input")).toBeNull();
  });

  it("a name taken by another split is not saved and keeps the edit mode", async () => {
    rename.mutateAsync.mockRejectedValue({ code: "23505", message: "split name already exists" });
    await startEditing();
    const input = screen.getByTestId("split-name-input");

    await fireEvent.changeText(input, "Torso");
    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    await act(async () => {});

    expect(screen.getByText("Ya tienes un split con ese nombre")).toBeTruthy();
    expect(screen.getByTestId("split-name-input")).toBeTruthy();
  });

  it("the same or a blank name saves nothing", async () => {
    await startEditing();
    const input = screen.getByTestId("split-name-input");

    await fireEvent.changeText(input, " PPL ");
    await fireEvent(input, "submitEditing");
    await fireEvent.changeText(input, "   ");
    await fireEvent(input, "submitEditing");

    expect(rename.mutateAsync).not.toHaveBeenCalled();
  });
});

// S1: "Edit actions need a connection (disabled offline with a hint)".
describe("Routines, offline", () => {
  it("Editar is disabled and says why", async () => {
    await act(() => onlineManager.setOnline(false));
    await setup();

    expect(editButton().props.accessibilityState).toMatchObject({ disabled: true });
    expect(editButton().props.accessibilityHint).toBe("Necesitas conexión para editar el split");
  });

  it("the edit actions are disabled while offline, with a hint", async () => {
    await startEditing();

    await act(() => onlineManager.setOnline(false));

    expect(screen.getByText("Necesitas conexión para editar el split")).toBeTruthy();
    expect(mockGridProps.sortEnabled).toBe(false);
    expect(screen.queryByTestId("routine-handle")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Opciones de Push" }).props.accessibilityState
    ).toMatchObject({ disabled: true });
    expect(screen.getByTestId("split-name-input").props.editable).toBe(false);
    expect(screen.getByLabelText("Pull, rutina 2 de 3").props.accessibilityActions).toEqual([]);
  });
});

// S1: "Cambiar de split activo sale del modo" (docs/arquitectura.md); what was
// typed for one split belongs to that split only.
describe("Routines, switching the active split", () => {
  const screenTree = () => (
    <SafeAreaProvider initialMetrics={metrics}>
      <DialogProvider>
        <RoutinesScreen />
      </DialogProvider>
    </SafeAreaProvider>
  );

  it("leaves the edit mode and does not come back when switching back", async () => {
    const view = await setup();
    await fireEvent.press(editButton());
    (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: other, isLoading: false });
    await view.rerender(screenTree());
    expect(screen.queryByTestId("split-name-input")).toBeNull();
    (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: split, isLoading: false });
    await view.rerender(screenTree());
    expect(screen.queryByTestId("split-name-input")).toBeNull();
  });

  it("a name typed for one split is never saved on another", async () => {
    rename.mutateAsync.mockRejectedValueOnce(new Error("network"));
    const view = await setup();
    await fireEvent.press(editButton());
    const input = screen.getByTestId("split-name-input");
    await fireEvent.changeText(input, "Foo");
    await fireEvent(input, "blur");
    await act(async () => {});
    (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: other, isLoading: false });
    await view.rerender(screenTree());
    await fireEvent.press(screen.getByRole("button", { name: "Editar el split Torso" }));
    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    await act(async () => {});
    expect(rename.mutateAsync).not.toHaveBeenCalledWith({ id: "s2", name: "Foo" });
  });

  it("a taken-name error on one split does not show on another", async () => {
    rename.mutateAsync.mockRejectedValueOnce({ code: "23505", message: "split name already exists" });
    const view = await setup();
    await fireEvent.press(editButton());
    await fireEvent.changeText(screen.getByTestId("split-name-input"), "Torso");
    await fireEvent.press(screen.getByRole("button", { name: "Listo" }));
    await act(async () => {});
    expect(screen.getByText("Ya tienes un split con ese nombre")).toBeTruthy();

    (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: other, isLoading: false });
    await view.rerender(screenTree());
    await fireEvent.press(screen.getByRole("button", { name: "Editar el split Torso" }));

    expect(screen.getByTestId("split-name-input")).toBeTruthy();
    expect(screen.queryByText("Ya tienes un split con ese nombre")).toBeNull();
  });
});
