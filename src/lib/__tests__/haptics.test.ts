import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import { success, tapLight } from "../haptics";

// The vibration motor is native; the test only checks which effect is asked for.
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm", Virtual_Key: "virtual-key" },
}));

const impact = Haptics.impactAsync as jest.Mock;
const notification = Haptics.notificationAsync as jest.Mock;
const android = Haptics.performAndroidHapticsAsync as jest.Mock;

const onPlatform = (os: "ios" | "android") => jest.replaceProperty(Platform, "OS", os);

describe("haptics", () => {
  beforeEach(() => {
    impact.mockClear();
    notification.mockClear();
    android.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  describe("on iOS", () => {
    beforeEach(() => onPlatform("ios"));

    it("plays a light impact for a tap", () => {
      tapLight();

      expect(impact).toHaveBeenCalledWith("light");
      expect(android).not.toHaveBeenCalled();
    });

    it("plays the success notification for a success", () => {
      success();

      expect(notification).toHaveBeenCalledWith("success");
      expect(android).not.toHaveBeenCalled();
    });
  });

  describe("on Android", () => {
    beforeEach(() => onPlatform("android"));

    it("plays the native key effect for a tap, which needs no permission", () => {
      tapLight();

      expect(android).toHaveBeenCalledWith("virtual-key");
      expect(impact).not.toHaveBeenCalled();
    });

    it("plays the native confirm effect for a success", () => {
      success();

      expect(android).toHaveBeenCalledWith("confirm");
      expect(notification).not.toHaveBeenCalled();
    });
  });

  // Haptics are best effort: a phone in low power mode or without a motor just stays still.
  describe("when the phone cannot vibrate", () => {
    beforeEach(() => onPlatform("ios"));

    it("ignores an effect that fails", async () => {
      impact.mockReturnValueOnce(Promise.reject(new Error("no motor")));
      notification.mockReturnValueOnce(Promise.reject(new Error("no motor")));

      expect(() => tapLight()).not.toThrow();
      expect(() => success()).not.toThrow();
      // Lets the rejections settle: an unhandled one would fail the test.
      await new Promise((resolve) => setImmediate(resolve));
    });

    it("ignores an effect that throws right away", () => {
      impact.mockImplementationOnce(() => {
        throw new Error("no native module");
      });

      expect(() => tapLight()).not.toThrow();
    });
  });
});
