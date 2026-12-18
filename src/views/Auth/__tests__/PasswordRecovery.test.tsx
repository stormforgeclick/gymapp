import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import type { ReactNode } from "react";

import { createDetachedClient, supabase } from "@/lib/supabase";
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
  createDetachedClient: jest.fn(),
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
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: jest.fn() },
}));
const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const useURL = Linking.useLinkingURL as jest.Mock;
// The client that only lives while the new password is saved.
const detached = { setSession: jest.fn(), updateUser: jest.fn() };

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
  auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });
  (createDetachedClient as jest.Mock).mockReturnValue({ auth: detached });
  detached.setSession.mockImplementation(async (tokens: object) => ({
    data: { session: { ...tokens, user: { id: "u1" } } },
    error: null,
  }));
  detached.updateUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  (router.canGoBack as jest.Mock).mockReturnValue(true);
});
afterEach(() => client.clear());

const NEUTRAL =
  "Si hay una cuenta con ese correo, te enviamos un enlace para crear una contraseña nueva. Revisa tu bandeja de entrada y el spam. Si no llega en unos minutos, vuelve a intentarlo más tarde.";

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

  // The server only tries to send for an email that has an account, so an error about sending
  // (its hourly limit, or an address its email service won't send to) would tell that the
  // account exists. The neutral answer already says to try again later if nothing arrives.
  it.each(["over_email_send_rate_limit", "email_address_not_authorized"])(
    "says the same when the server could not send the email (%s)",
    async (code) => {
      auth.resetPasswordForEmail.mockResolvedValue({
        data: null,
        error: Object.assign(new Error("Email rate limit exceeded"), { code, status: 429 }),
      });

      await ask("ana@example.com");

      await waitFor(() => expect(screen.getByText(NEUTRAL)).toBeTruthy());
      expect(
        screen.queryByText("No pudimos enviar el correo. Intenta de nuevo en un rato.")
      ).toBeNull();
    }
  );

  // S3: the email is left to the native field, so typing mid-word keeps the cursor.
  it("leaves the email to the field, without controlling it", async () => {
    await wrap(<ForgotPasswordView />);
    const email = screen.getByTestId("forgot-email");

    expect(email.props.value).toBeUndefined();
    expect(email.props.defaultValue).toBe("");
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
  const implicitLink = (sub: string) =>
    `gymbroapp-dev://reset-password#access_token=${token(sub)}&expires_in=3600&refresh_token=RT&token_type=bearer&type=recovery`;
  const expectMainSessionUntouched = () => {
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  };

  it("opening a valid link only says whose password it sets: the session of the app is untouched", async () => {
    useURL.mockReturnValue(implicitLink("u1"));
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "someone-else" } } }, error: null });

    await wrap(<ResetPasswordView />);
    expect(screen.getByText("NUEVA CONTRASEÑA")).toBeTruthy();
    expect(await screen.findByText("Nueva contraseña para ana@example.com")).toBeTruthy();

    expect(auth.getUser).toHaveBeenCalledWith(token("u1"));
    expectMainSessionUntouched();
  });

  // S3: both fields are left to the native field, so typing mid-word keeps the cursor.
  it("leaves the new password fields to the field, without controlling them", async () => {
    useURL.mockReturnValue(implicitLink("u1"));
    await wrap(<ResetPasswordView />);

    for (const field of [await screen.findByTestId("reset-password"), screen.getByTestId("reset-confirm")]) {
      expect(field.props.value).toBeUndefined();
      expect(field.props.defaultValue).toBe("");
    }
  });

  it("leaving the screen without saving changes nothing", async () => {
    useURL.mockReturnValue(implicitLink("u1"));

    const view = await wrap(<ResetPasswordView />);
    await screen.findByTestId("reset-password");
    await view.unmount();

    expectMainSessionUntouched();
    expect(detached.updateUser).not.toHaveBeenCalled();
  });

  it("cancel goes back and changes nothing", async () => {
    useURL.mockReturnValue(implicitLink("u1"));

    await wrap(<ResetPasswordView />);
    await screen.findByTestId("reset-password");
    await fireEvent.press(screen.getByText("Cancelar"));

    expect(router.back).toHaveBeenCalled();
    expectMainSessionUntouched();
  });

  it("cancel with nowhere to go back to goes to the log in when signed out", async () => {
    useURL.mockReturnValue(implicitLink("u1"));
    (router.canGoBack as jest.Mock).mockReturnValue(false);

    await wrap(<ResetPasswordView />);
    await screen.findByTestId("reset-password");
    await fireEvent.press(screen.getByText("Cancelar"));

    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(router.back).not.toHaveBeenCalled();
    expectMainSessionUntouched();
  });

  it("cancel is there also when the link is not valid", async () => {
    useURL.mockReturnValue("gymbroapp://reset-password#error=access_denied&error_code=otp_expired");

    await wrap(<ResetPasswordView />);
    await screen.findByText("El enlace no es válido o ya caducó. Pide uno nuevo desde el inicio de sesión.");
    await fireEvent.press(screen.getByText("Cancelar"));

    expect(router.back).toHaveBeenCalled();
  });

  it("a password the server refuses shows the error and changes nothing", async () => {
    useURL.mockReturnValue(implicitLink("u1"));
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "someone-else" } } }, error: null });
    detached.updateUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("Password is known to be weak"), { code: "weak_password" }),
    });

    await wrap(<ResetPasswordView />);
    await typeNewPassword("password123");

    expect(
      await screen.findByText("La contraseña es muy débil o muy común. Prueba con una más larga y difícil de adivinar.")
    ).toBeTruthy();
    expect(detached.updateUser).toHaveBeenCalledWith({ password: "password123" });
    expectMainSessionUntouched();
    expect(router.replace).not.toHaveBeenCalled();
    // The person can fix it and try again.
    expect(screen.getByTestId("reset-password")).toBeTruthy();
  });

  it("saves the new password, then enters the app with the link's session", async () => {
    useURL.mockReturnValue(implicitLink("u1"));

    await wrap(<ResetPasswordView />);
    expect(await screen.findByText("Nueva contraseña para ana@example.com")).toBeTruthy();
    await typeNewPassword("nueva-clave-1");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
    expect(detached.setSession).toHaveBeenCalledWith({ access_token: token("u1"), refresh_token: "RT" });
    expect(detached.updateUser).toHaveBeenCalledWith({ password: "nueva-clave-1" });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: token("u1"), refresh_token: "RT" });
    expect(detached.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      auth.setSession.mock.invocationCallOrder[0]
    );
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith("Contraseña actualizada", { tone: "success" });
  });

  it("after saving, signs out on this phone a different account that was signed in, then enters", async () => {
    useURL.mockReturnValue(implicitLink("u1"));
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "someone-else" } } }, error: null });

    await wrap(<ResetPasswordView />);
    await typeNewPassword("nueva-clave-1");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(detached.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      auth.signOut.mock.invocationCallOrder[0]
    );
    expect(auth.signOut.mock.invocationCallOrder[0]).toBeLessThan(
      auth.setSession.mock.invocationCallOrder[0]
    );
  });

  it("exchanges the code of a link of the PKCE flow, and signs out its session if left unsaved", async () => {
    useURL.mockReturnValue("gymbroapp-dev://reset-password?code=abc123");
    auth.exchangeCodeForSession.mockResolvedValue({
      data: {
        session: { access_token: "PA", refresh_token: "PR", user: { id: "u1" } },
        user: { id: "u1", email: "ana@example.com" },
      },
      error: null,
    });

    const view = await wrap(<ResetPasswordView />);

    await waitFor(() => expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc123"));
    expect(await screen.findByTestId("reset-password")).toBeTruthy();
    expect(screen.getByText("Nueva contraseña para ana@example.com")).toBeTruthy();

    // Nobody was signed in before the exchange; now the link's account is.
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } }, error: null });
    await view.unmount();
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" }));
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
    expectMainSessionUntouched();
  });

  it("says that a link that expired is not valid, and sets no session", async () => {
    useURL.mockReturnValue(
      "gymbroapp://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
    );

    await wrap(<ResetPasswordView />);

    expect(
      await screen.findByText("El enlace no es válido o ya caducó. Pide uno nuevo desde el inicio de sesión.")
    ).toBeTruthy();
    expectMainSessionUntouched();
    expect(screen.queryByTestId("reset-password")).toBeNull();
  });

  it("checks the new password before saving it", async () => {
    useURL.mockReturnValue(implicitLink("u1"));

    await wrap(<ResetPasswordView />);
    await typeNewPassword("corta");
    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres")).toBeTruthy();
    await typeNewPassword("nueva-clave-1", "nueva-clave-2");
    expect(screen.getByText("Las contraseñas no coinciden")).toBeTruthy();

    expect(detached.updateUser).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});
