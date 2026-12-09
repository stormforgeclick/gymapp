import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/i18n";

interface SyncStatusProps {
  isOnline: boolean;
  /** Changes of this workout not yet saved. */
  pending: number;
  /** Sending what waited offline. */
  uploading: boolean;
}

const styles = {
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: Spacing.one,
    marginTop: Spacing.one,
  },
};

/**
 * A quiet line under the progress bar: offline (and how many changes wait to
 * be uploaded) or uploading them. Nothing when everything is saved. It never
 * blocks: the workout goes on offline.
 */
const SyncStatus = ({ isOnline, pending, uploading }: SyncStatusProps) => {
  const { t } = useT();
  const theme = useTheme();

  let text: string | null = null;
  if (!isOnline) {
    text =
      pending > 0
        ? t("workout.sync.offlinePending", { count: pending })
        : t("workout.sync.offline");
  } else if (uploading) {
    text = t("workout.sync.uploading");
  }
  if (!text) return null;

  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons
        name={isOnline ? "cloud-upload-outline" : "cloud-off-outline"}
        size={14}
        color={theme.textSecondary}
      />
      <ThemedText type="caption" tone="secondary">
        {text}
      </ThemedText>
    </View>
  );
};

export default SyncStatus;
