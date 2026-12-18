import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useResetPassword, useSession } from "@/hooks/api/auth";
import { leaveRecovery, startRecoverySession, type RecoveryAccount } from "@/hooks/api/auth/queries";
import { useT, type TranslationKey } from "@/i18n";
import { authErrorKey } from "@/lib/authErrors";
import { useToast } from "@/providers/ToastProvider";

import { validators } from "./validators";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
  form: { gap: Spacing.comfy },
} as const;

type LinkState = "checking" | "ready" | "invalid";

/**
 * Where the link of the reset email opens the app (/reset-password): checks the
 * link, asks for the new password, saves it and only then enters the app with the
 * link's session. Until then the session of the app is untouched, so cancelling or
 * leaving the screen keeps whoever was signed in (or nobody). The link's tokens
 * live only in this screen's state.
 */
export function ResetPasswordView() {
  const { t } = useT();
  const toast = useToast();
  const { session } = useSession();
  // The link that opened the app, or the latest one if it was already open
  // (useURL would miss a link that arrived before this screen mounted).
  const url = Linking.useLinkingURL();
  // What the latest link gave; a new link is "checking" until its own answer arrives.
  // `account` is the link's account, as the server told: a link of someone
  // else's account must be noticed before choosing a password for it.
  const [result, setResult] = useState<{
    url: string;
    state: Exclude<LinkState, "checking">;
    account?: RecoveryAccount;
  } | null>(null);
  const account = result?.url === url ? result.account : undefined;
  const linkState: LinkState = result && result.url === url ? result.state : "checking";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{ password?: TranslationKey; confirm?: TranslationKey }>({});
  const { mutate: resetPassword, isPending, error } = useResetPassword();
  // Set once the password is saved, so leaving for the app does not undo its session.
  const saved = useRef(false);

  useEffect(() => {
    if (!url) return;
    let current = true;
    startRecoverySession(url).then(
      (linked) => {
        if (current) setResult({ url, state: "ready", account: linked });
        // A PKCE link already signed in: if it is no longer shown, undo that.
        else leaveRecovery(linked).catch(() => {});
      },
      () => current && setResult({ url, state: "invalid" })
    );
    return () => {
      current = false;
    };
  }, [url]);

  // Leaving without saving: only a PKCE link has something to undo (`leaveRecovery`).
  useEffect(() => {
    if (!account) return;
    return () => {
      if (!saved.current) leaveRecovery(account).catch(() => {});
    };
  }, [account]);

  // Goes back without touching the session; a PKCE link's is undone on leaving.
  function handleCancel() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    const undone = account?.pkce && account.pkce.previousUserId !== account.userId;
    router.replace(session && !undone ? "/(tabs)" : "/login");
  }

  function handleSubmit() {
    const values = { email: "", password, confirmPassword };
    const next = {
      password: validators.password(values),
      confirm: validators.confirmPassword(values),
    };
    setErrors(next);
    if (next.password || next.confirm) return;

    if (!account) return;
    resetPassword(
      { tokens: account.tokens, password },
      {
        onSuccess: ({ signedIn }) => {
          saved.current = true;
          toast.show(t("auth.reset.saved"), { tone: "success" });
          // The password is saved even if entering failed: the person logs in with it.
          router.replace(signedIn ? "/(tabs)" : "/login");
        },
      }
    );
  }

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("auth.reset.title")} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {linkState === "checking" && url !== null && (
            <View accessible accessibilityLabel={t("auth.reset.checking")}>
              <ActivityIndicator />
            </View>
          )}

          {(linkState === "invalid" || url === null) && (
            <>
              <ThemedText accessibilityRole="alert">{t("auth.reset.invalidLink")}</ThemedText>
              <Button
                label={t("auth.reset.requestNew")}
                variant="secondary"
                onPress={() => router.replace("/forgot-password")}
              />
            </>
          )}

          {linkState === "ready" && (
            <>
              {account?.email && (
                <ThemedText accessibilityRole="header">
                  {t("auth.reset.forAccount", { email: account.email })}
                </ThemedText>
              )}
              <ThemedText tone="secondary">{t("auth.reset.subtitle")}</ThemedText>
              <View style={styles.form}>
                <TextField
                  testID="reset-password"
                  label={t("auth.reset.password")}
                  icon="lock-outline"
                  defaultValue={password}
                  onChangeText={setPassword}
                  placeholder={t("auth.register.passwordPlaceholder")}
                  secureEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  error={errors.password && t(errors.password)}
                />
                <TextField
                  testID="reset-confirm"
                  label={t("auth.reset.confirm")}
                  icon="shield-check-outline"
                  defaultValue={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t("auth.register.confirmPasswordPlaceholder")}
                  secureEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  error={errors.confirm && t(errors.confirm)}
                />
              </View>
              {error && (
                <ThemedText type="label" tone="danger" accessibilityRole="alert">
                  {t(authErrorKey(error))}
                </ThemedText>
              )}
              <Button
                label={t("auth.reset.submit")}
                onPress={handleSubmit}
                loading={isPending}
                disabled={!password || !confirmPassword}
              />
            </>
          )}

          <Button label={t("common.cancel")} variant="ghost" onPress={handleCancel} />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}
