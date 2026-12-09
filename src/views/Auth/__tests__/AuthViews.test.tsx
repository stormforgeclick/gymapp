import { render, screen } from "@testing-library/react-native";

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
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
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
  });
});
