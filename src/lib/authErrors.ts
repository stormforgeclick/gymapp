import type { TranslationKey } from "@/i18n";

type AuthErrorKey = Extract<TranslationKey, `auth.errors.${string}`>;

// Supabase Auth's stable error codes: https://supabase.com/docs/guides/auth/debugging/error-codes
const BY_CODE: Record<string, AuthErrorKey> = {
  invalid_credentials: "auth.errors.invalidCredentials",
  email_not_confirmed: "auth.errors.emailNotConfirmed",
  user_already_exists: "auth.errors.userExists",
  email_exists: "auth.errors.userExists",
  weak_password: "auth.errors.weakPassword",
  over_request_rate_limit: "auth.errors.rateLimit",
  // The project's email service won't send now (its hourly limit) or to that address: not
  // something the person did too often.
  over_email_send_rate_limit: "auth.errors.emailSendFailed",
  email_address_not_authorized: "auth.errors.emailSendFailed",
  email_address_invalid: "auth.errors.invalidEmail",
};

// Older servers and the network layer only say what happened in English text.
const BY_MESSAGE: [pattern: RegExp, key: AuthErrorKey][] = [
  [/invalid login credentials/i, "auth.errors.invalidCredentials"],
  [/email not confirmed/i, "auth.errors.emailNotConfirmed"],
  [/already registered/i, "auth.errors.userExists"],
  [/password should/i, "auth.errors.weakPassword"],
  [/email rate limit|email address not authorized/i, "auth.errors.emailSendFailed"],
  [/rate limit/i, "auth.errors.rateLimit"],
  // "Email address \"x\" is invalid", or "Unable to validate email address: invalid format".
  [/email address .*is invalid|unable to validate email address/i, "auth.errors.invalidEmail"],
  [/network request failed|failed to fetch/i, "auth.errors.network"],
];

/**
 * The message to show for a failed log in, sign up or password change. It is always a translated one:
 * the code decides first, then the English message, and anything else is generic.
 */
export function authErrorKey(error: unknown): AuthErrorKey {
  const { code, message, name } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
  };

  if (typeof code === "string" && Object.hasOwn(BY_CODE, code)) return BY_CODE[code];
  // supabase-js names a request that never reached the server this way.
  if (name === "AuthRetryableFetchError") return "auth.errors.network";
  if (typeof message === "string") {
    const match = BY_MESSAGE.find(([pattern]) => pattern.test(message));
    if (match) return match[1];
  }
  return "auth.errors.generic";
}
