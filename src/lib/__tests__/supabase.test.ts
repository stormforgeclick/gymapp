import { createClient } from "@supabase/supabase-js";

import { createDetachedClient, supabase } from "../supabase";

jest.mock("@supabase/supabase-js", () => ({ createClient: jest.fn(() => ({})) }));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const create = createClient as jest.Mock;
// The app's client, made when the module loaded.
const [appUrl, appKey] = create.mock.calls[0];

describe("createDetachedClient", () => {
  it("uses the app's project but keeps its session only in memory, without refreshing it", () => {
    const calls = create.mock.calls.length;

    createDetachedClient();

    expect(create).toHaveBeenCalledTimes(calls + 1);
    expect(create.mock.calls[calls]).toEqual([
      appUrl,
      appKey,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
    ]);
  });

  it("gives a new client each time, apart from the app's", () => {
    const one = createDetachedClient();

    expect(one).not.toBe(supabase);
    expect(createDetachedClient()).not.toBe(one);
  });
});
