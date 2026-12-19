import {
  BarlowCondensed_700Bold,
  BarlowCondensed_900Black,
} from "@expo-google-fonts/barlow-condensed";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  type ErrorBoundaryProps,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";

import ErrorFallback from "@/components/ui/ErrorFallback";
import { Colors } from "@/constants/theme";
import { setupOnlineManager } from "@/lib/online";
import { devConsoleReporter, setErrorReporter } from "@/lib/report";
import { initSentry } from "@/lib/sentry";
import { AccentProvider } from "@/providers/AccentProvider";
import { AuthProvider } from "@/providers/AuthProvider";
import { DialogProvider } from "@/providers/DialogProvider";
import { PreferencesProvider, usePreferences } from "@/providers/PreferencesProvider";
import { QueryProvider } from "@/providers/QueryProvider";
import { RestTimerProvider } from "@/providers/RestTimerProvider";
import { SplitEditingProvider } from "@/providers/SplitEditingProvider";
import { ToastProvider } from "@/providers/ToastProvider";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

SplashScreen.preventAutoHideAsync();

// Development prints errors to the console; a build with a Sentry DSN sends them there.
if (__DEV__) setErrorReporter(devConsoleReporter);
initSentry();
// Offline, React Query waits for the connection instead of failing.
setupOnlineManager();

const navigationThemes = {
  dark: {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: Colors.dark.background,
      card: Colors.dark.surface,
      text: Colors.dark.text,
      border: Colors.dark.border,
      primary: Colors.dark.primary,
    },
  },
  light: {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: Colors.light.background,
      card: Colors.light.surface,
      text: Colors.light.text,
      border: Colors.light.border,
      primary: Colors.light.accentText,
    },
  },
};

/** Expo Router draws this when a screen throws while rendering. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <ErrorFallback {...props} />;
}

export default function RootLayout() {
  return (
    <PreferencesProvider>
      <AppShell />
    </PreferencesProvider>
  );
}

function AppShell() {
  const colorScheme = useColorScheme();
  const { isLoaded: preferencesLoaded } = usePreferences();

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    BarlowCondensed_700Bold,
    BarlowCondensed_900Black,
  });

  // The saved theme is applied once loaded, so the splash waits for it to
  // avoid a flash of the wrong one.
  const ready = fontsLoaded && preferencesLoaded;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider
        value={colorScheme === "dark" ? navigationThemes.dark : navigationThemes.light}
      >
        <StatusBar style="auto" />

        <QueryProvider>
          <AuthProvider>
            <AccentProvider>
              {/* Above the navigator, so the rest between sets outlives the workout screen. */}
              <RestTimerProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <BottomSheetModalProvider>
                    <ToastProvider>
                      <SplitEditingProvider>
                        <DialogProvider>
                          <Stack screenOptions={{ headerShown: false }}>
                            <Stack.Screen name="index" />
                            <Stack.Screen name="login" />
                            <Stack.Screen name="register" />
                            <Stack.Screen name="forgot-password" />
                            <Stack.Screen name="reset-password" />
                            <Stack.Screen name="(tabs)" />
                            <Stack.Screen name="settings" />
                            <Stack.Screen name="change-password" />
                            <Stack.Screen name="delete-account" />
                            <Stack.Screen name="edit-profile" />
                            <Stack.Screen name="user/[id]" />
                            <Stack.Screen name="shared-routine/[id]" />
                            <Stack.Screen name="exercises/index" />
                            <Stack.Screen name="exercises/[id]" />
                            <Stack.Screen name="routine/[id]" options={{ headerShown: false }} />
                            <Stack.Screen name="workout/[id]" />
                            <Stack.Screen name="workout-summary/[id]" />
                            <Stack.Screen name="history/index" />
                            <Stack.Screen name="history/[id]" />
                            <Stack.Screen name="activity" />
                          </Stack>
                        </DialogProvider>
                      </SplitEditingProvider>
                    </ToastProvider>
                  </BottomSheetModalProvider>
                </GestureHandlerRootView>
              </RestTimerProvider>
            </AccentProvider>
          </AuthProvider>
        </QueryProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
