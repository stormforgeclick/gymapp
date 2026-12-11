import AsyncStorage from "@react-native-async-storage/async-storage";
import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { createElement } from "react";
import { Text } from "react-native";

import { PERSIST_KEY } from "@/lib/persist";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";
import { AuthProvider } from "@/providers/AuthProvider";
import { InvalidRecoveryLinkError, startRecoverySession } from "../queries";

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
    },
  },
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;

const signedInAs = (id: string) =>
  auth.getSession.mockResolvedValue({ data: { session: { user: { id } } }, error: null });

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

beforeEach(() => {
  jest.clearAllMocks();
  signedInAs("victim");
  auth.signOut.mockResolvedValue({ error: null });
  auth.setSession.mockResolvedValue({ data: { session: {} }, error: null });
});

describe("a link that does not sign in changes nothing", () => {
  it.each([
    ["a garbage token", "gymbroapp://reset-password#access_token=x&refresh_token=y"],
    ["another account's token with a bad signature", `gymbroapp://reset-password#access_token=${forged}&refresh_token=y&type=recovery`],
  ])("%s is refused before anything happens", async (_name, url) => {
    auth.getUser.mockResolvedValue(badJwt());

    await expect(startRecoverySession(url)).rejects.toBeInstanceOf(InvalidRecoveryLinkError);

    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it("an expired link neither signs out nor sets a session", async () => {
    await expect(
      startRecoverySession(
        "gymbroapp://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
      )
    ).rejects.toBeInstanceOf(InvalidRecoveryLinkError);

    expect(auth.getUser).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it("a link without tokens is refused", async () => {
    await expect(startRecoverySession("gymbroapp://reset-password")).rejects.toBeInstanceOf(
      InvalidRecoveryLinkError
    );

    expect(auth.signOut).not.toHaveBeenCalled();
  });
});

describe("a valid link", () => {
  const link = "gymbroapp://reset-password#access_token=AT&refresh_token=RT&type=recovery";

  it("of the account signed in keeps the session and tells which account it is", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "victim", email: "ana@example.com" } }, error: null });

    await expect(startRecoverySession(link)).resolves.toEqual({ email: "ana@example.com" });

    expect(auth.getUser).toHaveBeenCalledWith("AT");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: "AT", refresh_token: "RT" });
  });

  describe("of another account", () => {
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
      auth.getUser.mockResolvedValue({ data: { user: { id: "other", email: "otra@example.com" } }, error: null });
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

    it("signs out only on this phone, keeping the workout changes not yet sent", async () => {
      await act(() => expect(startRecoverySession(link)).resolves.toEqual({ email: "otra@example.com" }));

      expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(auth.signOut.mock.invocationCallOrder[0]).toBeLessThan(
        auth.setSession.mock.invocationCallOrder[0]
      );
      // The other account's data is not shown, but its changes and their copy stay.
      await waitFor(() => expect(queryClient.getQueryData(["activeWorkout"])).toBeUndefined());
      expect(queryClient.getMutationCache().findAll({ status: "pending" })).toHaveLength(1);
      expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
    });
  });
});
