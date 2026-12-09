import AsyncStorage from "@react-native-async-storage/async-storage";
import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { logout } from "@/hooks/api/auth/queries";
import { PERSIST_KEY } from "@/lib/persist";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";
import { AuthProvider } from "../AuthProvider";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(() => Promise.resolve({ data: { session: null } })),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
    },
  },
}));

const onAuthStateChange = supabase.auth.onAuthStateChange as jest.Mock;
const signOut = supabase.auth.signOut as jest.Mock;

type AuthListener = (event: string, session: null) => void;

describe("AuthProvider", () => {
  let emit: AuthListener;

  const setup = async () => {
    onAuthStateChange.mockImplementation((listener: AuthListener) => {
      emit = listener;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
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
    await render(
      <AuthProvider>
        <Text>app</Text>
      </AuthProvider>
    );
  };
  const pendingChanges = () =>
    queryClient.getMutationCache().findAll({ status: "pending" }).length;

  afterEach(() => {
    queryClient.clear();
    onlineManager.setOnline(true);
  });

  // The next account must not see the previous one's workout, nor send its changes.
  it("forgets the cache saved on the phone when the person signs out", async () => {
    await setup();
    signOut.mockImplementation(async () => {
      emit("SIGNED_OUT", null);
      return { error: null };
    });

    await act(() => logout());

    await waitFor(async () => expect(await AsyncStorage.getItem(PERSIST_KEY)).toBeNull());
    expect(queryClient.getQueryData(["activeWorkout"])).toBeUndefined();
    expect(pendingChanges()).toBe(0);
  });

  // The session ran out (its refresh failed): what was logged must survive until signing in.
  it("keeps the changes waiting when the session ends by itself", async () => {
    await setup();

    await act(async () => emit("SIGNED_OUT", null));

    expect(queryClient.getQueryData(["activeWorkout"])).toBeUndefined();
    expect(pendingChanges()).toBe(1);
    expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
  });

  it("keeps the saved cache when signing out fails", async () => {
    await setup();
    signOut.mockResolvedValue({ error: new Error("offline") });

    await act(() => expect(logout()).rejects.toThrow("offline"));
    // A later end of the session is not taken for the person's choice.
    await act(async () => emit("SIGNED_OUT", null));

    expect(pendingChanges()).toBe(1);
    expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
  });

  it("keeps the saved cache while the session goes on", async () => {
    await setup();

    await act(async () => emit("TOKEN_REFRESHED", null));

    expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
    expect(queryClient.getQueryData(["activeWorkout"])).toEqual({ id: "w1" });
    expect(pendingChanges()).toBe(1);
  });
});
