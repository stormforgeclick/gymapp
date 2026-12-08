import { useState } from "react";
import { TextInput, View } from "react-native";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import {
  Radius,
  Spacing,
  Typography,
  type ThemeColors,
} from "@/constants/theme";
import type {
  RoutineExerciseSet,
  SetInput,
} from "@/hooks/api/routineExercises/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import {
  parseDraftSets,
  toDraftSets,
  type DraftSet,
} from "../utils/parseDraftSets";

const ERROR_KEYS = {
  reps: "sets.repsError",
  range: "sets.rangeError",
  weight: "sets.weightError",
} as const;

interface IProps {
  initialSets: RoutineExerciseSet[];
  color: string;
  isSaving: boolean;
  saveError: string | null;
  onSave: (sets: SetInput[]) => void;
  onCancel: () => void;
}

const makeStyles = (c: ThemeColors) => ({
  container: {
    gap: Spacing.two,
  },
  setEditRow: {
    flexDirection: "row" as const,
    alignItems: "flex-end" as const,
    gap: Spacing.two,
  },
  setIndex: {
    width: 20,
    textAlign: "right" as const,
    // Aligns the index with the input text rather than the REPS/KG label.
    paddingBottom: Spacing.tight,
  },
  inputGroup: {
    flex: 1,
    gap: Spacing.one,
  },
  repsGroup: {
    flex: 2,
    gap: Spacing.one,
  },
  range: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  rangeInput: {
    flex: 1,
  },
  input: {
    minHeight: 44,
    backgroundColor: c.surfaceInput,
    borderRadius: Radius.md,
    color: c.text,
    textAlign: "center" as const,
    paddingVertical: Spacing.two,
    fontFamily: Typography.bodyStrong.fontFamily,
    fontSize: Typography.bodyStrong.fontSize,
    fontVariant: ["tabular-nums" as const],
  },
  addSetButton: {
    minHeight: 44,
    marginTop: Spacing.one,
  },
  saveButton: {
    marginTop: Spacing.one,
  },
});

const SetEditor = ({
  initialSets,
  color,
  isSaving,
  saveError,
  onSave,
  onCancel,
}: IProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [draft, setDraft] = useState<DraftSet[]>(() => toDraftSets(initialSets));
  const [validationError, setValidationError] = useState<string | null>(null);

  const addRow = () => {
    const last = draft[draft.length - 1];
    setDraft((d) => [
      ...d,
      last
        ? { minReps: last.minReps, maxReps: last.maxReps, weight: last.weight }
        : toDraftSets([])[0],
    ]);
  };

  const removeRow = (i: number) => {
    setDraft((d) => d.filter((_, idx) => idx !== i));
  };

  const updateRow = (i: number, field: "minReps" | "maxReps" | "weight", value: string) => {
    setDraft((d) => d.map((s, idx) => (idx === i ? { ...s, [field]: value } : s)));
  };

  const handleSave = () => {
    const parsed = parseDraftSets(draft);
    if ("error" in parsed) {
      setValidationError(t(ERROR_KEYS[parsed.error]));
      return;
    }
    setValidationError(null);
    onSave(parsed.sets);
  };

  const errorToShow = validationError ?? saveError;
  const onlyOneRow = draft.length === 1;

  return (
    <View style={styles.container}>
      {draft.map((d, i) => (
        <View key={i} style={styles.setEditRow}>
          <ThemedText type="caption" tone="secondary" tabular style={styles.setIndex}>
            {i + 1}
          </ThemedText>

          <View style={styles.repsGroup}>
            <ThemedText type="caption" tone="secondary" accessibilityElementsHidden>
              {t("sets.reps")}
            </ThemedText>
            <View style={styles.range}>
              <TextInput
                style={[styles.input, styles.rangeInput]}
                value={d.minReps}
                onChangeText={(v) => updateRow(i, "minReps", v)}
                keyboardType="number-pad"
                selectTextOnFocus
                accessibilityLabel={t("sets.minRepsA11y", { n: i + 1 })}
              />
              <ThemedText tone="secondary" accessibilityElementsHidden>
                –
              </ThemedText>
              <TextInput
                style={[styles.input, styles.rangeInput]}
                value={d.maxReps}
                onChangeText={(v) => updateRow(i, "maxReps", v)}
                keyboardType="number-pad"
                placeholder={t("sets.maxRepsPlaceholder")}
                placeholderTextColor={theme.textTertiary}
                selectTextOnFocus
                accessibilityLabel={t("sets.maxRepsA11y", { n: i + 1 })}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <ThemedText type="caption" tone="secondary" accessibilityElementsHidden>
              {t("sets.kg")}
            </ThemedText>
            <TextInput
              style={styles.input}
              value={d.weight}
              onChangeText={(v) => updateRow(i, "weight", v)}
              keyboardType="decimal-pad"
              placeholder="—"
              placeholderTextColor={theme.textTertiary}
              selectTextOnFocus
              accessibilityLabel={t("sets.weightA11y", { n: i + 1 })}
            />
          </View>

          <IconButton
            icon="trash-can-outline"
            variant="filled"
            color={theme.surfaceInput}
            iconColor={onlyOneRow ? theme.textTertiary : theme.danger}
            onPress={() => removeRow(i)}
            disabled={onlyOneRow || isSaving}
            accessibilityLabel={t("sets.deleteSet", { n: i + 1 })}
          />
        </View>
      ))}

      <Button
        label={t("sets.addSet")}
        variant="outline"
        dashed
        size="sm"
        leftIcon="plus"
        onPress={addRow}
        style={styles.addSetButton}
      />

      {errorToShow ? (
        <ThemedText
          type="caption"
          tone="danger"
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {errorToShow}
        </ThemedText>
      ) : null}

      <Button
        label={t("sets.save")}
        color={color}
        onPress={handleSave}
        loading={isSaving}
        style={styles.saveButton}
      />

      <Button
        label={t("common.cancel")}
        variant="ghost"
        onPress={onCancel}
        disabled={isSaving}
        accessibilityLabel={t("sets.cancelA11y")}
      />
    </View>
  );
};

export default SetEditor;
