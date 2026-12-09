import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

// Haptics are best effort: a phone in low power mode, or without a motor, just stays
// still, and no error from them should ever reach the screen.
function play(effect: () => Promise<void>): void {
  try {
    Promise.resolve(effect()).catch(() => {});
  } catch {
    // Nothing to do: the tap is a nicety.
  }
}

// On Android the native effects need no VIBRATE permission and feel better than the
// simulated impacts, as the Expo docs recommend.
const isAndroid = () => Platform.OS === "android";

/** A light tap, e.g. a set marked done or removed. */
export function tapLight(): void {
  play(() =>
    isAndroid()
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Virtual_Key)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  );
}

/** Something finished well, e.g. the workout is saved. */
export function success(): void {
  play(() =>
    isAndroid()
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
      : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  );
}
