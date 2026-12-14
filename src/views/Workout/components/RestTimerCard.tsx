import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useRestAlertsPermission } from "@/hooks/useRestAlertsPermission";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { REST_TIMER_STEP_SECONDS } from "@/lib/restTimer";

type RestTimerCardProps = {
  status: "resting" | "ready";
  remainingSeconds: number;
  totalSeconds: number;
  formatted: string;
  nextSetNumber: number | null;
  color: string;
  onAdjust: (deltaSeconds: number) => void;
  onSkip: () => void;
};

const makeStyles = (c: ThemeColors) => ({
  card: {
    padding: Spacing.tight,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    gap: Spacing.two,
  },
  topRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: Spacing.two,
  },
  labelGroup: {
    flex: 1,
    gap: Spacing.half,
  },
  readyHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
  track: {
    height: 4,
    borderRadius: Radius.pill,
    backgroundColor: c.surfaceInput,
    overflow: "hidden" as const,
  },
  fill: {
    height: "100%" as const,
    borderRadius: Radius.pill,
  },
  actions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
  actionButton: {
    flex: 1,
  },
  alarmOff: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
  alarmOffText: {
    flex: 1,
  },
});

const RestTimerCard = ({
  status,
  remainingSeconds,
  totalSeconds,
  formatted,
  nextSetNumber,
  color,
  onAdjust,
  onSkip,
}: RestTimerCardProps) => {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const { permission, enable } = useRestAlertsPermission();
  // The countdown works regardless; this only warns that no alarm will ring (never on web).
  const alarmOff = permission === "askable" || permission === "blocked";

  if (status === "ready") {
    return (
      <View
        style={[styles.card, { borderColor: color }]}
        accessible
        accessibilityLiveRegion="polite"
      >
        <View style={styles.readyHeader}>
          <MaterialCommunityIcons
            name="bell-ring-outline"
            size={IconSize.md}
            color={color}
          />
          <View style={styles.labelGroup}>
            <ThemedText type="bodyStrong">{t("workout.rest.readyTitle")}</ThemedText>
            {nextSetNumber !== null && (
              <ThemedText type="caption" tone="secondary">
                {t("workout.rest.readyBody", { n: nextSetNumber })}
              </ThemedText>
            )}
          </View>
        </View>
      </View>
    );
  }

  const ratio = Math.min(1, Math.max(0, remainingSeconds / Math.max(totalSeconds, 1)));

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.labelGroup}>
          <ThemedText type="overline" tone="secondary">
            {t("workout.rest.title")}
          </ThemedText>
          {nextSetNumber !== null && (
            <ThemedText type="caption" tone="secondary">
              {t("workout.rest.nextSetHint", { n: nextSetNumber })}
            </ThemedText>
          )}
        </View>

        <ThemedText type="headline" tabular style={{ color }}>
          {formatted}
        </ThemedText>
      </View>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${ratio * 100}%`, backgroundColor: color },
          ]}
        />
      </View>

      <View style={styles.actions}>
        <Button
          label={t("workout.rest.minus15")}
          accessibilityLabel={t("workout.rest.minus15A11y")}
          variant="secondary"
          size="sm"
          style={styles.actionButton}
          onPress={() => onAdjust(-REST_TIMER_STEP_SECONDS)}
        />
        <Button
          label={t("workout.rest.plus15")}
          accessibilityLabel={t("workout.rest.plus15A11y")}
          variant="secondary"
          size="sm"
          style={styles.actionButton}
          onPress={() => onAdjust(REST_TIMER_STEP_SECONDS)}
        />
        <Button
          label={t("workout.rest.skip")}
          accessibilityLabel={t("workout.rest.skipA11y")}
          variant="ghost"
          size="sm"
          style={styles.actionButton}
          onPress={onSkip}
        />
      </View>

      {alarmOff && (
        <View style={styles.alarmOff} accessibilityLiveRegion="polite">
          <MaterialCommunityIcons
            name="bell-off-outline"
            size={IconSize.sm}
            color={color}
          />
          <ThemedText type="caption" tone="secondary" style={styles.alarmOffText}>
            {t("workout.rest.alarmOff")}
          </ThemedText>
          <Button
            label={t("workout.rest.enableAlerts")}
            accessibilityHint={
              permission === "blocked" ? t("workout.rest.openSettingsHint") : undefined
            }
            variant="ghost"
            size="sm"
            fullWidth={false}
            onPress={() => void enable()}
          />
        </View>
      )}
    </View>
  );
};

export default RestTimerCard;
