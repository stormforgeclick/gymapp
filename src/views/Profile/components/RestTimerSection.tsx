import { Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import Section from "@/components/ui/Section";
import { Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import {
  MAX_REST_TIMER_SECONDS,
  MIN_REST_TIMER_SECONDS,
  REST_TIMER_PRESETS,
  REST_TIMER_STEP_SECONDS,
  clampRestSeconds,
  formatRestTime,
} from "@/lib/restTimer";

type RestTimerSectionProps = {
  seconds: number;
  onChange: (seconds: number) => void;
};

const makeStyles = (c: ThemeColors) => ({
  card: {
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    gap: Spacing.three,
  },
  stepperRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: Spacing.two,
  },
  value: {
    minWidth: 88,
    textAlign: "center" as const,
  },
  presetsRow: {
    flexDirection: "row" as const,
    gap: Spacing.two,
  },
  preset: {
    flex: 1,
    minHeight: 38,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceInput,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  presetActive: {
    backgroundColor: c.primary,
    borderColor: c.edge,
  },
});

const RestTimerSection = ({ seconds, onChange }: RestTimerSectionProps) => {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const current = clampRestSeconds(seconds);

  return (
    <Section title={t("profile.restTimer.title")}>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Button
            label={`-${REST_TIMER_STEP_SECONDS}s`}
            accessibilityLabel={t("profile.restTimer.decreaseA11y")}
            variant="secondary"
            size="sm"
            fullWidth={false}
            disabled={current <= MIN_REST_TIMER_SECONDS}
            onPress={() => onChange(clampRestSeconds(current - REST_TIMER_STEP_SECONDS))}
          />

          <ThemedText
            type="headline"
            tabular
            style={styles.value}
            accessibilityLiveRegion="polite"
          >
            {formatRestTime(current)}
          </ThemedText>

          <Button
            label={`+${REST_TIMER_STEP_SECONDS}s`}
            accessibilityLabel={t("profile.restTimer.increaseA11y")}
            variant="secondary"
            size="sm"
            fullWidth={false}
            disabled={current >= MAX_REST_TIMER_SECONDS}
            onPress={() => onChange(clampRestSeconds(current + REST_TIMER_STEP_SECONDS))}
          />
        </View>

        <View
          style={styles.presetsRow}
          accessibilityRole="radiogroup"
          accessibilityLabel={t("profile.restTimer.presetsA11y")}
        >
          {REST_TIMER_PRESETS.map((preset) => {
            const active = current === preset;
            const label = formatRestTime(preset);
            return (
              <Pressable
                key={preset}
                onPress={() => onChange(preset)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.preset,
                  active && styles.presetActive,
                  pressed && { opacity: Opacity.pressed },
                ]}
              >
                <ThemedText
                  type="label"
                  tabular
                  tone={active ? "onPrimary" : "secondary"}
                >
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ThemedText type="caption" tone="secondary">
        {t("profile.restTimer.help")}
      </ThemedText>
    </Section>
  );
};

export default RestTimerSection;
