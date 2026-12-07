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
import type { FinishedSetPatch } from "@/hooks/api/workouts";
import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { parseNumber } from "@/lib/numbers";
import { nextSetType } from "@/views/Workout/utils/workoutSets";

interface EditableSetRowProps {
  set: WorkoutSet;
  /** What the set column shows: the work-set number, or W, D or F. */
  label: string;
  onChange: (patch: FinishedSetPatch) => void;
  onDelete: () => void;
}

const format = (value: number | null) => (value === null ? "" : String(value));

const makeStyles = (c: ThemeColors) => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  label: {
    width: 44,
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
  mark: {
    width: 32,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
});

/**
 * A set of a finished workout being corrected: the label cycles the type, weight
 * and reps are fields saved when they lose focus (as on the workout screen), and
 * the set can be deleted. The done mark is shown but stays as it was.
 */
const EditableSetRow = ({ set, label, onChange, onDelete }: EditableSetRowProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const labelColor = {
    normal: undefined,
    warmup: theme.textSecondary,
    drop: theme.accentText,
    failure: theme.danger,
  }[set.set_type];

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

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onChange({ set_type: nextSetType(set.set_type) })}
        style={({ pressed }) => [styles.label, pressed && { opacity: Opacity.pressed }]}
        accessibilityRole="button"
        accessibilityLabel={t("history.detail.setTypeA11y", {
          label,
          type: t(`workout.setType.${set.set_type}`),
        })}
        accessibilityHint={t("workout.setTypeHint")}
      >
        <ThemedText type="bodyStrong" tabular style={labelColor && { color: labelColor }}>
          {label}
        </ThemedText>
      </Pressable>

      <TextInput
        style={styles.input}
        value={weightText}
        onChangeText={setWeightText}
        onBlur={commitWeight}
        keyboardType="decimal-pad"
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={theme.textTertiary}
        accessibilityLabel={t("history.detail.weightA11y", { label })}
      />

      <TextInput
        style={styles.input}
        value={repsText}
        onChangeText={setRepsText}
        onBlur={commitReps}
        keyboardType="number-pad"
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={theme.textTertiary}
        accessibilityLabel={t("history.detail.repsA11y", { label })}
      />

      {/* The done mark is fixed once the workout is finished. */}
      <View
        style={styles.mark}
        accessible
        accessibilityLabel={t(
          set.completed ? "history.detail.doneMarkA11y" : "history.detail.pendingMarkA11y",
          { label }
        )}
      >
        <MaterialCommunityIcons
          name={set.completed ? "check-circle" : "circle-outline"}
          size={IconSize.md}
          color={set.completed ? theme.accentText : theme.textTertiary}
        />
      </View>

      <IconButton
        icon="trash-can-outline"
        onPress={onDelete}
        iconColor={theme.danger}
        accessibilityLabel={t("history.detail.deleteSetA11y", { label })}
      />
    </View>
  );
};

export default EditableSetRow;
