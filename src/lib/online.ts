import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

/** How long the app's server has to answer before the phone counts as offline. */
export const SERVER_CHECK_TIMEOUT_MS = 4000;
/** How often the server is asked again while NetInfo keeps saying the internet is unreachable. */
export const SERVER_RECHECK_MS = 30_000;

type Connection = Pick<NetInfoState, "isConnected" | "isInternetReachable">;

/**
 * What NetInfo's state says. Without a network the phone is offline. Connected
 * but with the internet unreachable is unsure: NetInfo's own check can be wrong,
 * so the app's server decides (see `reachesServer`). NetInfo answers null while
 * it does not know yet; that counts as online, so the app does not hold
 * everything at startup.
 */
export const connectionOf = (state: Connection): "online" | "offline" | "unsure" => {
  if (state.isConnected === false) return "offline";
  if (state.isInternetReachable === false) return "unsure";
  return "online";
};

/**
 * Whether the app's own server answers, within `SERVER_CHECK_TIMEOUT_MS`. It asks
 * Supabase's health endpoint with the anon key, as supabase-js does. Any answer
 * counts: it came over HTTPS from the server, so the internet is there. A network
 * that leads nowhere (a gym Wi-Fi behind a captive portal) fails or times out.
 */
export async function reachesServer(): Promise<boolean> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SERVER_CHECK_TIMEOUT_MS);
  try {
    await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tells React Query when the phone has a connection (see `connectionOf`). Offline,
 * queries and mutations wait (paused) instead of failing, and continue once it
 * returns. The screens read the same state (`useIsOnline`).
 *
 * When NetInfo says the internet is unreachable, the server is asked once per
 * change of NetInfo (not again while it is still being asked), and the state
 * stays as it was meanwhile. NetInfo may keep saying so without a new event, so
 * while it does the server is asked again every `SERVER_RECHECK_MS`; any new
 * state of NetInfo stops that. An answer that arrives after a newer state of
 * NetInfo is ignored.
 */
export function setupOnlineManager() {
  onlineManager.setEventListener((setOnline) => {
    /** Counts NetInfo's states, so a late answer of the server is left out. */
    let latest = 0;
    let checking = false;
    let recheck: ReturnType<typeof setTimeout> | undefined;

    const stopRechecking = () => {
      clearTimeout(recheck);
      recheck = undefined;
    };

    const ask = () => {
      checking = true;
      const asked = ++latest;
      void reachesServer().then((reached) => {
        if (asked !== latest) return;
        checking = false;
        setOnline(reached);
        recheck = setTimeout(ask, SERVER_RECHECK_MS);
      });
    };

    const unsubscribe = NetInfo.addEventListener((state) => {
      const connection = connectionOf(state);
      if (connection !== "unsure") {
        latest += 1;
        checking = false;
        stopRechecking();
        setOnline(connection === "online");
        return;
      }
      if (checking) return;
      stopRechecking();
      ask();
    });

    return () => {
      stopRechecking();
      latest += 1;
      unsubscribe();
    };
  });
}
