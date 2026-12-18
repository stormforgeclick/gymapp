import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { useLogin, useRegister } from "@/hooks/api/auth";
import { LoginView } from "../LoginView";
import { RegisterView } from "../RegisterView";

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
jest.mock("expo-router", () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock("@/hooks/api/auth", () => ({ useLogin: jest.fn(), useRegister: jest.fn() }));

// What Supabase answers: a stable code and an English message.
const supabaseError = (code: string | undefined, message: string) =>
  Object.assign(new Error(message), { code });

const failWith = (hook: typeof useLogin | typeof useRegister, error: Error | null) =>
  (hook as jest.Mock).mockReturnValue({ mutate: jest.fn(), isPending: false, error });

describe("auth errors", () => {
  describe("login", () => {
    it("says that the credentials are wrong in Spanish", async () => {
      failWith(useLogin, supabaseError("invalid_credentials", "Invalid login credentials"));
      await render(<LoginView />);

      expect(screen.getByText("El correo o la contraseña no son correctos")).toBeTruthy();
      expect(screen.queryByText("Invalid login credentials")).toBeNull();
    });

    it("shows a generic message for an error it does not know, never the raw text", async () => {
      failWith(useLogin, supabaseError(undefined, "Database error querying schema"));
      await render(<LoginView />);

      expect(screen.getByText("Algo salió mal. Inténtalo de nuevo.")).toBeTruthy();
      expect(screen.queryByText("Database error querying schema")).toBeNull();
    });

    it("shows no error before trying", async () => {
      failWith(useLogin, null);
      await render(<LoginView />);

      expect(screen.queryByText("Algo salió mal. Inténtalo de nuevo.")).toBeNull();
    });
  });

  describe("register", () => {
    it("says that the account already exists in Spanish", async () => {
      failWith(useRegister, supabaseError("user_already_exists", "User already registered"));
      await render(<RegisterView />);

      expect(screen.getByText("Ya existe una cuenta con este correo")).toBeTruthy();
      expect(screen.queryByText("User already registered")).toBeNull();
    });

    it("shows a generic message for an error it does not know, never the raw text", async () => {
      failWith(useRegister, supabaseError(undefined, "Database error saving new user"));
      await render(<RegisterView />);

      expect(screen.getByText("Algo salió mal. Inténtalo de nuevo.")).toBeTruthy();
      expect(screen.queryByText("Database error saving new user")).toBeNull();
    });

    it("says that the email is not valid", async () => {
      failWith(useRegister, supabaseError("email_address_invalid", 'Email address "a@b" is invalid'));
      await render(<RegisterView />);

      expect(screen.getByText("El correo no es válido")).toBeTruthy();
    });

    // The confirmation email could not go out (the project's hourly email limit, or an address
    // its email service won't send to): it is not the person trying too often.
    it.each(["over_email_send_rate_limit", "email_address_not_authorized"])(
      "says the confirmation email could not be sent, not that there were too many attempts (%s)",
      async (code) => {
        failWith(useRegister, supabaseError(code, "Email rate limit exceeded"));
        await render(<RegisterView />);

        expect(
          screen.getByText("No pudimos enviar el correo. Intenta de nuevo en un rato.")
        ).toBeTruthy();
        expect(
          screen.queryByText("Demasiados intentos. Espera un momento y vuelve a intentarlo.")
        ).toBeNull();
      }
    );
  });
});

// S3: free text is left to the native field (`defaultValue`, never `value`), so
// typing in the middle of a word keeps the cursor; what was typed is still sent.
describe("auth fields", () => {
  const expectUncontrolled = (labels: string[]) => {
    for (const label of labels) {
      const field = screen.getByLabelText(label);
      expect(field.props.value).toBeUndefined();
      expect(field.props.defaultValue).toBe("");
    }
  };

  it("log in leaves its fields uncontrolled and sends what was typed", async () => {
    const mutate = jest.fn();
    (useLogin as jest.Mock).mockReturnValue({ mutate, isPending: false, error: null });
    await render(<LoginView />);

    expectUncontrolled(["Correo electrónico", "Contraseña"]);
    await fireEvent.changeText(screen.getByTestId("login-email"), "ana@example.com");
    await fireEvent.changeText(screen.getByTestId("login-password"), "clave-segura");
    await fireEvent.press(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(mutate).toHaveBeenCalledWith(
      { email: "ana@example.com", password: "clave-segura" },
      expect.anything()
    );
  });

  it("sign up leaves its fields uncontrolled", async () => {
    failWith(useRegister, null);
    await render(<RegisterView />);

    expectUncontrolled(["Nombre", "Correo electrónico", "Contraseña", "Confirmar contraseña"]);
  });
});

describe("auth links", () => {
  beforeEach(() => jest.clearAllMocks());

  it("opens the terms and the privacy policy from the sign-up footer, in the app's language", async () => {
    failWith(useRegister, null);
    await render(<RegisterView />);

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

  it("goes from log in to the forgotten password screen", async () => {
    failWith(useLogin, null);
    await render(<LoginView />);

    await fireEvent.press(screen.getByText("¿Olvidaste tu contraseña?"));

    expect(router.push).toHaveBeenCalledWith("/forgot-password");
  });
});
