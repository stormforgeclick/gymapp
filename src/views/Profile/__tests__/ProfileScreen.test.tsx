import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  useMyProfile,
  useRemoveAvatar,
  useUpdateProfile,
  useUploadAvatar,
} from "@/hooks/api/profile";
import { useSetSplitPrivacy, useSplits } from "@/hooks/api/splits";
import ProfileScreen from "..";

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
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: jest.fn() }) }));
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

jest.mock("@/hooks/api/profile", () => ({
  useMyProfile: jest.fn(),
  useRemoveAvatar: jest.fn(),
  useUpdateProfile: jest.fn(),
  useUploadAvatar: jest.fn(),
}));
jest.mock("@/hooks/api/splits", () => ({
  useSetSplitPrivacy: jest.fn(),
  useSplits: jest.fn(),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const updateMutate = jest.fn();
const splitMutate = jest.fn();
const mutation = () => ({ mutate: jest.fn(), isPending: false });

beforeEach(() => {
  updateMutate.mockReset();
  splitMutate.mockReset();
  (useMyProfile as jest.Mock).mockReturnValue({
    data: {
      id: "me",
      user_name: "ana",
      first_name: "Ana",
      last_name: null,
      avatar_url: null,
      bio: null,
      profile_privacy: "gymbros",
      rest_timer_seconds: 90,
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  });
  (useUpdateProfile as jest.Mock).mockReturnValue({ mutate: updateMutate, isPending: false });
  (useUploadAvatar as jest.Mock).mockReturnValue(mutation());
  (useRemoveAvatar as jest.Mock).mockReturnValue(mutation());
  (useSplits as jest.Mock).mockReturnValue({
    data: [{ id: "s1", name: "PPL", privacy: "public", routines: 3 }],
  });
  (useSetSplitPrivacy as jest.Mock).mockReturnValue({ mutate: splitMutate, isPending: false });
});

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ProfileScreen />
    </SafeAreaProvider>
  );

const labelsOf = (group: ReturnType<typeof screen.getByLabelText>) =>
  within(group)
    .getAllByRole("radio")
    .map((radio) => radio.props.accessibilityLabel);

describe("ProfileScreen, privacy selectors", () => {
  it("shows the profile and the split selectors with the same labels in the same order", async () => {
    await setup();

    const profileGroup = screen.getByLabelText("Quién puede ver tu perfil");
    const splitGroup = screen.getByLabelText("Quién puede ver las rutinas de PPL");

    expect(labelsOf(profileGroup)).toEqual(["Privado", "Gymbros", "Público"]);
    expect(labelsOf(splitGroup)).toEqual(["Privado", "Gymbros", "Público"]);
  });

  it("keeps the values each selector saves", async () => {
    await setup();

    const profileGroup = screen.getByLabelText("Quién puede ver tu perfil");
    await fireEvent.press(within(profileGroup).getByRole("radio", { name: "Público" }));
    expect(updateMutate).toHaveBeenCalledWith({ profile_privacy: "public" }, expect.anything());

    const splitGroup = screen.getByLabelText("Quién puede ver las rutinas de PPL");
    await fireEvent.press(within(splitGroup).getByRole("radio", { name: "Privado" }));
    expect(splitMutate).toHaveBeenCalledWith({ id: "s1", privacy: "private" }, expect.anything());
  });
});

describe("ProfileScreen, rest timer setting", () => {
  it("shows the saved rest duration and saves preset and stepper changes", async () => {
    await setup();

    expect(screen.getByText("Descanso entre series")).toBeTruthy();

    const presets = screen.getByLabelText("Tiempos rápidos de descanso");
    expect(within(presets).getByRole("radio", { name: "1:30" }).props.accessibilityState).toEqual({
      checked: true,
    });

    await fireEvent.press(within(presets).getByRole("radio", { name: "2:00" }));
    expect(updateMutate).toHaveBeenCalledWith({ rest_timer_seconds: 120 }, expect.anything());

    await fireEvent.press(screen.getByRole("button", { name: "Sumar 15 segundos de descanso" }));
    expect(updateMutate).toHaveBeenCalledWith({ rest_timer_seconds: 105 }, expect.anything());

    await fireEvent.press(screen.getByRole("button", { name: "Restar 15 segundos de descanso" }));
    expect(updateMutate).toHaveBeenCalledWith({ rest_timer_seconds: 75 }, expect.anything());
  });
});
