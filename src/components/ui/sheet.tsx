import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useEffect, useState } from "react";
import { Keyboard, type ScrollViewProps } from "react-native";

import type { ThemeColors } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";

/** Dimmed scrim behind a sheet; tapping it dismisses the sheet. */
export const renderSheetBackdrop = (props: BottomSheetBackdropProps) => (
  <BottomSheetBackdrop
    {...props}
    appearsOnIndex={0}
    disappearsOnIndex={-1}
    opacity={0.6}
    pressBehavior="close"
  />
);

/** Whether the software keyboard is up. */
function useKeyboardVisible() {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

const TypingSafeSheetBackdrop = (props: BottomSheetBackdropProps) => {
  const typing = useKeyboardVisible();
  return (
    <BottomSheetBackdrop
      {...props}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      opacity={0.6}
      pressBehavior={typing ? "none" : "close"}
    />
  );
};

/**
 * The same scrim, for a tall sheet with a search field: while the keyboard is up the sheet
 * rises and only a thin strip of scrim is left at the top, easy to touch by mistake, so a tap
 * there doesn't close the sheet (and throw away the search). With the keyboard down a tap
 * closes it as usual, and the handle can always drag it down.
 */
export const renderTypingSafeSheetBackdrop = (props: BottomSheetBackdropProps) => (
  <TypingSafeSheetBackdrop {...props} />
);

/** The scroll and touch events a list hands to `useScrollingTapGuard`. */
export type ScrollWatchHandlers = Required<
  Pick<
    ScrollViewProps,
    | "onScroll"
    | "onScrollBeginDrag"
    | "onScrollEndDrag"
    | "onMomentumScrollBegin"
    | "onMomentumScrollEnd"
    | "onTouchStart"
  >
>;

/** A list that moved this recently is still moving (it reports a scroll every frame). */
const SCROLL_SETTLE_MS = 100;

/**
 * Tells a real tap on a row from a touch on a moving list. On Android the finger that stops a
 * fling also presses the row under it, so a picker would choose (and close on) an exercise the
 * person never meant. Hand `scrollHandlers` to the list and skip a row's action while
 * `shouldIgnoreTap()` says so: while the list is dragged or still sliding, and for the whole
 * touch that stopped it. The next touch on the still list goes through as usual.
 * Both keep their identity, so memoized rows don't draw again.
 */
export function useScrollingTapGuard() {
  const [guard] = useState(createScrollingTapGuard);
  return guard;
}

function createScrollingTapGuard() {
  const s = { dragging: false, lastMovedAt: -Infinity, touchStoppedList: false };
  const moved = () => {
    s.lastMovedAt = Date.now();
  };
  const moving = () => s.dragging || Date.now() - s.lastMovedAt < SCROLL_SETTLE_MS;

  const scrollHandlers: ScrollWatchHandlers = {
    onTouchStart: () => {
      s.touchStoppedList = moving();
      // A new touch means any earlier drag is over, even if its end was never reported.
      s.dragging = false;
    },
    onScroll: moved,
    onScrollBeginDrag: () => {
      s.dragging = true;
      moved();
    },
    onScrollEndDrag: () => {
      s.dragging = false;
      moved();
    },
    onMomentumScrollBegin: moved,
    onMomentumScrollEnd: moved,
  };

  return { scrollHandlers, shouldIgnoreTap: () => s.touchStoppedList || moving() };
}

const makeStyles = (c: ThemeColors) => ({
  background: {
    backgroundColor: c.surfaceElevated,
  },
  handleIndicator: {
    backgroundColor: c.textTertiary,
  },
});

/** Background and handle styles shared by every bottom sheet. */
export function useSheetStyles() {
  return useThemedStyles(makeStyles);
}
