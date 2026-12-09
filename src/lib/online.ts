import NetInfo from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

/**
 * Tells React Query when the phone has a connection. Offline, queries and
 * mutations wait (paused) instead of failing, and continue once it returns.
 * NetInfo answers null while it does not know yet; that counts as online, so the
 * app does not hold everything at startup.
 */
export function setupOnlineManager() {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(state.isConnected !== false))
  );
}
