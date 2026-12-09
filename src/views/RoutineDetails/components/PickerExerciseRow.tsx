import { MaterialCommunityIcons } from "@expo/vector-icons";
import { memo } from "react";
import { ActivityIndicator, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import IconButton from "@/components/ui/IconButton";
import { IconSize, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import ExerciseCard from "@/views/Exercises/Components/ExerciseCard";
import ExerciseInlineDetails from "./ExerciseInlineDetails";

export type PickerExercise = {
  id: string;
  name: string;
  image: string;
  category: string;
  equipment: string;
  gif_url?: string | null;
  target?: string | null;
};

interface PickerExerciseRowProps {
  item: PickerExercise;
  /** The routine already has this exercise. */
  isAdded: boolean;
  /** It is being added right now. */
  isInFlight: boolean;
  rowError: string | null;
  /** Its details are open. */
  expanded: boolean;
  /** The picker is choosing a replacement for an exercise, not adding one. */
  swapping?: boolean;
  /** The label of the add action in its details; the routine's by default. */
  addLabel?: string;
  /** The functions must keep their identity between renders, or the memo below is worth nothing. */
  onTap: (exerciseId: string) => void;
  onPeekStart: (exercise: PickerExercise) => void;
  onPeekEnd: () => void;
  onToggleExpanded: (exerciseId: string) => void;
}

const makeStyles = (c: ThemeColors) => ({
  addedBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.surfaceInput,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowError: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.one,
  },
  rightSlot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
});

/**
 * One exercise of the picker. The list can hold hundreds of them, each with an image, so a row
 * only draws again when one of its own values changes: it takes plain values and functions that
 * keep their identity, and everything that depends on one exercise (is it added, is it being
 * added, are its details open) arrives already worked out for that exercise.
 */
const PickerExerciseRow = ({
  item,
  isAdded,
  isInFlight,
  rowError,
  expanded,
  swapping = false,
  addLabel,
  onTap,
  onPeekStart,
  onPeekEnd,
  onToggleExpanded,
}: PickerExerciseRowProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  const a11yState = isInFlight
    ? t("routineDetails.picker.adding")
    : isAdded
      ? t("routineDetails.picker.alreadyAdded")
      : swapping
        ? t("routineDetails.picker.choose")
        : t("routineDetails.picker.add");

  // An exercise that is added or on its way is not added again.
  const handleTap = () => {
    if (isAdded || isInFlight) return;
    onTap(item.id);
  };

  const renderState = () => {
    if (isInFlight) {
      return <ActivityIndicator testID="picker-row-adding" size="small" color={theme.accentText} />;
    }
    if (isAdded) {
      return (
        <View testID="picker-row-added" style={styles.addedBadge}>
          <MaterialCommunityIcons name="check" size={IconSize.sm} color={theme.accentText} />
        </View>
      );
    }
    return (
      <MaterialCommunityIcons
        testID={swapping ? "picker-row-choose" : "picker-row-add"}
        name={swapping ? "swap-horizontal" : "plus"}
        size={IconSize.lg}
        color={theme.accentText}
      />
    );
  };

  return (
    <View>
      {/* Not `disabled` when added: an added exercise can still be previewed. */}
      <ExerciseCard
        testID="picker-exercise-row"
        exercise={item}
        onPress={handleTap}
        onPeekStart={() => onPeekStart(item)}
        onPeekEnd={onPeekEnd}
        dimmed={isAdded}
        accessibilityLabel={t("routineDetails.picker.rowA11y", {
          name: item.name,
          state: a11yState,
        })}
        rightSlot={
          <View style={styles.rightSlot}>
            <IconButton
              icon={expanded ? "chevron-up" : "information-outline"}
              onPress={() => onToggleExpanded(item.id)}
              accessibilityLabel={t(
                expanded
                  ? "routineDetails.picker.hideDetailsA11y"
                  : "routineDetails.picker.detailsA11y",
                { name: item.name }
              )}
            />
            {renderState()}
          </View>
        }
      />
      {expanded && (
        <ExerciseInlineDetails
          exerciseId={item.id}
          isAdded={isAdded}
          isAdding={isInFlight}
          swapping={swapping}
          addLabel={addLabel}
          onAdd={handleTap}
        />
      )}
      {rowError && (
        <ThemedText
          type="caption"
          tone="danger"
          style={styles.rowError}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {rowError}
        </ThemedText>
      )}
    </View>
  );
};

export default memo(PickerExerciseRow);
