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
   * Called once when the toast goes away without its action having run: its own time
   * is over, or its close button was pressed. Not called when the action runs. It may
   * run after the screen that showed the toast is gone.
   *
   * A toast with both an action and `onDismiss` is an undo window (e.g. a delete that
   * commits in `onDismiss`): another toast never shortens it. It is hidden while a
   * newer toast shows, keeps its own timer, and comes back with its action if the
   * newer one goes away first. Without an action, `onDismiss` is called when another
   * toast replaces it.
   */
  onDismiss?: () => void;
};

type ToastContextValue = {
  /**
   * Only one toast is shown at a time: a new one replaces the previous one, and its
   * action, except an undo window (see `onDismiss`), which waits underneath it.
   */
  show: (message: string, options?: ToastOptions) => void;
};

type ToastEntry = {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
  onDismiss?: () => void;
  timer: ReturnType<typeof setTimeout> | null;
};

// An undo window: its delete waits for its own time, whatever other toasts do.
const keepsItsWindow = (entry: ToastEntry) => !!entry.action && !!entry.onDismiss;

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

  // Every toast still alive, newest last. Only the newest is on screen; the ones under
  // it are undo windows waiting for their own time (see `keepsItsWindow`).
  const entries = useRef<ToastEntry[]>([]);
  const nextId = useRef(0);
  const [toast, setToast] = useState<ToastEntry | null>(null);

  const showNewest = useCallback(
    () => setToast(entries.current[entries.current.length - 1] ?? null),
    []
  );

  // Taken out with its timer stopped before its callbacks run, so each runs once even
  // if it shows a toast of its own.
  const take = useCallback((id: number) => {
    const entry = entries.current.find((e) => e.id === id);
    if (!entry) return null;
    if (entry.timer) clearTimeout(entry.timer);
    entries.current = entries.current.filter((e) => e.id !== id);
    return entry;
  }, []);

  // Its own time is over, on screen or not; an undo window under it comes back.
  const expire = useCallback(
    (id: number) => {
      const entry = take(id);
      showNewest();
      entry?.onDismiss?.();
    },
    [take, showNewest]
  );

  const show = useCallback<ToastContextValue["show"]>((text, options) => {
    const top = entries.current[entries.current.length - 1];
    const replaced = top && !keepsItsWindow(top) ? take(top.id) : null;
    const entry: ToastEntry = {
      id: ++nextId.current,
      text,
      tone: options?.tone ?? "success",
      action: options?.action,
      onDismiss: options?.onDismiss,
      timer: null,
    };
    entry.timer = setTimeout(
      () => expire(entry.id),
      options?.action ? ACTION_TOAST_DURATION_MS : TOAST_DURATION_MS
    );
    entries.current = [...entries.current, entry];
    showNewest();
    // iOS ignores live regions; announce so screen readers hear it without moving focus.
    AccessibilityInfo.announceForAccessibility(text);
    // After the new toast is in place, so a toast shown from here replaces it as usual.
    replaced?.onDismiss?.();
  }, [take, showNewest, expire]);

  const runAction = (entry: ToastEntry) => {
    // Close first: the action may show a toast of its own, which must not be closed with this one.
    if (!take(entry.id)) return;
    showNewest();
    entry.action?.onPress();
  };

  const close = (entry: ToastEntry) => {
    if (!take(entry.id)) return;
    showNewest();
    entry.onDismiss?.();
  };

  useEffect(
    () => () => {
      entries.current.forEach((e) => e.timer && clearTimeout(e.timer));
    },
    []
  );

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
              onPress={() => runAction(toast)}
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
            onPress={() => close(toast)}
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
