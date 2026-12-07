import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { formatLoggedSet } from "@/views/History/utils/formatHistory";
import { setLabels } from "@/views/Workout/utils/workoutSets";

const makeStyles = (c: ThemeColors) => ({
  list: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    overflow: "hidden" as const,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.three,
    minHeight: 48,
    paddingHorizontal: Spacing.three,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  pending: {
    opacity: Opacity.disabled,
  },
  label: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.surfaceInput,
  },
  value: {
    flex: 1,
  },
  empty: {
    paddingVertical: Spacing.two,
  },
});

interface WorkoutSetListProps {
  sets: WorkoutSet[];
}

/**
 * Every set logged for one exercise, in order, the way it was saved: its label
 * (number, W, D or F), weight × reps, and whether it was done. A set that was
 * not done is shown muted. Read-only.
 */
const WorkoutSetList = ({ sets }: WorkoutSetListProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  if (sets.length === 0) {
    return (
      <ThemedText type="label" tone="secondary" style={styles.empty}>
        {t("history.detail.noSets")}
      </ThemedText>
    );
  }

  const labels = setLabels(sets);

  return (
    <View style={styles.list}>
      {sets.map((set, index) => {
        const label = labels[index];
        const value = formatLoggedSet(set, dateLocale);
        const a11y = t(set.completed ? "history.detail.setDoneA11y" : "history.detail.setPendingA11y", {
          label,
          type: t(`workout.setType.${set.set_type}`),
          value,
        });

        return (
          <View
            key={set.id}
            style={[styles.row, index > 0 && styles.divider]}
            accessible
            accessibilityLabel={a11y}
          >
            <View style={[styles.label, !set.completed && styles.pending]}>
              <ThemedText type="label" tone={set.set_type === "normal" ? "default" : "accent"} tabular>
                {label}
              </ThemedText>
            </View>
            <ThemedText
              type="bodyStrong"
              tabular
              style={[styles.value, !set.completed && styles.pending]}
            >
              {value}
            </ThemedText>
            {set.completed ? (
              <MaterialCommunityIcons name="check-circle" size={IconSize.md} color={theme.accentText} />
            ) : (
              <ThemedText type="caption" tone="tertiary">
                {t("history.detail.pending")}
              </ThemedText>
            )}
          </View>
        );
      })}
    </View>
  );
};

export default WorkoutSetList;
