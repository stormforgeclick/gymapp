import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import type { PersonalRecord } from "@/lib/progress";
import { capitalize } from "@/lib/text";
import { formatMetric, formatShortDate } from "../utils/formatMetric";
import Card from "./Card";

interface RecentRecordsProps {
  records: PersonalRecord[];
  /** Pressing a record shows it on the chart. */
  onSelect: (record: PersonalRecord) => void;
}

// The newest few: the list is a nudge, not an archive.
const MAX_ROWS = 5;

const makeStyles = (c: ThemeColors) => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    minHeight: 48,
    paddingHorizontal: Spacing.two,
    marginHorizontal: -Spacing.two,
    borderRadius: Radius.md,
  },
  texts: {
    flex: 1,
  },
  star: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.surfaceInput,
  },
});

/** Personal records of the last weeks: the reason to come back and beat them. */
const RecentRecords = ({ records, onSelect }: RecentRecordsProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  return (
    <Card>
      <ThemedText type="overline" tone="secondary" accessibilityRole="header">
        {t("progress.records.title")}
      </ThemedText>

      {records.length === 0 ? (
        <ThemedText tone="secondary">{t("progress.records.empty")}</ThemedText>
      ) : (
        records.slice(0, MAX_ROWS).map((record) => {
          const name = capitalize(record.name);
          const amount = formatMetric(record.metric, record.value, dateLocale, t);
          const value = record.metric === "e1rm" ? t("progress.records.e1rm", { value: amount }) : amount;
          const date = formatShortDate(record.date, dateLocale);

          return (
            <Pressable
              key={`${record.workoutId}-${record.exerciseId}`}
              onPress={() => onSelect(record)}
              accessibilityRole="button"
              accessibilityLabel={t("progress.records.a11y", { name, value, date })}
              style={({ pressed }) => [styles.row, pressed && { opacity: Opacity.pressed }]}
            >
              <View style={styles.star}>
                <MaterialCommunityIcons name="star" size={IconSize.md} color={theme.accentText} />
              </View>
              <View style={styles.texts}>
                <ThemedText type="bodyStrong" numberOfLines={1}>
                  {name}
                </ThemedText>
                <ThemedText type="caption" tone="secondary" tabular>
                  {value} · {date}
                </ThemedText>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={IconSize.md} color={theme.textTertiary} />
            </Pressable>
          );
        })
      )}
    </Card>
  );
};

export default RecentRecords;
