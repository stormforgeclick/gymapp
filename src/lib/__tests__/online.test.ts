import NetInfo from "@react-native-community/netinfo";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";

import { useIsOnline } from "@/hooks/useIsOnline";

import { setupOnlineManager } from "../online";

// The network state is native; the test hands the listener its answers.
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { addEventListener: jest.fn() },
}));

const addEventListener = NetInfo.addEventListener as jest.Mock;

// The app's own server: asked only when NetInfo says the internet is unreachable.
const SERVER = "https://project.supabase.co";
const ANON_KEY = "anon-key";
const fetchMock = jest.fn();
const serverAnswers = () => fetchMock.mockResolvedValue({ ok: true, status: 200 });
const noRoute = () => fetchMock.mockRejectedValue(new TypeError("Network request failed"));
/** Lets the check of the server finish. */
const settle = () => act(async () => {});

type Listener = (state: {
  isConnected: boolean | null;
  isInternetReachable?: boolean | null;
}) => void;

describe("setupOnlineManager", () => {
  let listener: Listener;
  const unsubscribe = jest.fn();
  const originalFetch = global.fetch;
  const originalUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = SERVER;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = ANON_KEY;
    fetchMock.mockReset();
    noRoute();
    global.fetch = fetchMock as unknown as typeof fetch;
    addEventListener.mockReset();
    addEventListener.mockImplementation((next: Listener) => {
      listener = next;
      return unsubscribe;
    });
    setupOnlineManager();
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    process.env.EXPO_PUBLIC_SUPABASE_URL = originalUrl;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = originalKey;
    onlineManager.setOnline(true);
  });

  it("listens to the network state of the phone", () => {
    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it("goes offline when the phone loses its connection, without asking the server", () => {
    listener({ isConnected: false });

    expect(onlineManager.isOnline()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("goes back online when the connection returns", () => {
    listener({ isConnected: false });
    listener({ isConnected: true });

    expect(onlineManager.isOnline()).toBe(true);
  });

  // NetInfo answers null before it knows; pausing everything at startup would be worse.
  it("stays online while the state is still unknown", () => {
    listener({ isConnected: null });

    expect(onlineManager.isOnline()).toBe(true);
  });

  // A gym Wi-Fi behind a captive portal: connected, but nothing reaches the server.
  describe("connected without internet", () => {
    it("counts as offline once the app's server does not answer either", async () => {
      listener({ isConnected: true, isInternetReachable: false });
      await settle();

      expect(onlineManager.isOnline()).toBe(false);
    });

    it("asks the app's server once, as supabase-js does", async () => {
      listener({ isConnected: true, isInternetReachable: false });
      await settle();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`${SERVER}/auth/v1/health`);
      expect(init.headers).toEqual({ apikey: ANON_KEY });
      expect(init.signal).toBeDefined();
    });

    // NetInfo's own check can be wrong; the app's server is what matters.
    it("stays online when the app's server answers", async () => {
      serverAnswers();

      listener({ isConnected: true, isInternetReachable: false });
      await settle();

      expect(onlineManager.isOnline()).toBe(true);
    });

    it("tells the screens it is online when the app's server answers", async () => {
      serverAnswers();
      const { result } = await renderHook(() => useIsOnline());

      await act(async () => listener({ isConnected: true, isInternetReachable: false }));
      await settle();

      expect(result.current).toBe(true);
    });

    it("counts as offline when the app's server takes too long", async () => {
      jest.useFakeTimers();
      fetchMock.mockImplementation(
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) =>
            signal.addEventListener("abort", () => reject(new Error("Aborted")))
          )
      );

      listener({ isConnected: true, isInternetReachable: false });
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      expect(onlineManager.isOnline()).toBe(false);
    });

    it("asks the server again only when NetInfo changes, not while it is still asking", async () => {
      let answer!: (value: { ok: boolean; status: number }) => void;
      fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

      listener({ isConnected: true, isInternetReachable: false });
      listener({ isConnected: true, isInternetReachable: false });
      await act(async () => answer({ ok: true, status: 200 }));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onlineManager.isOnline()).toBe(true);
    });

    // NetInfo may keep saying "unreachable" without a new event: the server is asked again now and then.
    describe("while NetInfo keeps saying unreachable", () => {
      const later = (ms: number) =>
        act(async () => {
          jest.advanceTimersByTime(ms);
        });

      beforeEach(() => jest.useFakeTimers());

      it("asks the server again every 30 s, and goes online once it answers", async () => {
        listener({ isConnected: true, isInternetReachable: false });
        await settle();
        expect(onlineManager.isOnline()).toBe(false);

        await later(29_999);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        serverAnswers();
        await later(1);

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(onlineManager.isOnline()).toBe(true);
      });

      it("stops asking once the internet is reachable again", async () => {
        listener({ isConnected: true, isInternetReachable: false });
        await settle();

        listener({ isConnected: true, isInternetReachable: true });
        await later(90_000);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(onlineManager.isOnline()).toBe(true);
      });

      it("stops asking once the phone loses its connection", async () => {
        listener({ isConnected: true, isInternetReachable: false });
        await settle();

        listener({ isConnected: false });
        serverAnswers();
        await later(90_000);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(onlineManager.isOnline()).toBe(false);
      });
    });

    it("ignores a late answer of the server once the phone lost its connection", async () => {
      let answer!: (value: { ok: boolean; status: number }) => void;
      fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

      listener({ isConnected: true, isInternetReachable: false });
      listener({ isConnected: false });
      await act(async () => answer({ ok: true, status: 200 }));

      expect(onlineManager.isOnline()).toBe(false);
    });

    // NetInfo answers null before it checked; holding everything meanwhile would be worse.
    it("stays online while it is not known yet whether the internet is reachable", () => {
      listener({ isConnected: true, isInternetReachable: null });

      expect(onlineManager.isOnline()).toBe(true);
    });

    it("tells the screens it is offline", async () => {
      const { result } = await renderHook(() => useIsOnline());

      await act(async () => listener({ isConnected: true, isInternetReachable: false }));
      await settle();

      expect(result.current).toBe(false);
    });

    it("goes back online once the internet is reachable, and the waiting changes are sent", async () => {
      const client = new QueryClient();
      client.mount();
      const send = jest.fn(() => Promise.resolve());
      listener({ isConnected: true, isInternetReachable: false });
      await settle();
      const observer = new MutationObserver(client, { mutationFn: send });
      void observer.mutate().catch(() => undefined);
      await Promise.resolve();
      expect(send).not.toHaveBeenCalled();

      listener({ isConnected: true, isInternetReachable: true });

      expect(onlineManager.isOnline()).toBe(true);
      // Reachable again: no need to ask the server.
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {});
      expect(send).toHaveBeenCalledTimes(1);
      client.unmount();
      client.clear();
    });
  });
});
