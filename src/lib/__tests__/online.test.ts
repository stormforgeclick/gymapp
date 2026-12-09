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

type Listener = (state: {
  isConnected: boolean | null;
  isInternetReachable?: boolean | null;
}) => void;

describe("setupOnlineManager", () => {
  let listener: Listener;
  const unsubscribe = jest.fn();

  beforeEach(() => {
    addEventListener.mockReset();
    addEventListener.mockImplementation((next: Listener) => {
      listener = next;
      return unsubscribe;
    });
    setupOnlineManager();
  });

  afterEach(() => onlineManager.setOnline(true));

  it("listens to the network state of the phone", () => {
    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it("goes offline when the phone loses its connection", () => {
    listener({ isConnected: false });

    expect(onlineManager.isOnline()).toBe(false);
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
    it("counts as offline", () => {
      listener({ isConnected: true, isInternetReachable: false });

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

      expect(result.current).toBe(false);
    });

    it("goes back online once the internet is reachable, and the waiting changes are sent", async () => {
      const client = new QueryClient();
      client.mount();
      const send = jest.fn(() => Promise.resolve());
      listener({ isConnected: true, isInternetReachable: false });
      const observer = new MutationObserver(client, { mutationFn: send });
      void observer.mutate().catch(() => undefined);
      await Promise.resolve();
      expect(send).not.toHaveBeenCalled();

      listener({ isConnected: true, isInternetReachable: true });

      expect(onlineManager.isOnline()).toBe(true);
      await act(async () => {});
      expect(send).toHaveBeenCalledTimes(1);
      client.unmount();
      client.clear();
    });
  });
});
