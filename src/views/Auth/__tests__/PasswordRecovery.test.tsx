import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { ForgotPasswordView } from "../ForgotPasswordView";
import { ResetPasswordView } from "../ResetPasswordView";

jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: jest.fn(),
      setSession: jest.fn(),
      exchangeCodeForSession: jest.fn(),
      updateUser: jest.fn(),
      getSession: jest.fn(),
      getUser: jest.fn(),
      signOut: jest.fn(),
    },
  },
}));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
// Each variant of the app has its own scheme: the development one here.
jest.mock("expo-linking", () => ({
  createURL: jest.fn((path: string) => `gymbroapp-dev://${path}`),
  useLinkingURL: jest.fn(),
}));
jest.mock("expo-router", () => ({ router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() } }));
const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const useURL = Linking.useLinkingURL as jest.Mock;

// An access token as Supabase signs it: only its payload (the user) matters here.
const token = (sub: string) =>
  `header.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.signature`;

let client: QueryClient;
const wrap = (ui: ReactNode) =>
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  // The server recognizes the link's token as Ana's.
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "ana@example.com" } }, error: null });
});
afterEach(() => client.clear());

const NEUTRAL =
  "Si hay una cuenta con ese correo, te enviamos un enlace para crear una contraseña nueva. Revisa tu bandeja de entrada.";

describe("forgot password", () => {
  const ask = async (email: string) => {
    await wrap(<ForgotPasswordView />);
    await fireEvent.changeText(screen.getByTestId("forgot-email"), email);
    await fireEvent.press(screen.getByText("Enviar enlace"));
  };

  it("sends the link that opens this variant of the app on the new password screen", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });

    await ask(" ana@example.com ");

    await waitFor(() => expect(screen.getByText(NEUTRAL)).toBeTruthy());
    expect(Linking.createURL).toHaveBeenCalledWith("reset-password");
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("ana@example.com", {
      redirectTo: "gymbroapp-dev://reset-password",
    });
  });

  // The screen can't be used to find out which emails have an account.
  it("says the same whatever the server answers", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("User not found"), { code: "user_not_found" }),
    });

    await ask("nadie@example.com");

    await waitFor(() => expect(screen.getByText(NEUTRAL)).toBeTruthy());
    expect(screen.queryByText("User not found")).toBeNull();
  });

  it("asks for a valid email before sending anything", async () => {
    await ask("ana");

    expect(screen.getByText("Ingresa un correo electrónico válido")).toBeTruthy();
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("reset password from the link", () => {
  const typeNewPassword = async (password: string, confirm = password) => {
    await fireEvent.changeText(await screen.findByTestId("reset-password"), password);
    await fireEvent.changeText(screen.getByTestId("reset-confirm"), confirm);
    await fireEvent.press(screen.getByText("Guardar contraseña"));
  };

  it("takes the session from the link, saves the new password and enters the app", async () => {
    useURL.mockReturnValue(
      `gymbroapp-dev://reset-password#access_token=${token("u1")}&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery`
    );
    auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: null });

    await wrap(<ResetPasswordView />);
    expect(screen.getByText("NUEVA CONTRASEÑA")).toBeTruthy();
    expect(await screen.findByText("Nueva contraseña para ana@example.com")).toBeTruthy();
    await typeNewPassword("nueva-clave-1");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: token("u1"), refresh_token: "RT" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "nueva-clave-1" });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith("Contraseña actualizada", { tone: "success" });
  });

  it("exchanges the code of a link of the PKCE flow", async () => {
    useURL.mockReturnValue("gymbroapp-dev://reset-password?code=abc123");
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: {}, user: { id: "u1", email: "ana@example.com" } },
      error: null,
    });

    await wrap(<ResetPasswordView />);

    await waitFor(() => expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc123"));
    expect(await screen.findByTestId("reset-password")).toBeTruthy();
    expect(screen.getByText("Nueva contraseña para ana@example.com")).toBeTruthy();
  });

  // A link of someone else's account is noticed before choosing a password for it.
  it("says which account the new password is for", async () => {
    useURL.mockReturnValue(`gymbroapp://reset-password#access_token=${token("u2")}&refresh_token=RT&type=recovery`);
    auth.getUser.mockResolvedValue({ data: { user: { id: "u2", email: "otra@example.com" } }, error: null });
    auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });

    await wrap(<ResetPasswordView />);

    expect(await screen.findByText("Nueva contraseña para otra@example.com")).toBeTruthy();
    expect(auth.getUser).toHaveBeenCalledWith(token("u2"));
  });

  it("says that a link the server does not accept is not valid, and signs nobody out", async () => {
    useURL.mockReturnValue("gymbroapp://reset-password#access_token=x&refresh_token=y");
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } }, error: null });
    auth.getUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("invalid JWT"), { code: "bad_jwt" }),
    });

    await wrap(<ResetPasswordView />);

    expect(
      await screen.findByText("El enlace no es válido o ya caducó. Pide uno nuevo desde el inicio de sesión.")
    ).toBeTruthy();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it("says that a link that expired is not valid, and sets no session", async () => {
    useURL.mockReturnValue(
      "gymbroapp://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
    );

    await wrap(<ResetPasswordView />);

    expect(
      await screen.findByText("El enlace no es válido o ya caducó. Pide uno nuevo desde el inicio de sesión.")
    ).toBeTruthy();
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(screen.queryByTestId("reset-password")).toBeNull();
  });

  it("checks the new password before saving it", async () => {
    useURL.mockReturnValue(`gymbroapp://reset-password#access_token=${token("u1")}&refresh_token=RT&type=recovery`);
    auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });

    await wrap(<ResetPasswordView />);
    await typeNewPassword("corta");
    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres")).toBeTruthy();
    await typeNewPassword("nueva-clave-1", "nueva-clave-2");
    expect(screen.getByText("Las contraseñas no coinciden")).toBeTruthy();

    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});
