import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import {
  useCreateRoutine,
  useDeleteRoutine,
  useDuplicateRoutine,
  useUpdateRoutine,
} from "@/hooks/api/routines";
import { useActiveSplit, useMoveRoutine, useSplits } from "@/hooks/api/splits";
import { useActiveWorkout } from "@/hooks/api/workouts";
import AddRoutineComponent from "../AddRoutine";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
let mockLanguage = "es";
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: mockLanguage, languageTag: `${mockLanguage}-ES` }],
}));
// The preferences provider reads the device storage, which does not exist under Jest.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The sheet needs a native runtime; here it is always open and renders its content.
jest.mock("@gorhom/bottom-sheet", () => {
  const React = jest.requireActual("react");
  const { FlatList, TextInput, View } = jest.requireActual("react-native");
  class BottomSheetModal extends React.Component<{ children?: unknown }> {
    present() {}
    dismiss() {}
    render() {
      return this.props.children;
    }
  }
  return {
    __esModule: true,
    BottomSheetModal,
    BottomSheetView: View,
    BottomSheetFlatList: FlatList,
    BottomSheetTextInput: TextInput,
    BottomSheetBackdrop: () => null,
  };
});

const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));
jest.mock("@/hooks/api/routines", () => ({
  useCreateRoutine: jest.fn(),
  useDeleteRoutine: jest.fn(),
  useDuplicateRoutine: jest.fn(),
  useUpdateRoutine: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({
  useActiveSplit: jest.fn(),
  useMoveRoutine: jest.fn(),
  useSplits: jest.fn(),
}));
jest.mock("@/hooks/api/workouts", () => ({ useActiveWorkout: jest.fn() }));

const mutation = (error: Error | null = null) => ({
  mutate: jest.fn(),
  mutateAsync: jest.fn(),
  isPending: false,
  error,
});

const routine = {
  id: "r1",
  name: "Empuje",
  color: "#C8FF00",
  quantity: 2,
  tags: [],
  split_id: "s1",
};

type Setup = {
  create?: Error | null;
  update?: Error | null;
  remove?: Error | null;
  edit?: boolean;
  duplicate?: ReturnType<typeof mutation>;
  onDuplicated?: (routineId: string) => void;
};

const setup = async ({
  create = null,
  update = null,
  remove = null,
  edit = false,
  duplicate = mutation(),
  onDuplicated,
}: Setup = {}) => {
  (useCreateRoutine as jest.Mock).mockReturnValue(mutation(create));
  (useUpdateRoutine as jest.Mock).mockReturnValue(mutation(update));
  (useDeleteRoutine as jest.Mock).mockReturnValue(mutation(remove));
  (useDuplicateRoutine as jest.Mock).mockReturnValue(duplicate);
  (useMoveRoutine as jest.Mock).mockReturnValue(mutation());
  (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: { id: "s1" } });
  (useSplits as jest.Mock).mockReturnValue({ data: [] });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null });
  return render(
    <AddRoutineComponent
      setShowAdd={jest.fn()}
      routineToEdit={update || remove || edit ? routine : null}
      onDuplicated={onDuplicated}
    />
  );
};

const RAW = 'duplicate key value violates unique constraint "routines_pkey"';

describe("AddRoutine errors", () => {
  it("says in Spanish that a new routine could not be saved, never the raw text", async () => {
    await setup({ create: new Error(RAW) });

    expect(screen.getByText("No pudimos guardar la rutina. Inténtalo de nuevo.")).toBeTruthy();
    expect(screen.queryByText(RAW)).toBeNull();
  });

  it("says the same when saving the changes fails", async () => {
    await setup({ update: new Error(RAW) });

    expect(screen.getByText("No pudimos guardar la rutina. Inténtalo de nuevo.")).toBeTruthy();
    expect(screen.queryByText(RAW)).toBeNull();
  });

  it("says in Spanish that the routine could not be deleted", async () => {
    await setup({ remove: new Error("permission denied for table routines") });

    expect(screen.getByText("No pudimos eliminar la rutina. Inténtalo de nuevo.")).toBeTruthy();
    expect(screen.queryByText("permission denied for table routines")).toBeNull();
  });

  it("shows no error while nothing failed", async () => {
    await setup();

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// S3: "Duplicar" in the routine's edit sheet makes "{name} (copia)" right away,
// closes the sheet, says so and opens the new routine. Online only.
describe("AddRoutine, duplicating", () => {
  const { BottomSheetModal } = jest.requireMock("@gorhom/bottom-sheet");
  const copy = { id: "r2", name: "Empuje (copia)", color: "#C8FF00", split_id: "s1" };
  let dismiss: jest.SpyInstance;

  beforeEach(() => {
    mockToast.mockReset();
    dismiss = jest.spyOn(BottomSheetModal.prototype, "dismiss");
  });

  afterEach(() => {
    dismiss.mockRestore();
    mockLanguage = "es";
    onlineManager.setOnline(true);
  });

  const duplicateButton = () => screen.getByRole("button", { name: "Duplicar rutina" });

  it("is offered while editing a routine, not while creating one", async () => {
    await setup({ edit: true });
    expect(duplicateButton()).toBeTruthy();
    expect(duplicateButton()).not.toBeDisabled();

    await setup();
    expect(screen.queryByRole("button", { name: "Duplicar rutina" })).toBeNull();
  });

  it("makes \"{name} (copia)\", closes the sheet, says so and opens the copy", async () => {
    const duplicate = mutation();
    duplicate.mutateAsync.mockResolvedValue(copy);
    const onDuplicated = jest.fn();
    await setup({ edit: true, duplicate, onDuplicated });

    await fireEvent.press(duplicateButton());
    await act(async () => {});

    expect(duplicate.mutateAsync).toHaveBeenCalledTimes(1);
    expect(duplicate.mutateAsync).toHaveBeenCalledWith({ id: "r1", name: "Empuje (copia)" });
    expect(mockToast).toHaveBeenCalledWith("Rutina duplicada");
    expect(dismiss).toHaveBeenCalled();
    expect(onDuplicated).toHaveBeenCalledWith("r2");
  });

  it("names the copy in English when the app is in English", async () => {
    mockLanguage = "en";
    const duplicate = mutation();
    duplicate.mutateAsync.mockResolvedValue({ ...copy, name: "Empuje (copy)" });
    await setup({ edit: true, duplicate });

    await fireEvent.press(screen.getByRole("button", { name: "Duplicate routine" }));
    await act(async () => {});

    expect(duplicate.mutateAsync).toHaveBeenCalledWith({ id: "r1", name: "Empuje (copy)" });
    expect(mockToast).toHaveBeenCalledWith("Routine duplicated");
  });

  it("says so in the sheet when it fails, and stays on the routine", async () => {
    const duplicate = mutation();
    duplicate.mutateAsync.mockRejectedValue(new Error("routine not found or not owned"));
    const onDuplicated = jest.fn();
    await setup({ edit: true, duplicate, onDuplicated });

    await fireEvent.press(duplicateButton());
    await act(async () => {});

    expect(mockToast).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(onDuplicated).not.toHaveBeenCalled();
  });

  it("shows the error the failed duplicate left", async () => {
    await setup({ edit: true, duplicate: mutation(new Error("routine not found or not owned")) });

    expect(screen.getByText("No pudimos duplicar la rutina. Inténtalo de nuevo.")).toBeTruthy();
    expect(screen.queryByText("routine not found or not owned")).toBeNull();
  });

  it("can't be used offline, and says why", async () => {
    await act(async () => onlineManager.setOnline(false));
    const duplicate = mutation();
    await setup({ edit: true, duplicate });

    expect(duplicateButton()).toBeDisabled();
    expect(duplicateButton().props.accessibilityHint).toBe(
      "Necesitas conexión para duplicar la rutina"
    );
    await fireEvent.press(duplicateButton());

    expect(duplicate.mutateAsync).not.toHaveBeenCalled();
  });

  it("can't be pressed again while the copy is on its way", async () => {
    const duplicate = { ...mutation(), isPending: true };
    await setup({ edit: true, duplicate });

    await fireEvent.press(duplicateButton());

    expect(duplicate.mutateAsync).not.toHaveBeenCalled();
  });

  // The mocked mutation never re-renders with isPending=true, as when a second
  // press lands before React re-renders: still one copy.
  it("makes one copy when pressed twice before the sheet re-renders", async () => {
    const duplicate = mutation();
    let finish: (value: typeof copy) => void = () => {};
    duplicate.mutateAsync.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onDuplicated = jest.fn();
    await setup({ edit: true, duplicate, onDuplicated });

    await fireEvent.press(duplicateButton());
    await fireEvent.press(duplicateButton());
    await act(async () => finish(copy));

    expect(duplicate.mutateAsync).toHaveBeenCalledTimes(1);
    expect(onDuplicated).toHaveBeenCalledTimes(1);
  });

  it("can be tried again after a failed copy", async () => {
    const duplicate = mutation();
    duplicate.mutateAsync
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(copy);
    const onDuplicated = jest.fn();
    await setup({ edit: true, duplicate, onDuplicated });

    await fireEvent.press(duplicateButton());
    await act(async () => {});
    await fireEvent.press(duplicateButton());
    await act(async () => {});

    expect(duplicate.mutateAsync).toHaveBeenCalledTimes(2);
    expect(onDuplicated).toHaveBeenCalledWith("r2");
  });
});

// S3 (inputs): the name is left to the native field (`defaultValue`, never
// `value`), so typing in the middle of a word keeps the cursor where it is.
describe("AddRoutine, name field", () => {
  const nameField = () => screen.getByTestId("routine-name-input");

  it("starts empty for a new routine, without controlling the field", async () => {
    await setup();

    expect(nameField().props.value).toBeUndefined();
    expect(nameField().props.defaultValue).toBe("");
  });

  it("starts from the routine's name when editing it", async () => {
    await setup({ edit: true });

    expect(nameField().props.value).toBeUndefined();
    expect(nameField().props.defaultValue).toBe("Empuje");
    expect(nameField()).toHaveDisplayValue("Empuje");
  });

  it("saves the name as typed, trimmed", async () => {
    await setup({ edit: true });
    const update = (useUpdateRoutine as jest.Mock).mock.results.at(-1)?.value;

    await fireEvent.changeText(nameField(), " Empuje A ");
    expect(nameField()).toHaveDisplayValue(" Empuje A ");
    await fireEvent.press(screen.getByTestId("routine-submit-button"));

    expect(update.mutate).toHaveBeenCalledWith(
      { id: "r1", name: "Empuje A", color: "#C8FF00" },
      expect.anything()
    );
  });

  it("creates the routine with the name typed", async () => {
    await setup();
    const create = (useCreateRoutine as jest.Mock).mock.results.at(-1)?.value;

    await fireEvent.changeText(nameField(), "Pierna");
    await fireEvent.press(screen.getByTestId("routine-submit-button"));

    expect(create.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Pierna", splitId: "s1" }),
      expect.anything()
    );
  });
});
