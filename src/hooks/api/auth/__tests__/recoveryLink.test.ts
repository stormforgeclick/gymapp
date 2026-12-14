import AsyncStorage from "@react-native-async-storage/async-storage";
import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { createElement } from "react";
import { Text } from "react-native";

import { PERSIST_KEY } from "@/lib/persist";
import { queryClient } from "@/lib/queryClient";
import { createDetachedClient, supabase } from "@/lib/supabase";
import { AuthProvider } from "@/providers/AuthProvider";
import {
  InvalidRecoveryLinkError,
  leaveRecovery,
  resetPasswordWithLink,
  startRecoverySession,
} from "../queries";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      getUser: jest.fn(),
      setSession: jest.fn(),
      exchangeCodeForSession: jest.fn(),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
      updateUser: jest.fn(),
    },
  },
  // The client that only lives while the new password is saved.
  createDetachedClient: jest.fn(),
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const detached = { setSession: jest.fn(), updateUser: jest.fn() };

const signedInAs = (id: string | null) =>
  auth.getSession.mockResolvedValue({
    data: { session: id ? { user: { id } } : null },
    error: null,
  });

// What the server answers for a token it did not sign, or that is not one at all.
const badJwt = () => ({
  data: { user: null },
  error: Object.assign(new Error("invalid JWT: unable to parse or verify signature"), {
    code: "bad_jwt",
    status: 403,
  }),
});

// A token that says it belongs to another account, with a signature nobody made.
const forged = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: "attacker" })).toString(
  "base64url"
)}.forged`;

const tokens = { access_token: "AT", refresh_token: "RT" };
const link = "gymbroapp://reset-password#access_token=AT&refresh_token=RT&type=recovery";

// Nothing the main client keeps (the session of the app) changed.
const expectMainSessionUntouched = () => {
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(auth.setSession).not.toHaveBeenCalled();
  expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
};

beforeEach(() => {
  jest.clearAllMocks();
  signedInAs("victim");
  auth.signOut.mockResolvedValue({ error: null });
  auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });
  (createDetachedClient as jest.Mock).mockReturnValue({ auth: detached });
  detached.setSession.mockResolvedValue({
    data: { session: { ...tokens, user: { id: "other" } }, user: { id: "other" } },
    error: null,
  });
  detached.updateUser.mockResolvedValue({ data: { user: { id: "other" } }, error: null });
});

describe("a link that does not sign in changes nothing", () => {
  it.each([
    ["a garbage token", "gymbroapp://reset-password#access_token=x&refresh_token=y"],
    ["another account's token with a bad signature", `gymbroapp://reset-password#access_token=${forged}&refresh_token=y&type=recovery`],
  ])("%s is refused before anything happens", async (_name, url) => {
    auth.getUser.mockResolvedValue(badJwt());

    await expect(startRecoverySession(url)).rejects.toBeInstanceOf(InvalidRecoveryLinkError);

    expectMainSessionUntouched();
  });

  it("an expired link neither signs out nor sets a session", async () => {
    await expect(
      startRecoverySession(
        "gymbroapp://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
      )
    ).rejects.toBeInstanceOf(InvalidRecoveryLinkError);

    expect(auth.getUser).not.toHaveBeenCalled();
    expectMainSessionUntouched();
  });

  it("a link without tokens is refused", async () => {
    await expect(startRecoverySession("gymbroapp://reset-password")).rejects.toBeInstanceOf(
      InvalidRecoveryLinkError
    );

    expectMainSessionUntouched();
  });
});

describe("opening a valid link changes nothing about the session of the app", () => {
  it("of the account signed in: tells which account it is and keeps the tokens to use later", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "victim", email: "ana@example.com" } }, error: null });

    await expect(startRecoverySession(link)).resolves.toEqual({
      email: "ana@example.com",
      userId: "victim",
      tokens,
    });

    expect(auth.getUser).toHaveBeenCalledWith("AT");
    expectMainSessionUntouched();
  });

  it("of another account: the account signed in stays signed in", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "other", email: "otra@example.com" } }, error: null });

    await expect(startRecoverySession(link)).resolves.toEqual({
      email: "otra@example.com",
      userId: "other",
      tokens,
    });

    expectMainSessionUntouched();
  });

  it("with nobody signed in: nobody is signed in", async () => {
    signedInAs(null);
    auth.getUser.mockResolvedValue({ data: { user: { id: "other", email: "otra@example.com" } }, error: null });

    await startRecoverySession(link);

    expectMainSessionUntouched();
  });
});

describe("saving the new password", () => {
  it("that the server refuses changes nothing about the session of the app", async () => {
    const weak = Object.assign(new Error("Password is known to be weak"), { code: "weak_password" });
    detached.updateUser.mockResolvedValue({ data: { user: null }, error: weak });

    await expect(resetPasswordWithLink(tokens, "123456789")).rejects.toBe(weak);

    expect(detached.setSession).toHaveBeenCalledWith(tokens);
    expect(detached.updateUser).toHaveBeenCalledWith({ password: "123456789" });
    expectMainSessionUntouched();
  });

  it("with a link that expired meanwhile changes nothing", async () => {
    const expired = Object.assign(new Error("Invalid Refresh Token"), { code: "refresh_token_not_found" });
    detached.setSession.mockResolvedValue({ data: { session: null, user: null }, error: expired });

    await expect(resetPasswordWithLink(tokens, "nueva-clave-1")).rejects.toBe(expired);

    expect(detached.updateUser).not.toHaveBeenCalled();
    expectMainSessionUntouched();
  });

  it("of the account signed in sets the session on the app without signing out", async () => {
    signedInAs("other");

    await expect(resetPasswordWithLink(tokens, "nueva-clave-1")).resolves.toEqual({ signedIn: true });

    expect(detached.updateUser).toHaveBeenCalledWith({ password: "nueva-clave-1" });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).toHaveBeenCalledWith(tokens);
    expect(detached.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      auth.setSession.mock.invocationCallOrder[0]
    );
  });

  it("enters with the tokens the detached client ended with, if it had to refresh them", async () => {
    signedInAs(null);
    detached.setSession.mockResolvedValue({
      data: { session: { access_token: "AT2", refresh_token: "RT2", user: { id: "other" } } },
      error: null,
    });

    await resetPasswordWithLink(tokens, "nueva-clave-1");

    expect(auth.setSession).toHaveBeenCalledWith({ access_token: "AT2", refresh_token: "RT2" });
  });

  it("is saved even if entering the app fails afterwards", async () => {
    signedInAs(null);
    auth.setSession.mockResolvedValue({ data: { session: null }, error: new Error("offline") });

    await expect(resetPasswordWithLink(tokens, "nueva-clave-1")).resolves.toEqual({ signedIn: false });
  });

  describe("of another account than the one signed in", () => {
    let emit: (event: string, session: null) => void;

    beforeEach(async () => {
      auth.onAuthStateChange.mockImplementation((listener: typeof emit) => {
        emit = listener;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      });
      auth.signOut.mockImplementation(async () => {
        emit("SIGNED_OUT", null);
        return { error: null };
      });
      await AsyncStorage.setItem(PERSIST_KEY, JSON.stringify({ clientState: { queries: [] } }));
      queryClient.setQueryData(["activeWorkout"], { id: "w1" });
      // A workout change still waiting for the connection.
      onlineManager.setOnline(false);
      void new MutationObserver(queryClient, {
        mutationKey: ["workout", "updateSet"],
        mutationFn: () => Promise.resolve(),
      })
        .mutate()
        .catch(() => {});
      await render(createElement(AuthProvider, null, createElement(Text, null, "app")));
    });
    afterEach(() => {
      queryClient.clear();
      onlineManager.setOnline(true);
    });

    it("signs it out only on this phone after saving, keeping the workout changes not yet sent", async () => {
      await act(() =>
        expect(resetPasswordWithLink(tokens, "nueva-clave-1")).resolves.toEqual({ signedIn: true })
      );

      expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(detached.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
        auth.signOut.mock.invocationCallOrder[0]
      );
      expect(auth.signOut.mock.invocationCallOrder[0]).toBeLessThan(
        auth.setSession.mock.invocationCallOrder[0]
      );
      expect(auth.setSession).toHaveBeenCalledWith(tokens);
      // The other account's data is not shown, but its changes and their copy stay.
      await waitFor(() => expect(queryClient.getQueryData(["activeWorkout"])).toBeUndefined());
      expect(queryClient.getMutationCache().findAll({ status: "pending" })).toHaveLength(1);
      expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
    });
  });
});

// The client uses the implicit flow, so these links should not come; the exchange
// of their code can't help creating a session.
describe("a link of the PKCE flow", () => {
  const pkce = "gymbroapp://reset-password?code=abc123";
  const exchanged = (id: string) =>
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { access_token: "PA", refresh_token: "PR", user: { id } }, user: { id, email: "ana@example.com" } },
      error: null,
    });

  it("is exchanged, and leaving without saving signs out the session it created", async () => {
    signedInAs(null);
    exchanged("u1");

    const account = await startRecoverySession(pkce);
    expect(account).toEqual({
      email: "ana@example.com",
      userId: "u1",
      tokens: { access_token: "PA", refresh_token: "PR" },
      pkce: { previousUserId: null },
    });

    signedInAs("u1");
    await leaveRecovery(account);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("of the account already signed in leaves it signed in", async () => {
    signedInAs("u1");
    exchanged("u1");

    await leaveRecovery(await startRecoverySession(pkce));

    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("leaving after a link of the implicit flow changes nothing", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "other", email: "otra@example.com" } }, error: null });

    await leaveRecovery(await startRecoverySession(link));

    expectMainSessionUntouched();
  });
});
