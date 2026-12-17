import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { FlatList, Pressable, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import EmptyState from "@/components/ui/EmptyState";
import Pill from "@/components/ui/Pill";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Skeleton from "@/components/ui/Skeleton";
import { Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useActivity, useMarkActivityRead } from "@/hooks/api/activity";
import type { ActivityItem } from "@/hooks/api/activity/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { displayName } from "@/lib/profile";
import { timeAgo } from "./utils/timeAgo";

const makeStyles = (c: ThemeColors) => ({
  list: {
    flex: 1,
  },
  content: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    padding: Spacing.tight,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  texts: {
    flex: 1,
    gap: Spacing.one,
  },
  skeleton: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  skeletonRow: {
    height: 72,
    borderRadius: Radius.md,
  },
});

/** "@user" first, as the inbox says who did it; the full name when there is no user name. */
const authorOf = (item: ActivityItem) =>
  item.actor_user_name
    ? `@${item.actor_user_name}`
    : displayName({
        first_name: item.actor_first_name,
        last_name: item.actor_last_name,
        user_name: null,
      });

/**
 * The Activity inbox (the bell on Home): "@author actualizó su split {name} ·
 * {routines} · hace {time}", the newest first. Opening it marks what it shows
 * read. A tap opens the routine that changed with the shared-routine screen,
 * or the author's profile (their split) when several or none did.
 */
const ActivityScreen = () => {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { t } = useT();
  const { data: items, isLoading, isError, refetch } = useActivity();
  const { mutate: markRead } = useMarkActivityRead();
  const marked = useRef(new Set<string>());

  useFocusEffect(
    useCallback(() => {
      refetch({ cancelRefetch: false });
    }, [refetch])
  );

  useEffect(() => {
    const unread = (items ?? [])
      .filter((item) => item.read_at === null && !marked.current.has(item.id))
      .map((item) => item.id);
    if (unread.length === 0) return;
    unread.forEach((id) => marked.current.add(id));
    markRead(unread);
  }, [items, markRead]);

  const open = (item: ActivityItem) => {
    if (item.routine_ids.length === 1) {
      router.push({ pathname: "/shared-routine/[id]", params: { id: item.routine_ids[0] } });
    } else {
      router.push({ pathname: "/user/[id]", params: { id: item.actor_id } });
    }
  };

  const renderItem = ({ item }: { item: ActivityItem }) => {
    const name = authorOf(item) ?? t("profile.noName");
    const title = t("activity.splitUpdated", { name, split: item.split_name });
    const when = timeAgo(t, item.created_at, Date.now());
    const detail =
      item.routine_names.length > 0 ? `${item.routine_names.join(", ")} · ${when}` : when;

    return (
      <Pressable
        onPress={() => open(item)}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${detail}`}
        accessibilityHint={t("activity.openA11y")}
        style={({ pressed }) => [styles.row, pressed && { opacity: Opacity.pressed }]}
      >
        <Avatar uri={item.actor_avatar_url} name={name} size={40} />
        <View style={styles.texts}>
          <ThemedText type="bodyStrong">{title}</ThemedText>
          <ThemedText type="caption" tone="secondary">
            {detail}
          </ThemedText>
        </View>
        {item.read_at === null && (
          <Pill label={t("activity.unread")} backgroundColor={theme.accentText} textColor={theme.accentText} />
        )}
      </Pressable>
    );
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.skeleton} testID="activity-skeleton">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} variant="card" style={styles.skeletonRow} />
          ))}
        </View>
      );
    }

    if (isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("activity.loadError")}
          actionLabel={t("common.retry")}
          onAction={() => refetch()}
        />
      );
    }

    if (!items || items.length === 0) {
      return (
        <EmptyState
          icon="bell-outline"
          title={t("activity.empty")}
          description={t("activity.emptyHint")}
        />
      );
    }

    return (
      <FlatList
        testID="activity-list"
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        style={styles.list}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]} testID="screen-activity">
      <ScreenHeader title={t("activity.title")} onBack={() => router.back()} />
      {renderBody()}
    </ScreenContainer>
  );
};

export default ActivityScreen;
