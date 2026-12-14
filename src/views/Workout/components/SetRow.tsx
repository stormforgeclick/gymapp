import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import IconButton from "@/components/ui/IconButton";
import {
  IconSize,
  Opacity,
  Radius,
  Spacing,
  Typography,
  type ThemeColors,
} from "@/constants/theme";
import type { WorkoutSet, WorkoutSetPatch } from "@/hooks/api/workouts/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { tapLight } from "@/lib/haptics";
import { parseNumber } from "@/lib/numbers";
import { formatLastTime, type LastTimeSet } from "../utils/lastTime";
import type { SetDraft } from "../utils/workoutSets";

interface SetRowProps {
  set: WorkoutSet;
  /** Display number (1-based), independent of the stored position. */
  number: number;
  /** Planned reps: the hint while the field is empty, and what "done" saves when it is. */
  placeholderReps: number | null;
  /** Top of the planned range, shown with the minimum as "8–12" when it is higher. */
  placeholderMaxReps?: number | null;
  /** What this set did last time, or null when there is nothing to show. */
  previous: LastTimeSet | null;
  /** True when this is the next uncompleted set guided by the primary button. */
  isActive?: boolean;
  onChange: (patch: WorkoutSetPatch) => void;
  onDraftChange?: (draft: Required<SetDraft>) => void;
  /** When given, the row is in removing mode: a delete button takes the check's place. */
  onRemove?: () => void;
  /** Keeps the delete button off, e.g. for the only set of an exercise. */
  removeDisabled?: boolean;
}

const format = (value: number | null) => (value === null ? "" : String(value));

/** "8–12" for a range, "10" for a fixed count, "0" without a plan. */
const repsHint = (min: number | null, max: number | null | undefined) => {
  if (min === null) return "0";
  return max != null && max > min ? `${min}–${max}` : String(min);
};

export const COLUMN_NUMBER_WIDTH = 40;
export const COLUMN_CHECK_WIDTH = 44;
/** Fits "102,5×12" in the caption style. */
export const COLUMN_PREVIOUS_WIDTH = 64;

const makeStyles = (c: ThemeColors) => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.tight,
  },
  rowDone: {
    backgroundColor: c.surfaceElevated,
  },
  rowActive: {
    backgroundColor: c.surfaceElevated,
    borderLeftWidth: 3,
    borderLeftColor: c.primary,
  },
  number: {
    width: COLUMN_NUMBER_WIDTH,
  },
  previous: {
    width: COLUMN_PREVIOUS_WIDTH,
    minHeight: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    backgroundColor: c.surfaceInput,
    color: c.text,
    textAlign: "center" as const,
    paddingVertical: Spacing.one,
    fontFamily: Typography.bodyStrong.fontFamily,
    fontSize: Typography.bodyStrong.fontSize,
    fontVariant: ["tabular-nums" as const],
  },
  checkHitArea: {
    width: COLUMN_CHECK_WIDTH,
    height: COLUMN_CHECK_WIDTH,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  check: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceInput,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  checkDone: {
    backgroundColor: c.primary,
    borderColor: c.edge,
  },
});

const SetRow = ({
  set,
  number,
  placeholderReps,
  placeholderMaxReps = null,
  previous,
  isActive = false,
  onChange,
  onDraftChange,
  onRemove,
  removeDisabled = false,
}: SetRowProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();
  const previousText = previous ? formatLastTime(previous, dateLocale) : null;

  const [weightText, setWeightText] = useState(format(set.weight));
  const [repsText, setRepsText] = useState(format(set.reps));
  const [syncedWeight, setSyncedWeight] = useState(set.weight);
  const [syncedReps, setSyncedReps] = useState(set.reps);

  // Pick up server-side changes, e.g. a failed save being rolled back.
  if (syncedWeight !== set.weight) {
    setSyncedWeight(set.weight);
    setWeightText(format(set.weight));
  }
  if (syncedReps !== set.reps) {
    setSyncedReps(set.reps);
    setRepsText(format(set.reps));
  }

  const handleWeightChange = (text: string) => {
    setWeightText(text);
    onDraftChange?.({ weightText: text, repsText });
  };

  const handleRepsChange = (text: string) => {
    setRepsText(text);
    onDraftChange?.({ weightText, repsText: text });
  };

  const commitWeight = () => {
    const value = parseNumber(weightText);
    if (value === undefined) {
      setWeightText(format(set.weight));
      return;
    }
    if (value !== set.weight) onChange({ weight: value });
  };

  const commitReps = () => {
    const value = parseNumber(repsText, { integer: true });
    if (value === undefined) {
      setRepsText(format(set.reps));
      return;
    }
    if (value !== set.reps) onChange({ reps: value });
  };

  // Marking a set done also saves whatever is typed, and falls back to the
  // planned reps when none were entered, so "did what I planned" is one tap.
  const toggleDone = () => {
    if (set.completed) {
      onChange({ completed: false });
      return;
    }

    const patch: WorkoutSetPatch = { completed: true };

    const weight = parseNumber(weightText);
    if (weight !== undefined && weight !== set.weight) patch.weight = weight;

    const reps =
      parseNumber(repsText, { integer: true }) ?? set.reps ?? placeholderReps;
    if (reps !== null && reps !== set.reps) {
      patch.reps = reps;
      setRepsText(format(reps));
    }

    onChange(patch);
    tapLight();
  };

  return (
    <View
      style={[
        styles.row,
        set.completed && styles.rowDone,
        isActive && !set.completed && styles.rowActive,
      ]}
    >
      <ThemedText
        type="bodyStrong"
        tone={isActive && !set.completed ? "accent" : "default"}
        tabular
        style={styles.number}
      >
        {number}
      </ThemedText>

      {previous && previousText ? (
        // Copies only weight and reps, never the done mark.
        <Pressable
          onPress={() => onChange({ weight: previous.weight, reps: previous.reps })}
          style={({ pressed }) => [
            styles.previous,
            pressed && { opacity: Opacity.pressed },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("workout.previousA11y", {
            n: number,
            value: previousText,
          })}
        >
          <ThemedText type="caption" tone="secondary" tabular numberOfLines={1}>
            {previousText}
          </ThemedText>
        </Pressable>
      ) : (
        <View
          style={styles.previous}
          accessible
          accessibilityLabel={t("workout.previousNoneA11y", { n: number })}
        >
          <ThemedText type="caption" tone="tertiary">
            —
          </ThemedText>
        </View>
      )}

      <TextInput
        style={styles.input}
        value={weightText}
        onChangeText={handleWeightChange}
        onBlur={commitWeight}
        keyboardType="decimal-pad"
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={theme.textTertiary}
        accessibilityLabel={t("workout.weightA11y", { n: number })}
      />

      <TextInput
        style={styles.input}
        value={repsText}
        onChangeText={handleRepsChange}
        onBlur={commitReps}
        keyboardType="number-pad"
        selectTextOnFocus
        placeholder={repsHint(placeholderReps, placeholderMaxReps)}
        placeholderTextColor={theme.textTertiary}
        accessibilityLabel={t("workout.repsA11y", { n: number })}
      />

      {onRemove ? (
        <IconButton
          icon="trash-can-outline"
          iconColor={theme.danger}
          onPress={onRemove}
          disabled={removeDisabled}
          accessibilityLabel={t("workout.removeSetA11y", { n: number })}
        />
      ) : (
        <Pressable
          onPress={toggleDone}
          style={({ pressed }) => [
            styles.checkHitArea,
            pressed && { opacity: Opacity.pressed },
          ]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: set.completed }}
          accessibilityLabel={t("workout.doneA11y", { n: number })}
        >
          <View style={[styles.check, set.completed && styles.checkDone]}>
            {set.completed && (
              <MaterialCommunityIcons
                name="check"
                size={IconSize.md}
                color={theme.onPrimary}
              />
            )}
          </View>
        </Pressable>
      )}
    </View>
  );
};

export default SetRow;
