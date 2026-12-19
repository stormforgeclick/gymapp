import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";

import { useRoutines } from "@/hooks/api/routines";
import { useActiveWorkout } from "@/hooks/api/workouts";
import { useRestTimer } from "@/hooks/useRestTimer";
import { RestTimerProvider } from "@/providers/RestTimerProvider";
import ActiveWorkoutBanner from "../ActiveWorkoutBanner";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/hooks/api/profile", () => ({
  useMyProfile: () => ({ data: { rest_timer_seconds: 90 } }),
}));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({ useActiveWorkout: jest.fn() }));
jest.mock("@/lib/restNotifications", () => ({
  scheduleRestNotification: jest.fn(() => Promise.resolve("notif-1")),
  cancelRestNotification: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm", Virtual_Key: "virtual-key" },
}));

/** Stands in for the workout screen, which starts and skips the rest of its workout. */
const RestControls = ({ workoutId }: { workoutId: string }) => {
  const timer = useRestTimer({ workoutId });
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => timer.start(72)}>
        <Text>empezar descanso</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={timer.skip}>
        <Text>omitir descanso</Text>
      </Pressable>
    </>
  );
};

const setup = async (restOf = "w1") => {
  await render(
    <RestTimerProvider>
      <RestControls workoutId={restOf} />
      <ActiveWorkoutBanner />
    </RestTimerProvider>
  );
  await act(async () => {});
};

const startRest = () => fireEvent.press(screen.getByText("empezar descanso"));

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (useActiveWorkout as jest.Mock).mockReturnValue({
    data: { id: "w1", routine_id: "r1", started_at: "2026-12-13T11:30:00.000Z" },
  });
  (useRoutines as jest.Mock).mockReturnValue({ data: [{ id: "r1", name: "Pecho", color: null }] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("ActiveWorkoutBanner", () => {
  it("looks as always when no rest is running, and opens the workout", async () => {
    await setup();

    expect(screen.getByText("Entrenamiento en progreso")).toBeTruthy();
    expect(screen.getByText("Pecho")).toBeTruthy();
    expect(screen.queryByText(/^Descanso/)).toBeNull();

    await fireEvent.press(
      screen.getByRole("button", { name: "Entrenamiento en progreso. Pecho. Continuar" })
    );
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/workout/[id]", params: { id: "w1" } });
  });

  it("shows the rest left while it runs, every second, and still opens the workout", async () => {
    await setup();
    await startRest();

    expect(screen.getByText("Descanso 1:12")).toBeTruthy();
    expect(screen.queryByText("Entrenamiento en progreso")).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(screen.getByText("Descanso 1:11")).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("button", {
        name: "Entrenamiento en progreso. Descanso 1:11. Pecho. Continuar",
      })
    );
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/workout/[id]", params: { id: "w1" } });
  });

  it("goes back to how it looks once the rest is skipped or over", async () => {
    await setup();
    await startRest();
    await fireEvent.press(screen.getByText("omitir descanso"));
    expect(screen.getByText("Entrenamiento en progreso")).toBeTruthy();
    expect(screen.queryByText(/^Descanso/)).toBeNull();

    await startRest();
    await act(async () => {
      jest.advanceTimersByTime(72_000);
    });
    expect(screen.getByText("Entrenamiento en progreso")).toBeTruthy();
    expect(screen.queryByText(/^Descanso/)).toBeNull();
  });

  it("does not show the rest of a workout that is not the active one", async () => {
    await setup("w-old");
    await startRest();

    expect(screen.getByText("Entrenamiento en progreso")).toBeTruthy();
    expect(screen.queryByText(/^Descanso/)).toBeNull();
  });

  it("renders as always outside the rest timer provider", async () => {
    await render(<ActiveWorkoutBanner />);
    expect(screen.getByText("Entrenamiento en progreso")).toBeTruthy();
  });
});
