import { useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useMyProfile, useUpdateProfile } from "@/hooks/api/profile";
import {
  CHECK_VIOLATION,
  UNIQUE_VIOLATION,
  type Profile,
  type ProfilePrivacy,
} from "@/hooks/api/profile/queries";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";

const BIO_MAX_LENGTH = 500;
const USERNAME_MAX_LENGTH = 20;
// The typed text may hold separators that cleaning drops, so it gets more room
// than a clean name; the bound only keeps the field from growing without end.
const USERNAME_TYPED_MAX_LENGTH = 40;
const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

type Form = {
  firstName: string;
  lastName: string;
  userName: string;
  bio: string;
};

const toForm = (profile: Profile): Form => ({
  firstName: profile.first_name ?? "",
  lastName: profile.last_name ?? "",
  userName: profile.user_name ?? "",
  bio: profile.bio ?? "",
});

/**
 * @usernames are lowercase letters, digits and underscores; anything else is
 * dropped, and at most 20 characters are kept. Applied when leaving the field and
 * before saving, never while typing: rewriting the text of the field as it is
 * typed moves the cursor.
 */
const normalizeUserName = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, USERNAME_MAX_LENGTH);

/** The form as it would be saved: the user name already cleaned. */
const cleaned = (form: Form): Form => ({
  ...form,
  userName: normalizeUserName(form.userName),
});

const makeStyles = () => ({
  flex: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  content: {
    gap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  counter: {
    textAlign: "right" as const,
  },
});

const EditProfileScreen = () => {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const toast = useToast();
  const dialog = useDialog();

  const { data: profile, isError, refetch } = useMyProfile();
  const update = useUpdateProfile();

  const [form, setForm] = useState<Form | null>(null);
  const [userNameTouched, setUserNameTouched] = useState(false);
  const [userNameTaken, setUserNameTaken] = useState(false);
  // The fields are uncontrolled (`defaultValue`, read once at mount), so showing
  // the cleaned user name means mounting its field again.
  const [userNameField, setUserNameField] = useState(0);
  const leaving = useRef(false);

  // The form starts from the saved profile once it is available.
  if (profile && form === null) setForm(toForm(profile));

  const saved = useMemo(() => (profile ? toForm(profile) : null), [profile]);
  const toSave = form && cleaned(form);
  const dirty =
    !!toSave &&
    !!saved &&
    (Object.keys(toSave) as (keyof Form)[]).some((key) => toSave[key] !== saved[key]);

  const userNameInvalid =
    !!toSave && toSave.userName !== "" && !USERNAME_PATTERN.test(toSave.userName);

  // Covers the header arrow as well as the system back gesture and button.
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (event) => {
        if (!dirty || leaving.current) return;

        event.preventDefault();
        dialog.show({
          title: t("editProfile.discardTitle"),
          message: t("editProfile.discardMessage"),
          actions: [
            { label: t("editProfile.keepEditing"), variant: "cancel" },
            {
              label: t("editProfile.discard"),
              variant: "destructive",
              onPress: () => {
                leaving.current = true;
                navigation.dispatch(event.data.action);
              },
            },
          ],
        });
      }),
    [navigation, dirty, dialog, t]
  );

  const change = (patch: Partial<Form>) =>
    setForm((current) => current && { ...current, ...patch });

  /** Cleans the typed user name and, if that changed it, shows the clean one. */
  const cleanUserName = () => {
    if (!form || !toSave || toSave.userName === form.userName) return;
    change({ userName: toSave.userName });
    setUserNameField((key) => key + 1);
  };

  const save = () => {
    if (!toSave) return;
    cleanUserName();
    if (userNameInvalid) {
      setUserNameTouched(true);
      return;
    }

    // Nobody finds a private profile, not even by its @usuario: choosing one is
    // the moment to offer opening it.
    const offerPrivacy =
      profile?.profile_privacy === "private" &&
      toSave.userName !== "" &&
      toSave.userName !== saved?.userName;

    const leave = () => {
      leaving.current = true;
      router.back();
    };

    const changePrivacy = (profile_privacy: ProfilePrivacy) => {
      update.mutate(
        { profile_privacy },
        {
          onError: () =>
            toast.show(t("profile.privacySaveError"), { tone: "error" }),
        }
      );
      leave();
    };

    update.mutate(
      {
        first_name: toSave.firstName.trim() || null,
        last_name: toSave.lastName.trim() || null,
        user_name: toSave.userName || null,
        bio: toSave.bio.trim() || null,
      },
      {
        onSuccess: () => {
          toast.show(t("editProfile.saved"));
          if (!offerPrivacy) return leave();

          leaving.current = true;
          dialog.show({
            title: t("editProfile.privateTitle"),
            message: t("editProfile.privateMessage"),
            actions: [
              {
                label: t("profile.privacy.gymbros"),
                onPress: () => changePrivacy("gymbros"),
              },
              {
                label: t("profile.privacy.public"),
                variant: "secondary",
                onPress: () => changePrivacy("public"),
              },
              {
                label: t("editProfile.keepPrivate"),
                variant: "cancel",
                onPress: leave,
              },
            ],
          });
        },
        onError: (error) => {
          const code = (error as { code?: string }).code;
          if (code === UNIQUE_VIOLATION) setUserNameTaken(true);
          else if (code === CHECK_VIOLATION) setUserNameTouched(true);
          else toast.show(t("editProfile.saveError"), { tone: "error" });
        },
      }
    );
  };

  const userNameError = userNameTaken
    ? t("editProfile.userNameTaken")
    : userNameInvalid && userNameTouched
      ? t("editProfile.userNameInvalid")
      : null;

  const renderBody = () => {
    if (isError && !profile) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("profile.loadError")}
          actionLabel={t("common.retry")}
          onAction={() => refetch()}
        />
      );
    }

    if (!form) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.accentText} />
        </View>
      );
    }

    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TextField
            label={t("editProfile.firstName")}
            defaultValue={form.firstName}
            onChangeText={(firstName) => change({ firstName })}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            maxLength={40}
          />

          <TextField
            label={t("editProfile.lastName")}
            defaultValue={form.lastName}
            onChangeText={(lastName) => change({ lastName })}
            autoCapitalize="words"
            autoComplete="family-name"
            textContentType="familyName"
            maxLength={40}
          />

          <View style={{ gap: Spacing.two }}>
            <TextField
              key={userNameField}
              label={t("editProfile.userName")}
              icon="at"
              defaultValue={form.userName}
              onChangeText={(userName) => {
                setUserNameTaken(false);
                change({ userName });
              }}
              onBlur={() => {
                setUserNameTouched(true);
                cleanUserName();
              }}
              error={userNameError}
              placeholder={t("editProfile.userNamePlaceholder")}
              autoCorrect={false}
              maxLength={USERNAME_TYPED_MAX_LENGTH}
            />
            <ThemedText type="caption" tone="secondary">
              {t("editProfile.userNameHint")}
            </ThemedText>
          </View>

          <View style={{ gap: Spacing.two }}>
            <TextField
              label={t("editProfile.bio")}
              defaultValue={form.bio}
              onChangeText={(bio) => change({ bio })}
              placeholder={t("editProfile.bioPlaceholder")}
              autoCapitalize="sentences"
              multiline
              maxLength={BIO_MAX_LENGTH}
            />
            <ThemedText
              type="caption"
              tone="secondary"
              tabular
              style={styles.counter}
            >
              {form.bio.length}/{BIO_MAX_LENGTH}
            </ThemedText>
          </View>
        </ScrollView>

        <Button
          label={t("editProfile.save")}
          onPress={save}
          loading={update.isPending}
          disabled={!dirty || userNameInvalid}
        />
      </KeyboardAvoidingView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader
        title={t("editProfile.title")}
        size="headline"
        onBack={() => router.back()}
      />
      {renderBody()}
    </ScreenContainer>
  );
};

export default EditProfileScreen;
