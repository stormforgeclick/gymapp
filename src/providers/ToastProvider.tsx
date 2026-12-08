import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, Pressable } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";

const TOAST_DURATION_MS = 3000;
// Reading the message and reaching for its button takes longer than reading a notice.
const ACTION_TOAST_DURATION_MS = 5000;
// Clears the tab bar on the tab screens; elsewhere it just floats above the content.
const BOTTOM_OFFSET = Spacing.six + Spacing.four;
const MIN_TOUCH_TARGET = 44;

type ToastTone = "success" | "error";

/** A button on the toast, e.g. "Undo". Pressing it also closes the toast. */
type ToastAction = { label: string; onPress: () => void };

type ToastOptions = {
  tone?: ToastTone;
  action?: ToastAction;
  /**
   * Called once when the toast goes away without its action having run: it timed out,
   * its close button was pressed, or another toast replaced it. Not called when the
   * action runs. It may run after the screen that showed the toast is gone.
   */
  onDismiss?: () => void;
};

type ToastContextValue = {
  /** Only one toast is shown at a time: a new one replaces the previous one, and its action. */
  show: (message: string, options?: ToastOptions) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const makeStyles = (c: ThemeColors) => ({
  host: {
    position: "absolute" as const,
    left: Spacing.three,
    right: Spacing.three,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    paddingVertical: Spacing.tight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceElevated,
  },
  message: {
    flex: 1,
  },
  action: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: "center" as const,
    paddingHorizontal: Spacing.two,
  },
  close: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginRight: -Spacing.two,
  },
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { bottom } = useSafeAreaInsets();
  const { t } = useT();

  const [toast, setToast] = useState<{
    id: number;
    text: string;
    tone: ToastTone;
    action?: ToastAction;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The `onDismiss` of the toast on screen, until it goes away or its action runs.
  const pendingDismiss = useRef<(() => void) | null>(null);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
  };

  // Taken before it is called, so it runs once even if it shows a toast of its own.
  const takeDismiss = () => {
    const onDismiss = pendingDismiss.current;
    pendingDismiss.current = null;
    return onDismiss;
  };

  const show = useCallback<ToastContextValue["show"]>((text, options) => {
    clearTimer();
    const replaced = takeDismiss();
    pendingDismiss.current = options?.onDismiss ?? null;
    setToast({
      id: Date.now(),
      text,
      tone: options?.tone ?? "success",
      action: options?.action,
    });
    // iOS ignores live regions; announce so screen readers hear it without moving focus.
    AccessibilityInfo.announceForAccessibility(text);
    timer.current = setTimeout(
      () => {
        setToast(null);
        takeDismiss()?.();
      },
      options?.action ? ACTION_TOAST_DURATION_MS : TOAST_DURATION_MS
    );
    // After the new toast is in place, so a toast shown from here replaces it as usual.
    replaced?.();
  }, []);

  const runAction = (action: ToastAction) => {
    // Close first: the action may show a toast of its own, which must not be closed with this one.
    clearTimer();
    pendingDismiss.current = null;
    setToast(null);
    action.onPress();
  };

  const close = () => {
    clearTimer();
    setToast(null);
    takeDismiss()?.();
  };

  useEffect(() => clearTimer, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}

      {toast && (
        <Animated.View
          key={toast.id}
          entering={FadeInDown.duration(200)}
          exiting={FadeOutDown.duration(150)}
          // Only the buttons take touches; the rest lets them through to the screen.
          pointerEvents="box-none"
          accessibilityLiveRegion="polite"
          style={[styles.host, { bottom: bottom + BOTTOM_OFFSET }]}
        >
          <MaterialCommunityIcons
            name={toast.tone === "error" ? "alert-circle" : "check-circle"}
            size={IconSize.lg}
            color={toast.tone === "error" ? theme.danger : theme.accentText}
            importantForAccessibility="no"
          />
          <ThemedText type="label" style={styles.message}>
            {toast.text}
          </ThemedText>
          {toast.action && (
            <Pressable
              onPress={() => runAction(toast.action!)}
              accessibilityRole="button"
              accessibilityLabel={toast.action.label}
              style={styles.action}
            >
              <ThemedText type="label" tone="accent">
                {toast.action.label}
              </ThemedText>
            </Pressable>
          )}
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={t("common.closeToast")}
            hitSlop={Spacing.one}
            style={styles.close}
          >
            <MaterialCommunityIcons
              name="close"
              size={IconSize.md}
              color={theme.textSecondary}
            />
          </Pressable>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>");
  return context;
}
