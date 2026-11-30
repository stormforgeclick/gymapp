import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Sortable, { useItemContext } from "react-native-sortables";

import { IconSize, Opacity } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";

const DURATION = 200;

/**
 * Width of the handle, which is also its touch target: the 44 points platforms ask
 * for. `scripts/e2e.ts` mirrors this number to find the handle, so change both.
 */
export const DRAG_HANDLE_WIDTH = 44;

interface DragHandleProps {
  /** Whether the card can be dragged right now; the handle dims when it can't. */
  enabled: boolean;
  /** The routine color, shown on the handle while its card is being dragged. */
  color: string;
}

const makeStyles = () => ({
  // The strip down the card's left edge: as tall as the card, so it is easy to hit.
  handle: {
    width: DRAG_HANDLE_WIDTH,
    alignSelf: "stretch" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  icon: {
    width: IconSize.md,
    height: IconSize.md,
  },
  active: {
    position: "absolute" as const,
    top: 0,
    left: 0,
  },
});

/**
 * The grip that moves a card, and the only part of it that does: dragging starts
 * from here, so the rest of the card is free for scrolling the list and for being
 * tapped. The screen reader skips it (the card itself offers "move up" and "move
 * down").
 *
 * It reads the dragged state from the sortable item, so it only works inside
 * `Sortable.Grid`, which must be given `customHandle`.
 */
const DragHandle = ({ enabled, color }: DragHandleProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const { isActive } = useItemContext();

  const availability = useSharedValue(enabled ? 1 : 0);
  useEffect(() => {
    const next = enabled ? 1 : 0;
    availability.value = reduceMotion ? next : withTiming(next, { duration: DURATION });
  }, [enabled, reduceMotion, availability]);

  const idleStyle = useAnimatedStyle(() => ({
    opacity: Opacity.disabled + (1 - Opacity.disabled) * availability.value,
  }));

  const activeStyle = useAnimatedStyle(() => {
    const target = isActive.value ? 1 : 0;
    return { opacity: reduceMotion ? target : withTiming(target, { duration: DURATION }) };
  });

  return (
    <Sortable.Handle mode={enabled ? "draggable" : "non-draggable"} style={styles.handle}>
      <View
        testID="routine-exercise-handle"
        style={styles.icon}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Animated.View style={idleStyle}>
          <MaterialCommunityIcons
            name="drag-vertical"
            size={IconSize.md}
            color={theme.textSecondary}
          />
        </Animated.View>
        <Animated.View style={[styles.active, activeStyle]}>
          <MaterialCommunityIcons
            name="drag-vertical"
            size={IconSize.md}
            color={color}
          />
        </Animated.View>
      </View>
    </Sortable.Handle>
  );
};

export default DragHandle;
