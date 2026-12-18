import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import Pill from "@/components/ui/Pill";
import { Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useRoutineColor } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { capitalize } from "@/lib/text";
import type { IRoutineResponse } from "@/types/routine";
import type { ReactNode } from "react";
import {
  Pressable,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from "react-native";

interface IProps extends IRoutineResponse {
  /** Tapping the card. Without it (the split edit mode) the card can't be tapped. */
  action?: () => void;
  /** Shown before the texts, inside the card (the drag handle). */
  leading?: ReactNode;
  /** Shown after the texts, inside the card (the ⋯ menu). */
  trailing?: ReactNode;
  /** Without `action`: what a screen reader says for the texts, and what it can do. */
  accessibilityLabel?: string;
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

const makeStyles = (c: ThemeColors) => ({
  wrapper: {
    paddingLeft: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  container: {
    padding: Spacing.tight,
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingVertical: Spacing.tight,
  },
  body: {
    flex: 1,
    gap: Spacing.two,
  },
  textContainer: {
    gap: Spacing.half,
  },
  tagsSection: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: Spacing.two,
    marginTop: Spacing.tight,
  },
});

const RoutineComponent = ({
  name,
  quantity,
  color: storedColor,
  tags,
  action,
  leading,
  trailing,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction,
}: IProps) => {
  const styles = useThemedStyles(makeStyles);
  const color = useRoutineColor(storedColor);
  const { t } = useT();
  const exerciseCount = t("routines.exercises", { count: quantity });

  const texts = (
    <>
      <View style={styles.textContainer}>
        <ThemedText type="title">{name}</ThemedText>

        <ThemedText type="label" tone="secondary">
          {exerciseCount}
        </ThemedText>
      </View>

      <View style={styles.tagsSection}>
        {tags.map((tag) => (
          <Pill label={capitalize(tag)} key={tag} backgroundColor={color} />
        ))}
      </View>
    </>
  );

  if (!action) {
    // The split edit mode: not a button; the handle and the menu are their own controls.
    return (
      <View style={[styles.wrapper, { backgroundColor: color }]}>
        <ThemedView type="surface" style={styles.row}>
          {leading}
          <View
            style={styles.body}
            accessible
            accessibilityLabel={accessibilityLabel ?? `${name}, ${exerciseCount}`}
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
          >
            {texts}
          </View>
          {trailing}
        </ThemedView>
      </View>
    );
  }

  return (
    <Pressable
      onPress={action}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${exerciseCount}`}
      style={({ pressed }) => [
        styles.wrapper,
        { backgroundColor: color },
        pressed && { opacity: Opacity.pressed },
      ]}
    >
      <ThemedView type="surface" style={styles.container}>
        {texts}
      </ThemedView>
    </Pressable>
  );
};

export default RoutineComponent;
