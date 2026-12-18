import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import SettingsScreen from "..";
import { ChangePasswordView } from "../ChangePasswordView";
import { DeleteAccountView } from "../DeleteAccountView";

const mockRemove = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: jest.fn(),
    auth: { signInWithPassword: jest.fn(), updateUser: jest.fn(), signOut: jest.fn() },
    storage: { from: () => ({ remove: mockRemove }) },
  },
}));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
  getLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock("expo-router", () => {
  const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn() };
  return { router: mockRouter, useRouter: () => mockRouter };
});
const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));
jest.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: "u1", email: "ana@example.com" } }, isLoading: false }),
}));

const rpc = supabase.rpc as jest.Mock;
const auth = supabase.auth as unknown as Record<string, jest.Mock>;

let client: QueryClient;
const wrap = (ui: ReactNode) =>
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  mockRemove.mockResolvedValue({ data: [], error: null });
  auth.signOut.mockResolvedValue({ error: null });
});
afterEach(() => client.clear());

describe("Ajustes", () => {
  it("opens the terms and the privacy policy in the app's language", async () => {
    await wrap(<SettingsScreen />);

    await fireEvent.press(screen.getByText("Términos de uso"));
    await fireEvent.press(screen.getByText("Política de privacidad"));

    expect(WebBrowser.openBrowserAsync).toHaveBeenNthCalledWith(
      1,
      "https://stormforgeclick.github.io/gymapp/legal/terms-es.html"
    );
    expect(WebBrowser.openBrowserAsync).toHaveBeenNthCalledWith(
      2,
      "https://stormforgeclick.github.io/gymapp/legal/privacy-es.html"
    );
  });

  it("leads to changing the password and to deleting the account", async () => {
    await wrap(<SettingsScreen />);

    await fireEvent.press(screen.getByText("Cambiar contraseña"));
    await fireEvent.press(screen.getByText("Borrar cuenta"));

    expect(router.push).toHaveBeenNthCalledWith(1, "/change-password");
    expect(router.push).toHaveBeenNthCalledWith(2, "/delete-account");
  });
});

describe("delete account", () => {
  const submit = () => screen.getByTestId("delete-account-submit");

  it("says what is lost and what others keep", async () => {
    await wrap(<DeleteAccountView />);

    expect(screen.getByText(/tus rutinas, tus entrenos y tus amistades/)).toBeTruthy();
    expect(screen.getByText(/Las copias que otros hicieron de tus rutinas se quedan/)).toBeTruthy();
  });

  // S3: the field is left to the native field, so typing mid-word keeps the cursor.
  it("leaves the email field uncontrolled", async () => {
    await wrap(<DeleteAccountView />);
    const field = screen.getByTestId("delete-account-email");

    expect(field.props.value).toBeUndefined();
    expect(field.props.defaultValue).toBe("");
  });

  it("is enabled only once the email is typed, whatever its case and spaces around it", async () => {
    await wrap(<DeleteAccountView />);
    const field = screen.getByTestId("delete-account-email");

    expect(submit()).toBeDisabled();
    for (const other of ["ana@example.co", "ana@example.com.ar", "ana @example.com", ""]) {
      await fireEvent.changeText(field, other);
      expect(submit()).toBeDisabled();
    }
    for (const same of ["ana@example.com", " ANA@Example.com "]) {
      await fireEvent.changeText(field, same);
      expect(submit()).not.toBeDisabled();
    }
  });

  // The account is already gone: failing to forget the session must not say otherwise.
  it("goes to log in even when signing out on the phone fails after deleting", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    auth.signOut.mockResolvedValue({ error: new Error("storage failed") });
    await wrap(<DeleteAccountView />);

    await fireEvent.changeText(screen.getByTestId("delete-account-email"), "ana@example.com");
    await fireEvent.press(submit());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("deletes the account, signs out on this phone and goes to log in", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await wrap(<DeleteAccountView />);

    await fireEvent.changeText(screen.getByTestId("delete-account-email"), "ana@example.com");
    await fireEvent.press(submit());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(mockRemove).toHaveBeenCalledWith(["u1/avatar"]);
    expect(rpc).toHaveBeenCalledWith("delete_my_account");
    // The user no longer exists on the server: the session ends only here.
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(auth.signOut.mock.invocationCallOrder[0]);
  });

  it("stays signed in and says so when the account could not be deleted", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom", code: "P0001" } });
    await wrap(<DeleteAccountView />);

    await fireEvent.changeText(screen.getByTestId("delete-account-email"), "ana@example.com");
    await fireEvent.press(submit());

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith("No pudimos borrar tu cuenta. Inténtalo de nuevo.", {
        tone: "error",
      })
    );
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("change password", () => {
  const fill = async (current: string, next: string, confirm = next) => {
    await fireEvent.changeText(screen.getByTestId("current-password"), current);
    await fireEvent.changeText(screen.getByTestId("new-password"), next);
    await fireEvent.changeText(screen.getByTestId("confirm-password"), confirm);
    await fireEvent.press(screen.getByText("Guardar contraseña"));
  };

  // S3: the fields are left to the native field, so typing mid-word keeps the cursor.
  it("leaves its fields uncontrolled", async () => {
    await wrap(<ChangePasswordView />);

    for (const id of ["current-password", "new-password", "confirm-password"]) {
      expect(screen.getByTestId(id).props.value).toBeUndefined();
      expect(screen.getByTestId(id).props.defaultValue).toBe("");
    }
  });

  it("says that a wrong current password is wrong and never changes it", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error("Invalid login credentials"), { code: "invalid_credentials" }),
    });
    await wrap(<ChangePasswordView />);

    await fill("mala-clave", "nueva-clave-1");

    expect(await screen.findByText("La contraseña actual no es correcta")).toBeTruthy();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@example.com", password: "mala-clave" });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("changes it once the current password is right", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    await wrap(<ChangePasswordView />);

    await fill("buena-clave", "nueva-clave-1");

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "nueva-clave-1" });
    expect(mockToast).toHaveBeenCalledWith("Contraseña actualizada", { tone: "success" });
  });

  it("shows why the server refused the new one", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    auth.updateUser.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("Password should be stronger"), { code: "weak_password" }),
    });
    await wrap(<ChangePasswordView />);

    await fill("buena-clave", "12345678");

    expect(
      await screen.findByText(
        "La contraseña es muy débil o muy común. Prueba con una más larga y difícil de adivinar."
      )
    ).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it("asks for at least 8 characters and the same password twice", async () => {
    await wrap(<ChangePasswordView />);

    await fill("buena-clave", "corta");
    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres")).toBeTruthy();
    await fill("buena-clave", "nueva-clave-1", "nueva-clave-2");
    expect(screen.getByText("Las contraseñas no coinciden")).toBeTruthy();

    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});
