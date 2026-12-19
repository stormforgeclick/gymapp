import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState, type ComponentType } from "react";
import { FlatList, Pressable, View, type FlatListProps, type TextInputProps } from "react-native";

import { ThemedText } from "@/components/themed-text";
import type { ScrollWatchHandlers } from "@/components/ui/sheet";
import TextField from "@/components/ui/TextField";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { matchesSearch, capitalize } from "@/lib/text";
import type { Trend, TrainedExercise } from "@/lib/progress";
import { formatMetric } from "../utils/formatMetric";

interface ExercisePickerListProps {
  exercises: TrainedExercise[];
  selectedId: string;
  onSelect: (exerciseId: string) => void;
  /** Swap the list and the input for the bottom sheet's own, which scroll with the sheet. */
  ListComponent?: ComponentType<FlatListProps<TrainedExercise>>;
  TextInputComponent?: ComponentType<TextInputProps>;
  /** Room under the last row, for the bottom of the screen. */
  bottomInset?: number;
  /** Scroll and touch events to watch, e.g. to tell a tap from a touch that stops a fling. */
  scrollHandlers?: Partial<ScrollWatchHandlers>;
}

const TREND_ICON = {
  up: "arrow-up",
  down: "arrow-down",
  flat: "minus",
} as const satisfies Record<Trend, string>;

const makeStyles = (c: ThemeColors) => ({
  header: {
    gap: Spacing.tight,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.tight,
    // Sticky header: must match the sheet background or the rows show through.
    backgroundColor: c.surfaceElevated,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    minHeight: 56,
    marginHorizontal: Spacing.two,
    paddingHorizontal: Spacing.tight,
    borderRadius: Radius.md,
  },
  rowSelected: {
    backgroundColor: c.surfaceInput,
  },
  texts: {
    flex: 1,
  },
  value: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  empty: {
    textAlign: "center" as const,
    padding: Spacing.four,
  },
});

/** Every exercise that was trained, with a search box: choose which one the chart shows. */
const ExercisePickerList = ({
  exercises,
  selectedId,
  onSelect,
  ListComponent = FlatList,
  TextInputComponent,
  bottomInset = 0,
  scrollHandlers,
}: ExercisePickerListProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();
  const [query, setQuery] = useState("");

  const visible = exercises.filter((exercise) => matchesSearch(exercise.name, query));

  return (
    <ListComponent
      {...scrollHandlers}
      data={visible}
      keyExtractor={(item) => item.exerciseId}
      keyboardShouldPersistTaps="handled"
      stickyHeaderIndices={[0]}
      contentContainerStyle={{ paddingBottom: Spacing.four + bottomInset }}
      ListHeaderComponent={
        <View style={styles.header}>
          <ThemedText type="headline" accessibilityRole="header">
            {t("progress.picker.title")}
          </ThemedText>
          <TextField
            icon="magnify"
            defaultValue={query}
            onChangeText={setQuery}
            placeholder={`${t("progress.picker.search")}...`}
            accessibilityLabel={t("progress.picker.search")}
            returnKeyType="search"
            clearButtonMode="while-editing"
            TextInputComponent={TextInputComponent}
          />
        </View>
      }
      ListEmptyComponent={
        <ThemedText tone="secondary" style={styles.empty}>
          {t("progress.picker.empty")}
        </ThemedText>
      }
      renderItem={({ item }) => {
        const selected = item.exerciseId === selectedId;
        const name = capitalize(item.name);
        const sessions = t("progress.picker.sessions", { count: item.sessions });
        const value = formatMetric(item.metric, item.lastValue, dateLocale, t);
        const trend = item.trend ? t(`progress.picker.trend.${item.trend}`) : null;

        return (
          <Pressable
            onPress={() => onSelect(item.exerciseId)}
            accessibilityRole="button"
            accessibilityLabel={[name, sessions, value, trend].filter(Boolean).join(", ")}
            accessibilityState={{ selected }}
            style={({ pressed }) => [
              styles.row,
              selected && styles.rowSelected,
              pressed && { opacity: Opacity.pressed },
            ]}
          >
            <View style={styles.texts}>
              <ThemedText type="bodyStrong" numberOfLines={1}>
                {name}
              </ThemedText>
              <ThemedText type="caption" tone="secondary">
                {sessions}
              </ThemedText>
            </View>

            <View style={styles.value}>
              <ThemedText type="bodyStrong" tabular>
                {value}
              </ThemedText>
              {item.trend && (
                <MaterialCommunityIcons
                  name={TREND_ICON[item.trend]}
                  size={IconSize.sm}
                  color={item.trend === "up" ? theme.accentText : theme.textSecondary}
                />
              )}
            </View>

            {selected && (
              <MaterialCommunityIcons name="check" size={IconSize.md} color={theme.accentText} />
            )}
          </Pressable>
        );
      }}
    />
  );
};

export default ExercisePickerList;
