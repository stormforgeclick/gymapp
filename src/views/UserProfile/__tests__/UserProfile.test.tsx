import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  useCancelRequest,
  useGymbroProfile,
  useImportSplit,
  useProfileRoutines,
  useRemoveGymbro,
  useRespondToRequest,
  useSendGymbroRequest,
} from "@/hooks/api/gymbros";
import { useSplits } from "@/hooks/api/splits";
import { ToastProvider } from "@/providers/ToastProvider";
import UserProfileScreen from "..";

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

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => ({ id: "u-juan" }),
}));
const mockShow = jest.fn();
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: mockShow }) }));

jest.mock("@/hooks/api/gymbros", () => ({
  useCancelRequest: jest.fn(),
  useGymbroProfile: jest.fn(),
  useImportSplit: jest.fn(),
  useProfileRoutines: jest.fn(),
  useRemoveGymbro: jest.fn(),
  useRespondToRequest: jest.fn(),
  useSendGymbroRequest: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({ useSplits: jest.fn() }));
// A routine card is a plain line here: these tests are about the splits.
jest.mock("@/views/Routines/Components/Routine", () => {
  const { Text } = jest.requireActual("react-native");
  return { __esModule: true, default: ({ name }: { name: string }) => <Text>{name}</Text> };
});

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const routine = (id: string, splitId: string, splitName: string) => ({
  id,
  name: `Rutina ${id}`,
  color: "#00D4FF",
  quantity: 3,
  tags: [],
  split_id: splitId,
  split_name: splitName,
});

const importMutate = jest.fn();
const removeMutate = jest.fn();
const mutation = () => ({ mutate: jest.fn(), isPending: false });

beforeEach(() => {
  importMutate.mockReset();
  removeMutate.mockReset();
  mockShow.mockReset();
  (useGymbroProfile as jest.Mock).mockReturnValue({
    data: {
      id: "u-juan",
      user_name: "juan",
      first_name: "Juan",
      last_name: null,
      avatar_url: null,
      bio: null,
      relation: "accepted",
      friendship_id: "f1",
      is_self: false,
      can_view_full: true,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useProfileRoutines as jest.Mock).mockReturnValue({
    data: [routine("a", "s1", "PPL"), routine("b", "s1", "PPL"), routine("c", "s2", "Torso")],
    isLoading: false,
    isError: false,
  });
  (useSplits as jest.Mock).mockReturnValue({ data: [{ id: "mine", name: "Volumen" }] });
  (useImportSplit as jest.Mock).mockReturnValue({ mutate: importMutate, isPending: false });
  (useSendGymbroRequest as jest.Mock).mockReturnValue(mutation());
  (useRespondToRequest as jest.Mock).mockReturnValue(mutation());
  (useCancelRequest as jest.Mock).mockReturnValue(mutation());
  (useRemoveGymbro as jest.Mock).mockReturnValue({ mutate: removeMutate, isPending: false });
});

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastProvider>
        <UserProfileScreen />
      </ToastProvider>
    </SafeAreaProvider>
  );

describe("UserProfile, saving a whole split", () => {
  it("offers one button per split and copies that split", async () => {
    importMutate.mockImplementation((_input, { onSuccess }) => onSuccess("new-split"));
    await setup();

    expect(screen.getByRole("button", { name: "Guardar el split Torso" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Guardar el split PPL" }));

    expect(importMutate).toHaveBeenCalledTimes(1);
    expect(importMutate).toHaveBeenCalledWith({ splitId: "s1", name: "PPL" }, expect.anything());
    expect(screen.getByText('"PPL" guardado en tus splits')).toBeTruthy();
  });

  it("offers the button when the person shares a single split", async () => {
    (useProfileRoutines as jest.Mock).mockReturnValue({
      data: [routine("a", "s1", "PPL")],
      isLoading: false,
      isError: false,
    });
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar el split PPL" }));

    expect(importMutate).toHaveBeenCalledWith({ splitId: "s1", name: "PPL" }, expect.anything());
  });

  it("names the copy apart when the user already has a split with that name", async () => {
    (useSplits as jest.Mock).mockReturnValue({
      data: [
        { id: "m1", name: " ppl " },
        { id: "m2", name: "PPL (copia)" },
      ],
    });
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar el split PPL" }));

    expect(importMutate).toHaveBeenCalledWith(
      { splitId: "s1", name: "PPL (copia) 2" },
      expect.anything()
    );
  });

  it("explains when the split can no longer be copied", async () => {
    importMutate.mockImplementation((_input, { onError }) =>
      onError({ message: "You cannot import this split" })
    );
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar el split PPL" }));

    expect(screen.getByText("Este split ya no está disponible")).toBeTruthy();
  });

  it("keeps the generic message for any other failure", async () => {
    importMutate.mockImplementation((_input, { onError }) =>
      onError({ message: "permission denied" })
    );
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Guardar el split PPL" }));

    expect(screen.getByText("Algo salió mal. Inténtalo de nuevo.")).toBeTruthy();
  });

  it("waits for the user's splits before saving, so the name of the copy is free", async () => {
    (useSplits as jest.Mock).mockReturnValue({ data: undefined, isLoading: true });
    await setup();

    const button = screen.getByRole("button", { name: "Guardar el split PPL" });
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.press(button);

    expect(importMutate).not.toHaveBeenCalled();
  });
});

type DialogAction = { label: string; variant: string; onPress?: () => void };
type DialogOptions = { title: string; message?: string; actions: DialogAction[] };

/** The options of the n-th dialog shown, and a way to press one of its actions. */
const dialog = (n: number) => {
  const options = mockShow.mock.calls[n][0] as DialogOptions;
  const press = (label: string) => options.actions.find((action) => action.label === label)?.onPress?.();
  return { options, press };
};

describe("UserProfile, removing a gymbro", () => {
  it("keeps the remove action out of the main buttons", async () => {
    await setup();

    expect(screen.getByLabelText("Gymbro")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar de mis gymbros" })).toBeNull();
    expect(screen.queryByText("Quitar de mis gymbros")).toBeNull();
  });

  it("opens a menu from the header, asks to confirm, and only then removes", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Opciones de Juan" }));

    expect(mockShow).toHaveBeenCalledTimes(1);
    const menu = dialog(0);
    expect(menu.options.actions.map((action) => [action.label, action.variant])).toEqual([
      ["Quitar de mis gymbros", "destructive"],
      ["Cancelar", "cancel"],
    ]);
    menu.press("Quitar de mis gymbros");
    expect(removeMutate).not.toHaveBeenCalled();

    expect(mockShow).toHaveBeenCalledTimes(2);
    const confirm = dialog(1);
    expect(confirm.options.title).toBe("Quitar gymbro");
    expect(confirm.options.message).toBe(
      "¿Quitar a Juan de tus gymbros? Dejarás de ver sus rutinas compartidas."
    );
    confirm.press("Quitar de mis gymbros");

    expect(removeMutate).toHaveBeenCalledTimes(1);
    expect(removeMutate).toHaveBeenCalledWith("u-juan", expect.anything());
  });

  it("does not remove when the confirmation is cancelled", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Opciones de Juan" }));
    dialog(0).press("Quitar de mis gymbros");
    dialog(1).press("Cancelar");

    expect(removeMutate).not.toHaveBeenCalled();
  });

  it("offers no menu when the person is not a gymbro", async () => {
    (useGymbroProfile as jest.Mock).mockReturnValue({
      data: {
        id: "u-juan",
        user_name: "juan",
        first_name: "Juan",
        last_name: null,
        avatar_url: null,
        bio: null,
        relation: "none",
        friendship_id: null,
        is_self: false,
        can_view_full: false,
      },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
    await setup();

    expect(screen.queryByRole("button", { name: "Opciones de Juan" })).toBeNull();
    expect(screen.getByRole("button", { name: "Agregar a mis gymbros" })).toBeTruthy();
  });
});

describe("UserProfile, title", () => {
  it("shows the title in capitals, like the other screens", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "PERFIL" })).toBeTruthy();
  });
});
