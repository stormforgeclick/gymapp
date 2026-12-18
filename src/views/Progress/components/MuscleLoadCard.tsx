import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import IconButton from "@/components/ui/IconButton";
import Pill from "@/components/ui/Pill";
import { Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { VOLUME_HIGH, VOLUME_LOW, type MuscleLoad, type VolumeState } from "@/lib/muscleLoad";
import { formatWeight } from "@/lib/numbers";
import { formatWeekDates } from "../utils/formatMetric";
import Card from "./Card";

interface MuscleLoadCardProps {
  /** The muscles of the shown week, the most sets first; null while their muscles load. */
  loads: MuscleLoad[] | null;
  /** The Monday, at midnight, of the shown week. */
  weekStart: Date;
  /** The shown week is the current one: there is no week after it. */
  isCurrentWeek: boolean;
  /** There is an older week to show (back to the week of the first workout). */
  canGoBack: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** The moment the dashboard counts from; it decides whether a date needs its year. */
  now: Date;
}

// The bar's full length in sets: the range sits in it with room for "high" past it.
const BAR_MAX = VOLUME_HIGH * 1.25;
const BAR_HEIGHT = 6;
const percent = (sets: number) => `${(Math.min(sets, BAR_MAX) / BAR_MAX) * 100}%` as const;

const makeStyles = (c: ThemeColors) => ({
  row: {
    gap: Spacing.one,
    paddingVertical: Spacing.one,
  },
  heading: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    justifyContent: "space-between" as const,
    gap: Spacing.two,
  },
  name: {
    flex: 1,
  },
  track: {
    height: BAR_HEIGHT,
    borderRadius: Radius.pill,
    overflow: "hidden" as const,
    backgroundColor: c.surfaceInput,
  },
  // The 10–20 range, marked behind the fill.
  range: {
    position: "absolute" as const,
    top: 0,
    bottom: 0,
    left: percent(VOLUME_LOW),
    width: percent(VOLUME_HIGH - VOLUME_LOW),
    backgroundColor: c.border,
  },
  fill: {
    height: BAR_HEIGHT,
    borderRadius: Radius.pill,
  },
  pills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: Spacing.one,
  },
  week: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  weekLabel: {
    flex: 1,
    textAlign: "center" as const,
  },
});

/**
 * Sets per muscle in a calendar week against the 10–20 range, with recovery (this
 * week only) and load spikes; arrows move between this week and the ones before.
 */
const MuscleLoadCard = ({
  loads,
  weekStart,
  isCurrentWeek,
  canGoBack,
  onPrevious,
  onNext,
  now,
}: MuscleLoadCardProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  const dates = formatWeekDates(weekStart, dateLocale, now);
  const weekText = isCurrentWeek ? t("progress.muscles.thisWeek") : t("progress.muscles.range", dates);
  const weekA11y = isCurrentWeek ? t("progress.muscles.thisWeek") : t("progress.muscles.a11yRange", dates);
  // How each row's label names the week: "esta semana" / "la semana del 7 dic al 13 dic".
  const week = isCurrentWeek ? t("progress.muscles.a11yThisWeek") : t("progress.muscles.a11yWeek", dates);

  const tone: Record<VolumeState, string | undefined> = {
    low: undefined,
    inRange: theme.accentText,
    high: theme.danger,
  };
  const fill: Record<VolumeState, string> = {
    low: theme.textTertiary,
    inRange: theme.accentText,
    high: theme.danger,
  };

  return (
    <Card>
      <ThemedText type="overline" tone="secondary" accessibilityRole="header">
        {t("progress.muscles.title")}
      </ThemedText>
      <View style={styles.week}>
        <IconButton
          icon="chevron-left"
          onPress={onPrevious}
          disabled={!canGoBack}
          accessibilityLabel={t("progress.muscles.previous")}
        />
        <ThemedText
          type="label"
          tabular
          style={styles.weekLabel}
          testID="muscle-load-week"
          accessibilityLabel={weekA11y}
          accessibilityLiveRegion="polite"
        >
          {weekText}
        </ThemedText>
        <IconButton
          icon="chevron-right"
          onPress={onNext}
          disabled={isCurrentWeek}
          accessibilityLabel={t("progress.muscles.next")}
        />
      </View>
      <ThemedText type="caption" tone="secondary">
        {t("progress.muscles.note")}
      </ThemedText>

      {loads?.length === 0 && (
        <ThemedText type="caption" tone="secondary">
          {t("progress.muscles.empty")}
        </ThemedText>
      )}

      {loads?.map((load) => {
        const muscle = t(`progress.muscles.names.${load.muscle}`);
        const sets = t("progress.muscles.sets", {
          count: load.weeklySets,
          sets: formatWeight(load.weeklySets, dateLocale),
        });
        const direct =
          load.directSets > 0 &&
          t("progress.muscles.direct", { sets: formatWeight(load.directSets, dateLocale) });
        const indirect =
          load.indirectSets > 0 &&
          t("progress.muscles.indirect", { sets: formatWeight(load.indirectSets, dateLocale) });
        // Where the sets come from; only the part that is there when the other is 0.
        const both = (key: "split" | "a11ySplit") =>
          direct && indirect
            ? t(`progress.muscles.${key}`, { direct, indirect })
            : direct || indirect || "";
        const state = t(`progress.muscles.state.${load.volumeState}`);
        const hours = Math.max(1, Math.floor(load.hoursSinceLast));
        const label = [
          direct || indirect
            ? t("progress.muscles.a11yWithSplit", { muscle, sets, week, split: both("a11ySplit") })
            : t("progress.muscles.a11y", { muscle, sets, week }),
          state,
          load.recovering && t("progress.muscles.a11yRecovering", { hours }),
          load.spike && t("progress.muscles.spike"),
        ]
          .filter(Boolean)
          .join(". ");

        return (
          <View
            key={load.muscle}
            testID="muscle-load-row"
            accessible
            accessibilityLabel={`${label}.`}
            style={styles.row}
          >
            <View style={styles.heading}>
              <ThemedText type="label" style={styles.name} numberOfLines={1}>
                {muscle}
              </ThemedText>
              <ThemedText type="caption" tone="secondary" tabular>
                {sets}
              </ThemedText>
            </View>
            {(direct || indirect) && (
              <ThemedText type="caption" tone="secondary" tabular numberOfLines={1}>
                {both("split")}
              </ThemedText>
            )}
            <View style={styles.track}>
              <View style={styles.range} />
              <View
                style={[
                  styles.fill,
                  { width: percent(load.weeklySets), backgroundColor: fill[load.volumeState] },
                ]}
              />
            </View>
            <View style={styles.pills}>
              <Pill
                label={state}
                backgroundColor={tone[load.volumeState]}
                textColor={tone[load.volumeState]}
              />
              {load.recovering && (
                <Pill label={t("progress.muscles.recovering", { hours })} />
              )}
              {load.spike && (
                <Pill
                  label={t("progress.muscles.spike")}
                  backgroundColor={theme.danger}
                  textColor={theme.danger}
                />
              )}
            </View>
          </View>
        );
      })}
    </Card>
  );
};

export default MuscleLoadCard;
