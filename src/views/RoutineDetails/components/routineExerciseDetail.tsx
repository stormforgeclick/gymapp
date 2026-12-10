import { MaterialCommunityIcons } from "@expo/vector-icons";
import { AccessibilityInfo, Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import Button from "@/components/ui/Button";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import type { RoutineExercise, SetInput } from "@/hooks/api/routineExercises/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { capitalize } from "@/lib/text";
import DragHandle from "./DragHandle";
import SetEditor from "./SetEditor";

interface IProps {
  routineExercise: RoutineExercise;
  color: string;
  /** Deletes right away; the screen offers to undo it. */
  onDelete: () => void;
  /** Asks to replace this exercise with another, keeping its position and sets. */
  onSwap: () => void;
  onSave: (sets: SetInput[]) => void;
  isSaving: boolean;
  saveError: string | null;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  /** Position in the routine, for the number on the card and the screen reader's move actions. */
  index: number;
  total: number;
  /** Whether the card can be moved now; the screen decides, see `canDrag`. */
  canMove: boolean;
  onMove: (to: number) => void;
}

const BADGE_SIZE = 28;

// The longest exercise names of the catalog run to about 65 characters: two lines still cut
// them, three do not. Most names fit in one or two, so most cards stay short.
const MAX_TITLE_LINES = 3;

const makeStyles = (c: ThemeColors) => ({
  container: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
  },
  header: {
    flexDirection: "row" as const,
    alignItems: "stretch" as const,
  },
  // Without the handle (a lone exercise) the content keeps the card's own margin.
  headerWithoutHandle: {
    paddingLeft: Spacing.three,
  },
  summary: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    paddingVertical: Spacing.tight,
    paddingRight: Spacing.tight,
  },
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  texts: {
    flex: 1,
    gap: Spacing.half,
  },
  setsChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    alignSelf: "flex-start" as const,
    gap: Spacing.half,
    marginTop: Spacing.half,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
    backgroundColor: c.surfaceInput,
  },
  body: {
    gap: Spacing.tight,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  swapButton: {
    marginTop: Spacing.two,
  },
});

const RoutineExerciseDetailComponent = ({
  routineExercise,
  color,
  onDelete,
  onSwap,
  onSave,
  isSaving,
  saveError,
  editing,
  onEditingChange,
  index,
  total,
  canMove,
  onMove,
}: IProps) => {
  const { name, muscle_group, sets } = routineExercise;
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const title = capitalize(name);
  const setsText = t("routineDetails.setsCount", { count: sets.length });

  // Dragging by the handle is the visual way to reorder; this is the one for screen readers.
  const moveActions = canMove
    ? [
        ...(index > 0
          ? [{ name: "moveUp", label: t("routineDetails.reorder.moveUp") }]
          : []),
        ...(index < total - 1
          ? [{ name: "moveDown", label: t("routineDetails.reorder.moveDown") }]
          : []),
      ]
    : [];

  const move = (to: number) => {
    onMove(to);
    AccessibilityInfo.announceForAccessibility(
      t("routineDetails.reorder.moved", { name: title, n: to + 1, total })
    );
  };

  // The label keeps the "name, exercise n of total" shape: the end-to-end script reads it.
  const accessibility = {
    testID: "routine-exercise-title",
    accessibilityLabel: t("routineDetails.reorder.rowA11y", { name: title, n: index + 1, total }),
    accessibilityActions: moveActions,
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === "moveUp") move(index - 1);
      if (event.nativeEvent.actionName === "moveDown") move(index + 1);
    },
  };

  const summary = (
    <>
      <View style={[styles.badge, { backgroundColor: color }]}>
        <ThemedText type="label" tone="onPrimary" tabular>
          {index + 1}
        </ThemedText>
      </View>

      <View style={styles.texts}>
        <ThemedText type="titleSm" numberOfLines={MAX_TITLE_LINES}>
          {title}
        </ThemedText>
        {muscle_group ? (
          <ThemedText type="caption" tone="secondary">
            {capitalize(muscle_group)}
          </ThemedText>
        ) : null}
        {/* Only how many sets: the editor, opened by pressing the card, shows each one. */}
        <View style={styles.setsChip}>
          <MaterialCommunityIcons
            name="layers-outline"
            size={IconSize.sm}
            color={theme.textSecondary}
          />
          <ThemedText type="caption" tone="secondary" tabular>
            {setsText}
          </ThemedText>
        </View>
      </View>
    </>
  );

  return (
    <ThemedView type="surface" style={styles.container}>
      <View style={[styles.header, total < 2 && styles.headerWithoutHandle]}>
        {total >= 2 && <DragHandle enabled={canMove} color={color} />}

        {editing ? (
          <View style={styles.summary} accessible {...accessibility}>
            {summary}
          </View>
        ) : (
          <Pressable
            onPress={() => onEditingChange(true)}
            accessibilityRole="button"
            accessibilityValue={{ text: setsText }}
            accessibilityHint={
              moveActions.length > 0
                ? t("routineDetails.reorder.a11yHint")
                : t("routineDetails.editHint")
            }
            style={({ pressed }) => [styles.summary, pressed && { opacity: Opacity.pressed }]}
            {...accessibility}
          >
            {summary}
            <MaterialCommunityIcons
              name="chevron-right"
              size={IconSize.md}
              color={theme.textTertiary}
            />
          </Pressable>
        )}
      </View>

      {editing && (
        <View style={styles.body}>
          <SetEditor
            initialSets={sets}
            color={color}
            isSaving={isSaving}
            saveError={saveError}
            onSave={onSave}
            onClose={() => onEditingChange(false)}
          />

          <Button
            label={t("routineDetails.swapExerciseButton")}
            variant="outline"
            leftIcon="swap-horizontal"
            onPress={onSwap}
            accessibilityLabel={t("routineDetails.swapExercise", { name: title })}
            accessibilityHint={t("routineDetails.swapExerciseHint")}
            style={styles.swapButton}
          />

          <Button
            label={t("routineDetails.deleteExerciseButton")}
            variant="danger"
            onPress={onDelete}
            accessibilityLabel={t("routineDetails.deleteExercise", { name: title })}
            accessibilityHint={t("routineDetails.deleteExerciseHint")}
          />
        </View>
      )}
    </ThemedView>
  );
};

export default RoutineExerciseDetailComponent;
