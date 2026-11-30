import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import type { WeekDay } from "@/lib/weeks";
import Card from "./Card";

interface WeekCardProps {
  days: WeekDay[];
  /** Workouts done this week. */
  count: number;
  /** Workouts the week aims for; null when there is no split to take it from. */
  goal: number | null;
  /** Weeks in a row with a workout. */
  streak: number;
  /** What to do next: the workout in progress or the routine that is due. */
  children?: ReactNode;
}

const DAY_SIZE = 32;

const makeStyles = (c: ThemeColors) => ({
  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  days: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
  },
  day: {
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  dot: {
    width: DAY_SIZE,
    height: DAY_SIZE,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.surfaceInput,
  },
  dotTrained: {
    backgroundColor: c.primary,
  },
  // Today, when it has no workout yet: a ring that asks for one.
  dotToday: {
    borderWidth: 2,
    borderColor: c.accentText,
  },
  streak: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
});

/** The week at a glance: which days were trained, against the goal, and the streak. */
const WeekCard = ({ days, count, goal, streak, children }: WeekCardProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  return (
    <Card>
      <View style={styles.header}>
        <ThemedText type="overline" tone="secondary" accessibilityRole="header">
          {t("progress.week.title")}
        </ThemedText>
        <ThemedText type="bodyStrong" tabular>
          {goal !== null ? t("progress.week.progress", { done: count, goal }) : t("progress.week.count", { count })}
        </ThemedText>
      </View>

      <View style={styles.days}>
        {days.map((day) => (
          <View
            key={day.date.toISOString()}
            style={styles.day}
            accessible
            accessibilityLabel={t(day.trained ? "progress.week.dayTrained" : "progress.week.dayRest", {
              day: day.date.toLocaleDateString(dateLocale, { weekday: "long" }),
            })}
          >
            <ThemedText type="caption" tone={day.isToday ? "default" : "secondary"}>
              {day.date.toLocaleDateString(dateLocale, { weekday: "narrow" })}
            </ThemedText>
            <View style={[styles.dot, day.trained && styles.dotTrained, day.isToday && !day.trained && styles.dotToday]}>
              {day.trained && <MaterialCommunityIcons name="check" size={IconSize.md} color={theme.onPrimary} />}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.streak}>
        <MaterialCommunityIcons
          name="fire"
          size={IconSize.md}
          color={streak > 0 ? theme.accentText : theme.textTertiary}
        />
        <ThemedText type="label" tone="secondary">
          {streak > 0 ? t("progress.week.streak", { count: streak }) : t("progress.week.noStreak")}
        </ThemedText>
      </View>

      {children}
    </Card>
  );
};

export default WeekCard;
