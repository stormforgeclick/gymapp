import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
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
// An undo window's time only runs while it is on screen, so newer toasts can hold its
// commit back; never longer than this after it was shown, however many keep coming.
const MAX_UNDO_PENDING_MS = 30000;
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
   * commits in `onDismiss`): another toast never shortens it. While a newer toast
   * covers it, it waits underneath with its time paused, and comes back with its
   * action and the time it had left once the newer one goes. So its action is on
   * screen for its whole time. Covering can hold it back at most
   * `MAX_UNDO_PENDING_MS` after it was shown; then `onDismiss` is called anyway.
   * Without an action, `onDismiss` is called when another toast replaces it.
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
  /** Time it still has on screen. */
  remaining: number;
  /** When its time last started running; only meaningful while `timer` is set. */
  startedAt: number;
  /** Runs only while it is on screen. */
  timer: ReturnType<typeof setTimeout> | null;
  /** The upper bound for an undo window, from when it was shown. */
  deadline: ReturnType<typeof setTimeout> | null;
};

// An undo window: its delete waits for its own time, whatever other toasts do.
const keepsItsWindow = (entry: ToastEntry) => !!entry.action && !!entry.onDismiss;

/**
 * Every toast still alive, newest last. Only the newest is on screen, with its time
 * running; the ones under it are undo windows waiting, their time paused.
 */
function createToastStack(render: (toast: ToastEntry | null) => void) {
  let entries: ToastEntry[] = [];
  let nextId = 0;

  const run = (entry: ToastEntry) => {
    entry.startedAt = Date.now();
    entry.timer = setTimeout(() => expire(entry.id), entry.remaining);
  };

  const pause = (entry: ToastEntry) => {
    if (!entry.timer) return;
    clearTimeout(entry.timer);
    entry.timer = null;
    entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
  };

  // The newest goes on screen; one coming back resumes with the time it had left.
  const showNewest = () => {
    const top = entries[entries.length - 1] ?? null;
    if (top && !top.timer) run(top);
    render(top);
  };

  // Taken out with its timers stopped before its callbacks run, so each runs once even
  // if it shows a toast of its own.
  const take = (id: number) => {
    const entry = entries.find((e) => e.id === id);
    if (!entry) return null;
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.deadline) clearTimeout(entry.deadline);
    entries = entries.filter((e) => e.id !== id);
    return entry;
  };

  // Its time is over (or its upper bound); an undo window under it comes back.
  const expire = (id: number) => {
    const entry = take(id);
    showNewest();
    entry?.onDismiss?.();
  };

  const show = (text: string, options?: ToastOptions) => {
    const top = entries[entries.length - 1];
    let replaced: ToastEntry | null = null;
    if (top) {
      if (keepsItsWindow(top)) pause(top);
      else replaced = take(top.id);
    }
    const entry: ToastEntry = {
      id: ++nextId,
      text,
      tone: options?.tone ?? "success",
      action: options?.action,
      onDismiss: options?.onDismiss,
      remaining: options?.action ? ACTION_TOAST_DURATION_MS : TOAST_DURATION_MS,
      startedAt: 0,
      timer: null,
      deadline: null,
    };
    if (keepsItsWindow(entry)) {
      entry.deadline = setTimeout(() => expire(entry.id), MAX_UNDO_PENDING_MS);
    }
    entries = [...entries, entry];
    showNewest();
    // iOS ignores live regions; announce so screen readers hear it without moving focus.
    AccessibilityInfo.announceForAccessibility(text);
    // After the new toast is in place, so a toast shown from here replaces it as usual.
    replaced?.onDismiss?.();
  };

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

  // Unmounting drops the toasts without calling anything.
  const dispose = () => {
    entries.forEach((e) => {
      if (e.timer) clearTimeout(e.timer);
      if (e.deadline) clearTimeout(e.deadline);
    });
    entries = [];
  };

  return { show, runAction, close, dispose };
}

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

  const [toast, setToast] = useState<ToastEntry | null>(null);
  const [stack] = useState(() => createToastStack(setToast));
  const { show, runAction, close } = stack;

  useEffect(() => stack.dispose, [stack]);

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
