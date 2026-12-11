import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Fragment } from "react";
import { ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import IconButton from "@/components/ui/IconButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Section from "@/components/ui/Section";
import Skeleton from "@/components/ui/Skeleton";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import {
  useCancelRequest,
  useGymbroProfile,
  useImportSplit,
  useProfileRoutines,
  useRemoveGymbro,
  useRespondToRequest,
  useSendGymbroRequest,
} from "@/hooks/api/gymbros";
import { gymbroErrorKey, importSplitErrorKey } from "@/hooks/api/gymbros/errors";
import type { ProfileRoutine } from "@/hooks/api/gymbros/queries";
import { useSplits } from "@/hooks/api/splits";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { displayName } from "@/lib/profile";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";
import RoutineComponent from "@/views/Routines/Components/Routine";
import RoutineSkeleton from "@/views/Routines/Components/RoutineSkeleton";

const AVATAR_SIZE = 96;

/** Routines come ordered by split; this keeps that order, one group per split. */
const groupBySplit = (routines: ProfileRoutine[]) =>
  routines.reduce<{ id: string; name: string; routines: ProfileRoutine[] }[]>(
    (groups, routine) => {
      const last = groups[groups.length - 1];
      if (last?.id === routine.split_id) last.routines.push(routine);
      else
        groups.push({ id: routine.split_id, name: routine.split_name, routines: [routine] });
      return groups;
    },
    []
  );

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The name for a copy of someone's split: its own, unless the user already has
 * a split called that (the database refuses two with the same name), then
 * "{name} (copia)", then "{name} (copia) 2", 3...
 */
const freeSplitName = (
  name: string,
  taken: string[],
  t: ReturnType<typeof useT>["t"]
) => {
  const isFree = (candidate: string) => !taken.some((other) => sameName(other, candidate));
  if (isFree(name)) return name;
  const copy = t("splits.copyName", { name });
  let candidate = copy;
  for (let n = 2; !isFree(candidate); n++) candidate = `${copy} ${n}`;
  return candidate;
};

const makeStyles = (c: ThemeColors) => ({
  content: {
    gap: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  identity: {
    alignItems: "center" as const,
    gap: Spacing.tight,
  },
  names: {
    alignItems: "center" as const,
    gap: Spacing.half,
  },
  centered: {
    textAlign: "center" as const,
  },
  actions: {
    gap: Spacing.two,
  },
  routines: {
    gap: Spacing.tight,
  },
  splitHeader: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
  splitName: {
    flex: 1,
  },
  answerRow: {
    flexDirection: "row" as const,
    gap: Spacing.two,
  },
  answerButton: {
    flex: 1,
  },
  status: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: Spacing.one,
    minHeight: 48,
  },
  notice: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    padding: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  noticeText: {
    flex: 1,
    gap: Spacing.half,
  },
  skeletonAvatar: {
    alignSelf: "center" as const,
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  skeletonLine: {
    alignSelf: "center" as const,
    width: "50%" as const,
    height: 28,
  },
});

const UserProfileScreen = () => {
  const { id: userId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, language } = useT();
  const toast = useToast();
  const dialog = useDialog();

  const { data: profile, isLoading, isError, refetch } = useGymbroProfile(userId);
  const canSeeRoutines = !!profile?.can_view_full && !profile.is_self;
  const routines = useProfileRoutines(userId, language, canSeeRoutines);
  const mySplits = useSplits();
  const importSplit = useImportSplit();
  const send = useSendGymbroRequest();
  const respond = useRespondToRequest();
  const cancel = useCancelRequest();
  const remove = useRemoveGymbro();

  const busy =
    send.isPending || respond.isPending || cancel.isPending || remove.isPending;

  const showError = (error: unknown) =>
    toast.show(t(gymbroErrorKey(error)), { tone: "error" });

  // The copy's name is picked from the user's splits, so saving waits for them.
  const splitsLoaded = !!mySplits.data;

  const saveSplit = (splitId: string, splitName: string) => {
    if (!mySplits.data) return;
    const name = freeSplitName(
      splitName,
      mySplits.data.map((split) => split.name),
      t
    );
    importSplit.mutate(
      { splitId, name },
      {
        onSuccess: () => toast.show(t("gymbros.splitSaved", { split: name })),
        onError: (error) =>
          toast.show(t(importSplitErrorKey(error)), { tone: "error" }),
      }
    );
  };

  // Removing a gymbro is rare and can't be undone, so it waits in the header menu
  // instead of among the main buttons, and still asks before doing it.
  const canRemove = !!profile && !profile.is_self && profile.relation === "accepted";
  const personName = profile ? (displayName(profile) ?? t("profile.noName")) : "";

  const confirmRemove = () => {
    if (!profile) return;
    dialog.show({
      title: t("gymbros.removeConfirmTitle"),
      message: t("gymbros.removeConfirmMessage", { name: personName }),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("gymbros.remove"),
          variant: "destructive",
          onPress: () =>
            remove.mutate(profile.id, {
              onSuccess: () => toast.show(t("gymbros.removed")),
              onError: showError,
            }),
        },
      ],
    });
  };

  const openMenu = () =>
    dialog.show({
      title: personName,
      actions: [
        { label: t("gymbros.remove"), variant: "destructive", onPress: confirmRemove },
        { label: t("common.cancel"), variant: "cancel" },
      ],
    });

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.content}>
          <Skeleton variant="pill" style={styles.skeletonAvatar} />
          <Skeleton style={styles.skeletonLine} />
        </View>
      );
    }

    if (isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("gymbros.profileLoadError")}
          actionLabel={t("common.retry")}
          onAction={() => refetch()}
        />
      );
    }

    if (!profile) {
      return (
        <EmptyState icon="account-off-outline" title={t("gymbros.profileUnavailable")} />
      );
    }

    const name = displayName(profile) ?? t("profile.noName");

    const add = () =>
      send.mutate(profile.id, {
        onSuccess: (status) =>
          toast.show(
            t(status === "accepted" ? "gymbros.nowGymbros" : "gymbros.requestSent")
          ),
        onError: showError,
      });

    const answer = (status: "accepted" | "rejected") =>
      respond.mutate(
        { friendshipId: profile.friendship_id!, status },
        {
          onSuccess: () =>
            toast.show(
              t(status === "accepted" ? "gymbros.requestAccepted" : "gymbros.requestRejected")
            ),
          onError: showError,
        }
      );

    const withdraw = () =>
      cancel.mutate(profile.friendship_id!, {
        onSuccess: () => toast.show(t("gymbros.requestCancelled")),
        onError: showError,
      });

    const renderActions = () => {
      if (profile.is_self) {
        return (
          <Button
            label={t("profile.edit")}
            variant="outline"
            leftIcon="pencil-outline"
            onPress={() => router.push("/edit-profile")}
          />
        );
      }

      switch (profile.relation) {
        case "none":
          return (
            <Button
              label={t("gymbros.addToGymbros")}
              leftIcon="account-plus-outline"
              onPress={add}
              loading={send.isPending}
              disabled={busy}
            />
          );

        case "pending_sent":
          return (
            <Button
              label={t("gymbros.cancelRequest")}
              variant="outline"
              onPress={withdraw}
              loading={cancel.isPending}
              disabled={busy}
              accessibilityHint={t("gymbros.requestSentHint")}
            />
          );

        case "pending_received":
          return (
            <View style={styles.answerRow}>
              <Button
                label={t("gymbros.reject")}
                variant="outline"
                onPress={() => answer("rejected")}
                disabled={busy}
                style={styles.answerButton}
              />
              <Button
                label={t("gymbros.accept")}
                onPress={() => answer("accepted")}
                loading={respond.isPending}
                disabled={busy}
                style={styles.answerButton}
              />
            </View>
          );

        case "accepted":
          return (
            <>
              <View
                style={styles.status}
                accessible
                accessibilityLabel={t("gymbros.isGymbro")}
              >
                <MaterialCommunityIcons
                  name="check-circle"
                  size={IconSize.md}
                  color={theme.accentText}
                />
                <ThemedText type="bodyStrong" tone="accent">
                  {t("gymbros.isGymbro")}
                </ThemedText>
              </View>
            </>
          );

        case "unavailable":
          return (
            <ThemedText type="label" tone="tertiary" style={styles.centered}>
              {t("gymbros.unavailable")}
            </ThemedText>
          );
      }
    };

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.identity}>
          <Avatar uri={profile.avatar_url} name={name} size={AVATAR_SIZE} />

          <View style={styles.names}>
            <ThemedText type="headline" numberOfLines={1} style={styles.centered}>
              {name}
            </ThemedText>
            {!!profile.user_name && name !== `@${profile.user_name}` && (
              <ThemedText type="label" tone="secondary">
                @{profile.user_name}
              </ThemedText>
            )}
            {!!profile.bio && (
              <ThemedText type="body" tone="secondary" style={styles.centered}>
                {profile.bio}
              </ThemedText>
            )}
          </View>
        </View>

        <View style={styles.actions}>{renderActions()}</View>

        {canSeeRoutines && (
          <Section title={t("gymbros.sharedRoutines")}>
            {routines.isLoading ? (
              <RoutineSkeleton />
            ) : routines.isError ? (
              <ThemedText type="label" tone="secondary">
                {t("gymbros.routinesError")}
              </ThemedText>
            ) : routines.data && routines.data.length > 0 ? (
              <View style={styles.routines}>
                {groupBySplit(routines.data).map((split) => (
                  <Fragment key={split.id}>
                    {/* Each split has a header with a button to save it whole. */}
                    <View style={styles.splitHeader}>
                      <ThemedText
                        type="overline"
                        tone="tertiary"
                        accessibilityRole="header"
                        numberOfLines={1}
                        style={styles.splitName}
                      >
                        {split.name}
                      </ThemedText>
                      <Button
                        label={t("gymbros.saveSplit")}
                        accessibilityLabel={t("gymbros.saveSplitA11y", { name: split.name })}
                        variant="outline"
                        size="sm"
                        leftIcon="content-copy"
                        fullWidth={false}
                        onPress={() => saveSplit(split.id, split.name)}
                        loading={
                          importSplit.isPending &&
                          importSplit.variables?.splitId === split.id
                        }
                        disabled={importSplit.isPending || !splitsLoaded}
                      />
                    </View>
                    {split.routines.map((routine) => (
                      <RoutineComponent
                        key={routine.id}
                        {...routine}
                        action={() =>
                          router.push({
                            pathname: "/shared-routine/[id]",
                            params: { id: routine.id },
                          })
                        }
                      />
                    ))}
                  </Fragment>
                ))}
              </View>
            ) : (
              <ThemedText type="label" tone="secondary">
                {t("gymbros.noSharedRoutines")}
              </ThemedText>
            )}
          </Section>
        )}

        {!profile.can_view_full && !profile.is_self && (
          <View style={styles.notice}>
            <MaterialCommunityIcons
              name="lock-outline"
              size={IconSize.lg}
              color={theme.textSecondary}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
            <View style={styles.noticeText}>
              <ThemedText type="bodyStrong">{t("gymbros.limitedProfile")}</ThemedText>
              <ThemedText type="caption" tone="secondary">
                {t("gymbros.limitedProfileHint")}
              </ThemedText>
            </View>
          </View>
        )}
      </ScrollView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader
        // Screen titles are written in capitals, like PERFIL or EDITAR PERFIL.
        title={t("gymbros.profileTitle").toLocaleUpperCase(language)}
        size="headline"
        onBack={() => router.back()}
        right={
          canRemove && (
            <IconButton
              icon="dots-vertical"
              onPress={openMenu}
              disabled={busy}
              accessibilityLabel={t("splits.menuA11y", { name: personName })}
            />
          )
        }
      />
      {renderBody()}
    </ScreenContainer>
  );
};

export default UserProfileScreen;
