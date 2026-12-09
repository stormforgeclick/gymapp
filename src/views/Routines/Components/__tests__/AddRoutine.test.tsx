import { render, screen } from "@testing-library/react-native";

import { useCreateRoutine, useDeleteRoutine, useUpdateRoutine } from "@/hooks/api/routines";
import { useActiveSplit, useMoveRoutine, useSplits } from "@/hooks/api/splits";
import { useActiveWorkout } from "@/hooks/api/workouts";
import AddRoutineComponent from "../AddRoutine";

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

jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: jest.fn() }) }));
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));
jest.mock("@/hooks/api/routines", () => ({
  useCreateRoutine: jest.fn(),
  useDeleteRoutine: jest.fn(),
  useUpdateRoutine: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({
  useActiveSplit: jest.fn(),
  useMoveRoutine: jest.fn(),
  useSplits: jest.fn(),
}));
jest.mock("@/hooks/api/workouts", () => ({ useActiveWorkout: jest.fn() }));

const mutation = (error: Error | null = null) => ({ mutate: jest.fn(), isPending: false, error });

const routine = {
  id: "r1",
  name: "Empuje",
  color: "#C8FF00",
  quantity: 2,
  tags: [],
  split_id: "s1",
};

type Setup = { create?: Error | null; update?: Error | null; remove?: Error | null };

const setup = async ({ create = null, update = null, remove = null }: Setup = {}) => {
  (useCreateRoutine as jest.Mock).mockReturnValue(mutation(create));
  (useUpdateRoutine as jest.Mock).mockReturnValue(mutation(update));
  (useDeleteRoutine as jest.Mock).mockReturnValue(mutation(remove));
  (useMoveRoutine as jest.Mock).mockReturnValue(mutation());
  (useActiveSplit as jest.Mock).mockReturnValue({ activeSplit: { id: "s1" } });
  (useSplits as jest.Mock).mockReturnValue({ data: [] });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null });
  return render(
    <AddRoutineComponent
      setShowAdd={jest.fn()}
      routineToEdit={update || remove ? routine : null}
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
