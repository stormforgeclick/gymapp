import { en } from "@/i18n/en";
import { es } from "@/i18n/es";
import { translate } from "@/i18n/translate";
import { authErrorKey } from "../authErrors";

// Supabase errors carry a stable `code` and an English `message`.
const authError = (fields: { code?: string; message?: string; name?: string; status?: number }) =>
  Object.assign(new Error(fields.message ?? ""), fields);

describe("authErrorKey", () => {
  describe("by the error code", () => {
    it.each([
      ["invalid_credentials", "auth.errors.invalidCredentials"],
      ["email_not_confirmed", "auth.errors.emailNotConfirmed"],
      ["user_already_exists", "auth.errors.userExists"],
      ["email_exists", "auth.errors.userExists"],
      ["weak_password", "auth.errors.weakPassword"],
      ["over_request_rate_limit", "auth.errors.rateLimit"],
      // The project can't send more emails now (or not to that address): not the person's attempts.
      ["over_email_send_rate_limit", "auth.errors.emailSendFailed"],
      ["email_address_not_authorized", "auth.errors.emailSendFailed"],
      ["email_address_invalid", "auth.errors.invalidEmail"],
    ])("maps %s", (code, key) => {
      expect(authErrorKey(authError({ code, message: "anything" }))).toBe(key);
    });

    it("trusts the code over a message that says something else", () => {
      expect(
        authErrorKey(authError({ code: "weak_password", message: "Invalid login credentials" }))
      ).toBe("auth.errors.weakPassword");
    });
  });

  describe("by the message, when there is no known code", () => {
    it.each([
      ["Invalid login credentials", "auth.errors.invalidCredentials"],
      ["Email not confirmed", "auth.errors.emailNotConfirmed"],
      ["User already registered", "auth.errors.userExists"],
      ["Password should be at least 6 characters.", "auth.errors.weakPassword"],
      ["Email rate limit exceeded", "auth.errors.emailSendFailed"],
      ["Email address not authorized", "auth.errors.emailSendFailed"],
      ["Request rate limit reached", "auth.errors.rateLimit"],
      ["Network request failed", "auth.errors.network"],
      ["Failed to fetch", "auth.errors.network"],
      ['Email address "ana@example" is invalid', "auth.errors.invalidEmail"],
      ["Unable to validate email address: invalid format", "auth.errors.invalidEmail"],
    ])("maps %p", (message, key) => {
      expect(authErrorKey(authError({ message }))).toBe(key);
    });

    it("reads the message when the code is one it does not know", () => {
      expect(
        authErrorKey(authError({ code: "unexpected_failure", message: "Invalid login credentials" }))
      ).toBe("auth.errors.invalidCredentials");
    });
  });

  it("recognizes a request that never reached the server", () => {
    expect(authErrorKey(authError({ name: "AuthRetryableFetchError", message: "{}" }))).toBe(
      "auth.errors.network"
    );
  });

  describe("anything else", () => {
    it.each([
      authError({ message: "Database error saving new user" }),
      authError({ code: "unexpected_failure" }),
      { message: 42 },
      "Invalid login credentials but as a bare string",
      null,
      undefined,
    ])("falls back to the generic message for %p", (error) => {
      expect(authErrorKey(error)).toBe("auth.errors.generic");
    });
  });

  it("never shows the raw English text: every key reads in Spanish and in English", () => {
    const keys = [
      "invalid_credentials",
      "email_not_confirmed",
      "user_already_exists",
      "weak_password",
      "over_request_rate_limit",
    ].map((code) => authErrorKey(authError({ code })));
    keys.push(authErrorKey(authError({ message: "Failed to fetch" })), authErrorKey(null));

    for (const key of keys) {
      // `translate` throws for a key the dictionary lacks.
      expect(translate(es, key)).toEqual(expect.any(String));
      expect(translate(en, key)).toEqual(expect.any(String));
    }
    expect(translate(es, "auth.errors.invalidCredentials")).toBe(
      "El correo o la contraseña no son correctos"
    );
  });

  it("says plainly that the email is not valid, in Spanish and in English", () => {
    const key = authErrorKey(authError({ code: "email_address_invalid", message: "anything" }));

    expect(translate(es, key)).toBe("El correo no es válido");
    expect(translate(en, key)).toBe("That email isn't valid");
  });
});
