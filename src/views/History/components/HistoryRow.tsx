import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import {
  IconSize,
  Opacity,
  Radius,
  RoutineColors,
  Spacing,
  type ThemeColors,
} from "@/constants/theme";
import { useRoutineColor, useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { formatVolume } from "@/lib/numbers";
import type { WorkoutTotals } from "@/lib/workoutHistory";

const makeStyles = (c: ThemeColors) => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  bar: {
    width: 4,
    alignSelf: "stretch" as const,
    borderRadius: Radius.pill,
  },
  texts: {
    flex: 1,
    gap: Spacing.one,
  },
});

interface HistoryRowProps {
  /** Already formatted: "Viernes, 20 nov". */
  date: string;
  /**
   * Null when the workout has no routine any more. Every workout starts from a routine and
   * deleting it empties the link, so that is a deleted routine, not a free workout.
   */
  routine: { name: string; color: string } | null;
  durationMinutes: number;
  totals: WorkoutTotals;
  onPress: () => void;
}

/** One finished workout of the history: when, which routine, and what it amounted to. */
const HistoryRow = ({ date, routine, durationMinutes, totals, onPress }: HistoryRowProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  const name = routine?.name ?? t("history.deletedRoutine");
  // Painted in the tone of the current theme, so the bright colors show on a light page.
  const routineColor = useRoutineColor(routine?.color ?? RoutineColors.routineOne);
  const parts = {
    duration: t("summary.minutes", { minutes: durationMinutes }),
    sets: t("history.sets", { count: totals.sets }),
    volume: formatVolume(totals.volume, dateLocale),
  };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("history.rowA11y", { date, routine: name, ...parts })}
      style={({ pressed }) => [styles.row, pressed && { opacity: Opacity.pressed }]}
    >
      <View
        testID="history-row-bar"
        style={[styles.bar, { backgroundColor: routine ? routineColor : theme.border }]}
      />
      <View style={styles.texts}>
        <ThemedText type="bodyStrong" numberOfLines={1}>
          {date}
        </ThemedText>
        <ThemedText type="label" tone="secondary" numberOfLines={1}>
          {name}
        </ThemedText>
        <ThemedText type="caption" tone="secondary" tabular>
          {t("history.rowStats", parts)}
        </ThemedText>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={IconSize.md} color={theme.textTertiary} />
    </Pressable>
  );
};

export default HistoryRow;
