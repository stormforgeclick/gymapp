import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { AppState, type AppStateStatus, Linking, Platform } from "react-native";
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
jest.mock("expo-notifications", () => ({
  AndroidImportance: { LOW: 4, HIGH: 6 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  deleteNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted", canAskAgain: true })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted", canAskAgain: true })),
}));

const originalOS = Platform.OS;
const setOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: os });
};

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
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
    status: "granted",
    canAskAgain: true,
  });
  (Notifications.requestPermissionsAsync as jest.Mock).mockClear();
  (Notifications.setNotificationChannelAsync as jest.Mock).mockClear();
});

afterEach(() => {
  setOS(originalOS);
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

describe("ProfileScreen, rest alerts", () => {
  let openSettings: jest.SpyInstance;
  let appStateListeners: ((state: AppStateStatus) => void)[] = [];

  beforeEach(() => {
    setOS("android");
    openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    appStateListeners = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
      appStateListeners.push(listener);
      return {
        remove: jest.fn(() => {
          appStateListeners = appStateListeners.filter((item) => item !== listener);
        }),
      };
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const permission = (status: string, canAskAgain: boolean) =>
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status, canAskAgain });

  it("shows that alerts are on, without a button, when permission is granted", async () => {
    await setup();

    expect(await screen.findByText("Alertas de descanso")).toBeTruthy();
    expect(screen.getByText("Activadas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Activar alertas" })).toBeNull();
  });

  it("asks for permission, after creating the Android channel, when the OS can still ask", async () => {
    permission("undetermined", true);
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: "granted",
      canAskAgain: true,
    });
    await setup();

    expect(await screen.findByText("Desactivadas")).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Activar alertas" }));

    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(openSettings).not.toHaveBeenCalled();
    expect(await screen.findByText("Activadas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Activar alertas" })).toBeNull();
  });

  it("opens the system settings when the OS can no longer ask, and re-checks on return", async () => {
    permission("denied", false);
    await setup();

    await fireEvent.press(await screen.findByRole("button", { name: "Activar alertas" }));

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.getByText("Desactivadas")).toBeTruthy();

    permission("granted", true);
    await act(async () => {
      appStateListeners.forEach((listener) => listener("active"));
    });

    expect(screen.getByText("Activadas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Activar alertas" })).toBeNull();
  });

  it("shows no alerts row on web", async () => {
    setOS("web");
    permission("denied", false);
    await setup();

    expect(screen.getByText("Descanso entre series")).toBeTruthy();
    expect(screen.queryByText("Alertas de descanso")).toBeNull();
    expect(screen.queryByRole("button", { name: "Activar alertas" })).toBeNull();
  });
});
