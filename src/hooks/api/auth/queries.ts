import * as Linking from "expo-linking";

import { removeAvatarFile } from "@/hooks/api/profile/queries";
import { beginSignOut, cancelSignOut } from "@/lib/session";
import { createDetachedClient, supabase } from "@/lib/supabase";

export type LoginCredentials = {
  email: string;
  password: string;
};

export type RegisterCredentials = {
  name: string;
  email: string;
  password: string;
  language: "en" | "es";
};

export async function login({ email, password }: LoginCredentials) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function register({
  name,
  email,
  password,
  language,
}: RegisterCredentials) {
  // The profile trigger reads these keys: the first word is the first name
  // and the rest the last name.
  const [firstName, ...rest] = name.split(/\s+/).filter(Boolean);

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        first_name: firstName ?? "",
        last_name: rest.join(" "),
        language,
      },
    },
  });
  if (error) throw error;
  return data;
}

async function signOutByChoice(options?: { scope: "local" }) {
  beginSignOut();
  const { error } = await supabase.auth.signOut(options);
  // A sign-out that did not happen must not turn a later end of the session into one.
  cancelSignOut();
  if (error) throw error;
}

/** The person signs out: what the app keeps on the phone goes with the session (see `AuthProvider`). */
export async function logout() {
  await signOutByChoice();
}

/**
 * Deletes the person's account and everything that is theirs (delete_my_account),
 * then signs out the way `logout` does, so nothing of it stays on the phone. The
 * session ends only here: the user no longer exists on the server.
 */
export async function deleteAccount(userId: string) {
  // Through the Storage API, which also deletes the stored file; the database
  // function deletes any row left. Best effort: there may be no picture.
  await removeAvatarFile(userId).catch(() => {});
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  // The account is gone whatever happens here: a failure to forget the session
  // on the phone is not a failure to delete it.
  await signOutByChoice({ scope: "local" }).catch(() => {});
}

export type ChangePasswordInput = {
  email: string;
  currentPassword: string;
  newPassword: string;
};

/** Thrown when the current password typed to change it is not the right one. */
export class WrongCurrentPasswordError extends Error {
  constructor() {
    super("The current password is not correct");
    this.name = "WrongCurrentPasswordError";
  }
}

/**
 * Changes the password once the current one is proved by signing in again with
 * it: a phone left signed in is not enough to take over the account.
 */
export async function changePassword({ email, currentPassword, newPassword }: ChangePasswordInput) {
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (signInError) {
    const { code } = signInError as { code?: string };
    if (code === "invalid_credentials") throw new WrongCurrentPasswordError();
    throw signInError;
  }
  await updatePassword(newPassword);
}

/** Sets a new password for the session's user (also the recovery session of a reset link). */
export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/**
 * Where the reset email sends the person: the new password screen of this variant
 * of the app, since each one has its own scheme (gymbroapp, gymbroapp-preview,
 * gymbroapp-dev; see app.config.js). Supabase only redirects to URLs in its allow list.
 */
export const passwordResetLink = () => Linking.createURL("reset-password");

/** Emails a link to choose a new password. Supabase answers the same for an unknown email. */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: passwordResetLink(),
  });
  if (error) throw error;
}

/** A link of the reset email that can't sign in: expired, used, or not one at all. */
export class InvalidRecoveryLinkError extends Error {
  constructor(readonly code?: string) {
    super(`Invalid recovery link${code ? ` (${code})` : ""}`);
    this.name = "InvalidRecoveryLinkError";
  }
}

// The parameters of the query and of the fragment of a link, the fragment first.
function linkParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const [beforeHash, hash = ""] = url.split("#");
  const query = beforeHash.split("?")[1] ?? "";
  for (const part of [hash, query]) {
    for (const pair of part.split("&")) {
      const [key, value = ""] = pair.split("=");
      if (!key || key in params) continue;
      params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, " "));
    }
  }
  return params;
}

const errorCode = (error: unknown) => (error as { code?: string } | null)?.code;

/** The tokens of a valid reset link: kept in memory by the screen, never stored. */
export type RecoveryTokens = { access_token: string; refresh_token: string };

/**
 * What a valid reset link gives: whose account it is (to show it before choosing
 * the password) and the tokens that save the new one. `pkce` only comes with a
 * link of the PKCE flow, whose exchange already signed in on the app: it says who
 * was signed in before, so leaving without saving can undo it (`leaveRecovery`).
 */
export type RecoveryAccount = {
  email: string | null;
  userId: string;
  tokens: RecoveryTokens;
  pkce?: { previousUserId: string | null };
};

async function signedInUserId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/**
 * Checks the link of the reset email, without signing in with it: opening it,
 * leaving the screen or cancelling changes nothing about the session of the app.
 *
 * This client uses the implicit flow (supabase-js's default; see `lib/supabase`),
 * so the link carries the tokens in its fragment
 * (#access_token=...&refresh_token=...&type=recovery). A link of the PKCE flow
 * brings a `code` to exchange instead, and an expired or used one an `error`.
 *
 * Anyone can make a link that opens this screen, so it is only trusted once the
 * server accepts it: the tokens are checked with `getUser`. A link that is not
 * valid throws `InvalidRecoveryLinkError`.
 *
 * A `code` can only be checked by exchanging it, which signs in on the app (the
 * code verifier lives in its storage): see `leaveRecovery` for how that is undone.
 */
export async function startRecoverySession(url: string): Promise<RecoveryAccount> {
  const params = linkParams(url);
  if (params.error || params.error_code) throw new InvalidRecoveryLinkError(params.error_code);

  if (params.code) {
    const previousUserId = await signedInUserId();
    const { data, error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error || !data.user || !data.session) throw new InvalidRecoveryLinkError(errorCode(error));
    const { access_token, refresh_token } = data.session;
    return {
      email: data.user.email ?? null,
      userId: data.user.id,
      tokens: { access_token, refresh_token },
      pkce: { previousUserId },
    };
  }

  const { access_token, refresh_token } = params;
  if (!access_token || !refresh_token) throw new InvalidRecoveryLinkError();

  const { data: linked, error: linkError } = await supabase.auth.getUser(access_token);
  if (linkError || !linked.user) throw new InvalidRecoveryLinkError(errorCode(linkError));

  return {
    email: linked.user.email ?? null,
    userId: linked.user.id,
    tokens: { access_token, refresh_token },
  };
}

/**
 * The person leaves the reset screen without saving. Nothing to undo for a link
 * of the implicit flow. The exchange of a PKCE code signed in on the app with the
 * link's account (replacing on the phone whoever was signed in): unless that was
 * already the account signed in, it is signed out again, only on this phone and
 * keeping the workout changes not yet sent (see `AuthProvider`).
 */
export async function leaveRecovery(account: RecoveryAccount) {
  if (!account.pkce || account.pkce.previousUserId === account.userId) return;
  if ((await signedInUserId()) !== account.userId) return;
  await supabase.auth.signOut({ scope: "local" });
}

/**
 * Saves the new password with the link's tokens, and only then enters the app
 * with them.
 *
 * The password is set from a detached client (`createDetachedClient`), so a
 * failure (a weak password, a link that expired) leaves the session of the app as
 * it was and the person can try again. Once saved, a different account signed in
 * on the phone is signed out, only here (`scope: "local"`) and as a session that
 * ends by itself: `AuthProvider` forgets its data but keeps its workout changes
 * not yet sent. Then the link's session is set on the app. `signedIn` is false
 * when that last step failed: the password is saved anyway.
 */
export async function resetPasswordWithLink(
  tokens: RecoveryTokens,
  password: string
): Promise<{ signedIn: boolean }> {
  const detached = createDetachedClient();
  const { data, error: sessionError } = await detached.auth.setSession(tokens);
  if (sessionError || !data.session) throw sessionError ?? new InvalidRecoveryLinkError();
  const { error } = await detached.auth.updateUser({ password });
  if (error) throw error;

  // The tokens the detached client ended with: it may have refreshed the link's.
  const { access_token, refresh_token, user } = data.session;
  try {
    const current = await signedInUserId();
    if (current && current !== user.id) {
      // Not `signOutByChoice`: that would also drop the changes not yet sent.
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) return { signedIn: false };
    }
    const { error: enterError } = await supabase.auth.setSession({ access_token, refresh_token });
    return { signedIn: !enterError };
  } catch {
    return { signedIn: false };
  }
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}
