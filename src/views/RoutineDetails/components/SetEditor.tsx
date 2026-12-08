import { useEffect, useRef, useState } from "react";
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
  /** Closes the card; "Listo" calls it once the draft is valid and sent. */
  onClose: () => void;
}

/** Whether two parsed drafts would store the same sets; ids are left out. */
const sameSets = (a: SetInput[], b: SetInput[]) =>
  a.length === b.length &&
  a.every(
    (s, i) =>
      s.min_reps === b[i].min_reps &&
      s.max_reps === b[i].max_reps &&
      s.weight === b[i].weight
  );

const parsedOrEmpty = (rows: DraftSet[]): SetInput[] => {
  const parsed = parseDraftSets(rows);
  return "error" in parsed ? [] : parsed.sets;
};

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
  counterRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  counterLabel: {
    flex: 1,
  },
  count: {
    minWidth: 24,
    textAlign: "center" as const,
  },
  doneButton: {
    marginTop: Spacing.one,
  },
});

const SetEditor = ({
  initialSets,
  color,
  isSaving,
  saveError,
  onSave,
  onClose,
}: IProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const [draft, setDraft] = useState<DraftSet[]>(() => toDraftSets(initialSets));
  const [validationError, setValidationError] = useState<string | null>(null);
  // The sets last handed to `onSave` (or the stored ones), so an unchanged draft is not sent again.
  const lastSent = useRef<SetInput[] | null>(null);
  if (lastSent.current === null) {
    lastSent.current = parsedOrEmpty(toDraftSets(initialSets));
  }

  // A failed save leaves the server with the old sets: forget what was sent, so the
  // same values are tried again the next time a field is left.
  useEffect(() => {
    if (saveError) lastSent.current = [];
  }, [saveError]);

  /**
   * Saves the draft if it is valid and differs from what was last sent. Returns
   * whether the draft was valid, so "Listo" knows it can close the card.
   */
  const commit = (rows: DraftSet[] = draft): boolean => {
    const parsed = parseDraftSets(rows);
    if ("error" in parsed) {
      setValidationError(t(ERROR_KEYS[parsed.error]));
      return false;
    }
    setValidationError(null);
    if (lastSent.current && sameSets(parsed.sets, lastSent.current)) return true;
    lastSent.current = parsed.sets;
    onSave(parsed.sets);
    return true;
  };

  const addRow = () => {
    const last = draft[draft.length - 1];
    const next = [
      ...draft,
      last
        ? { minReps: last.minReps, maxReps: last.maxReps, weight: last.weight }
        : toDraftSets([])[0],
    ];
    setDraft(next);
    commit(next);
  };

  const removeLastRow = () => {
    if (draft.length <= 1) return;
    removeRow(draft.length - 1);
  };

  /** Copies set 1's reps and weight to every set, keeping each row's id; a wrong set 1 changes nothing. */
  const applyFirstToAll = () => {
    const first = draft[0];
    const parsed = parseDraftSets([first]);
    if ("error" in parsed) {
      setValidationError(t(ERROR_KEYS[parsed.error]));
      return;
    }
    const next = draft.map((row) => ({
      ...row,
      minReps: first.minReps,
      maxReps: first.maxReps,
      weight: first.weight,
    }));
    setDraft(next);
    commit(next);
  };

  const removeRow = (i: number) => {
    const next = draft.filter((_, idx) => idx !== i);
    setDraft(next);
    commit(next);
  };

  const updateRow = (i: number, field: "minReps" | "maxReps" | "weight", value: string) => {
    setDraft((d) => d.map((s, idx) => (idx === i ? { ...s, [field]: value } : s)));
  };

  const handleDone = () => {
    if (commit()) onClose();
  };

  const handleBlur = () => {
    commit();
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
                onBlur={handleBlur}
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
                onBlur={handleBlur}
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
              onBlur={handleBlur}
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

      <View style={styles.counterRow}>
        <ThemedText type="bodyStrong" style={styles.counterLabel}>
          {t("sets.counterLabel")}
        </ThemedText>
        <IconButton
          icon="minus"
          variant="filled"
          color={theme.surfaceInput}
          iconColor={onlyOneRow ? theme.textTertiary : theme.text}
          onPress={removeLastRow}
          disabled={onlyOneRow || isSaving}
          accessibilityLabel={t("sets.removeLastSet")}
        />
        <ThemedText
          type="bodyStrong"
          tabular
          style={styles.count}
          accessibilityLabel={t("sets.count", { count: draft.length })}
        >
          {draft.length}
        </ThemedText>
        <IconButton
          icon="plus"
          variant="filled"
          color={theme.surfaceInput}
          iconColor={theme.text}
          onPress={addRow}
          accessibilityLabel={t("sets.addSet")}
        />
      </View>

      {draft.length >= 2 ? (
        <Button
          label={t("sets.applyToAll")}
          variant="outline"
          size="sm"
          leftIcon="content-copy"
          onPress={applyFirstToAll}
          accessibilityHint={t("sets.applyToAllHint")}
        />
      ) : null}

      <ThemedText type="caption" tone="secondary" accessibilityLiveRegion="polite">
        {isSaving ? t("sets.saving") : t("sets.autosaveHint")}
      </ThemedText>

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
        label={t("sets.done")}
        color={color}
        onPress={handleDone}
        style={styles.doneButton}
      />
    </View>
  );
};

export default SetEditor;
