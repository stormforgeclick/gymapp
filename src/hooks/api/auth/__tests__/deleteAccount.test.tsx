import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { PERSIST_KEY } from "@/lib/persist";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";
import { AuthProvider } from "@/providers/AuthProvider";
import { deleteAccount } from "../queries";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: jest.fn(),
    auth: {
      getSession: jest.fn(() => Promise.resolve({ data: { session: null } })),
      onAuthStateChange: jest.fn(),
      signOut: jest.fn(),
    },
    storage: { from: () => ({ remove: jest.fn(() => Promise.resolve({ data: [], error: null })) }) },
  },
}));

const rpc = supabase.rpc as jest.Mock;
const signOut = supabase.auth.signOut as jest.Mock;
const onAuthStateChange = supabase.auth.onAuthStateChange as jest.Mock;

describe("deleteAccount", () => {
  let emit: (event: string, session: null) => void;

  beforeEach(async () => {
    jest.clearAllMocks();
    onAuthStateChange.mockImplementation((listener: typeof emit) => {
      emit = listener;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    });
    signOut.mockImplementation(async () => {
      emit("SIGNED_OUT", null);
      return { error: null };
    });
    await AsyncStorage.setItem(PERSIST_KEY, JSON.stringify({ clientState: { queries: [] } }));
    queryClient.setQueryData(["activeWorkout"], { id: "w1" });
    await render(
      <AuthProvider>
        <Text>app</Text>
      </AuthProvider>
    );
  });
  afterEach(() => queryClient.clear());

  // Like choosing to log out: nothing of the deleted account stays on the phone.
  it("forgets what the phone keeps of the account, as logging out does", async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    await act(() => deleteAccount("u1"));

    await waitFor(async () => expect(await AsyncStorage.getItem(PERSIST_KEY)).toBeNull());
    expect(queryClient.getQueryData(["activeWorkout"])).toBeUndefined();
  });

  it("keeps everything when the server refuses to delete it", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("boom") });

    await act(() => expect(deleteAccount("u1")).rejects.toThrow("boom"));

    expect(signOut).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(PERSIST_KEY)).not.toBeNull();
    expect(queryClient.getQueryData(["activeWorkout"])).toEqual({ id: "w1" });
  });
});
