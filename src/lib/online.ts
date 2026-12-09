import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

/**
 * Whether the phone can reach the internet. Connected to a network that leads
 * nowhere (a gym Wi-Fi behind a captive portal) counts as offline. NetInfo answers
 * null while it does not know yet; that counts as online, so the app does not hold
 * everything at startup.
 */
export const isOnline = (state: Pick<NetInfoState, "isConnected" | "isInternetReachable">) =>
  state.isConnected !== false && state.isInternetReachable !== false;

/**
 * Tells React Query when the phone has a connection (see `isOnline`). Offline,
 * queries and mutations wait (paused) instead of failing, and continue once it
 * returns. The screens read the same state (`useIsOnline`).
 */
export function setupOnlineManager() {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(isOnline(state)))
  );
}
