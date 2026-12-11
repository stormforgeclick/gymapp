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
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));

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
const mutation = () => ({ mutate: jest.fn(), isPending: false });

beforeEach(() => {
  importMutate.mockReset();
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
  (useRemoveGymbro as jest.Mock).mockReturnValue(mutation());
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
