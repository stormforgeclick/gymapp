import { useState } from "react";
import { Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import IconButton from "@/components/ui/IconButton";
import { Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { addMonths, isSameDay, isSameMonth, monthGrid, startOfMonth } from "@/lib/calendar";
import { capitalize } from "@/lib/text";

interface DayCalendarProps {
  /** The day chosen now. */
  selected: Date;
  /** The day the workout counts on before the move; marked as its current day. */
  current: Date;
  /** Days after this one can't be chosen, and the months after its own aren't shown. */
  today: Date;
  onSelect: (day: Date) => void;
}

const CELL = 40;
// A Monday, to name the days of the week in the person's language.
const MONDAY = new Date(2024, 0, 1);

const makeStyles = (c: ThemeColors) => ({
  container: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  week: {
    flexDirection: "row" as const,
  },
  cell: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    minHeight: CELL + Spacing.one,
  },
  day: {
    width: CELL,
    height: CELL,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  today: {
    borderWidth: 1.5,
    borderColor: c.accentText,
  },
  current: {
    backgroundColor: c.surfaceInput,
  },
  selected: {
    backgroundColor: c.primary,
  },
  disabled: {
    opacity: Opacity.disabled,
  },
  legend: {
    flexDirection: "row" as const,
    gap: Spacing.three,
    justifyContent: "center" as const,
  },
  legendItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  legendSwatch: {
    width: Spacing.tight,
    height: Spacing.tight,
    borderRadius: Radius.pill,
  },
});

/**
 * A month of days, weeks from Monday, to choose one day up to today. It marks
 * today and the workout's current day; days after today can't be chosen and the
 * months after today's aren't offered.
 */
const DayCalendar = ({ selected, current, today, onSelect }: DayCalendarProps) => {
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();
  const [month, setMonth] = useState(() => startOfMonth(selected));

  const lastDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const cells = monthGrid(month);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(MONDAY.getFullYear(), MONDAY.getMonth(), MONDAY.getDate() + index).toLocaleDateString(dateLocale, {
      weekday: "narrow",
    })
  );

  const dayName = (day: Date) =>
    capitalize(
      day.toLocaleDateString(dateLocale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    );
  const dayLabel = (day: Date) => {
    const name = dayName(day);
    if (isSameDay(day, current)) return t("history.detail.calendar.currentA11y", { date: name });
    if (isSameDay(day, today)) return t("history.detail.calendar.todayA11y", { date: name });
    return name;
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <IconButton
          icon="chevron-left"
          onPress={() => setMonth(addMonths(month, -1))}
          accessibilityLabel={t("history.detail.calendar.previousMonth")}
        />
        <ThemedText type="titleSm">
          {capitalize(month.toLocaleDateString(dateLocale, { month: "long", year: "numeric" }))}
        </ThemedText>
        <IconButton
          icon="chevron-right"
          onPress={() => setMonth(addMonths(month, 1))}
          accessibilityLabel={t("history.detail.calendar.nextMonth")}
          disabled={isSameMonth(month, today)}
        />
      </View>

      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {weekdays.map((name, index) => (
          <View key={index} style={styles.cell}>
            <ThemedText type="caption" tone="tertiary">
              {name.toUpperCase()}
            </ThemedText>
          </View>
        ))}
      </View>

      {weeks.map((week, index) => (
        <View key={index} style={styles.week}>
          {week.map((day, column) => {
            if (!day) return <View key={column} style={styles.cell} />;
            const isFuture = day.getTime() > lastDay.getTime();
            const isSelected = isSameDay(day, selected);
            return (
              <View key={column} style={styles.cell}>
                <Pressable
                  onPress={() => onSelect(day)}
                  disabled={isFuture}
                  accessibilityRole="button"
                  accessibilityLabel={dayLabel(day)}
                  accessibilityState={{ selected: isSelected, disabled: isFuture }}
                  hitSlop={Spacing.half}
                  style={({ pressed }) => [
                    styles.day,
                    isSameDay(day, current) && styles.current,
                    isSameDay(day, today) && styles.today,
                    isSelected && styles.selected,
                    isFuture && styles.disabled,
                    pressed && { opacity: Opacity.pressed },
                  ]}
                >
                  <ThemedText type="label" tabular tone={isSelected ? "onPrimary" : "default"}>
                    {day.getDate()}
                  </ThemedText>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}

      <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.today]} />
          <ThemedText type="caption" tone="secondary">
            {t("history.detail.calendar.today")}
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.current]} />
          <ThemedText type="caption" tone="secondary">
            {t("history.detail.calendar.current")}
          </ThemedText>
        </View>
      </View>
    </View>
  );
};

export default DayCalendar;
