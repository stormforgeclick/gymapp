import NetInfo from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

import { setupOnlineManager } from "../online";

// The network state is native; the test hands the listener its answers.
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { addEventListener: jest.fn() },
}));

const addEventListener = NetInfo.addEventListener as jest.Mock;

type Listener = (state: { isConnected: boolean | null }) => void;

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
});
