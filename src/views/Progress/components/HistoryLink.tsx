import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";

const makeStyles = (c: ThemeColors) => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    minHeight: 56,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.tight,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  texts: {
    flex: 1,
    gap: Spacing.half,
  },
});

/** A labelled way into the history, so it is not only behind the header's icon. */
const HistoryLink = ({ onPress }: { onPress: () => void }) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("history.title")}
      accessibilityHint={t("history.link")}
      style={({ pressed }) => [styles.row, pressed && { opacity: Opacity.pressed }]}
    >
      <MaterialCommunityIcons name="history" size={IconSize.md} color={theme.textSecondary} />
      <View style={styles.texts}>
        <ThemedText type="bodyStrong">{t("history.title")}</ThemedText>
        <ThemedText type="caption" tone="secondary">
          {t("history.link")}
        </ThemedText>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={IconSize.md} color={theme.textTertiary} />
    </Pressable>
  );
};

export default HistoryLink;
