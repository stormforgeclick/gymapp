import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import IconButton from "@/components/ui/IconButton";
import { Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useUnreadActivityCount } from "@/hooks/api/activity";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";

/** Above this the badge reads "9+". */
const MAX_SHOWN = 9;

const makeStyles = (c: ThemeColors) => ({
  container: {
    position: "relative" as const,
  },
  badge: {
    position: "absolute" as const,
    top: Spacing.one,
    right: Spacing.one,
    minWidth: 18,
    height: 18,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.pill,
    backgroundColor: c.primary,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
  },
});

/**
 * The bell in the Home header: how many Activity items are unread (polled
 * every 60 s, and asked again whenever Home is focused); it opens the inbox.
 */
const ActivityBell = () => {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const { data: unread, refetch } = useUnreadActivityCount();

  useFocusEffect(
    useCallback(() => {
      refetch({ cancelRefetch: false });
    }, [refetch])
  );

  const count = unread ?? 0;

  return (
    <View style={styles.container}>
      <IconButton
        icon={count > 0 ? "bell-badge-outline" : "bell-outline"}
        onPress={() => router.push("/activity")}
        accessibilityLabel={
          count > 0 ? t("activity.bellUnread", { count }) : t("activity.bell")
        }
      />
      {count > 0 && (
        <View style={styles.badge} pointerEvents="none" importantForAccessibility="no">
          <ThemedText type="caption" tone="onPrimary" style={styles.badgeText} tabular>
            {count > MAX_SHOWN ? `${MAX_SHOWN}+` : String(count)}
          </ThemedText>
        </View>
      )}
    </View>
  );
};

export default ActivityBell;
