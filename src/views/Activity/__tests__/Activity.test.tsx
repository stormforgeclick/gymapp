import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useActivity, useMarkActivityRead } from "@/hooks/api/activity";
import type { ActivityItem } from "@/hooks/api/activity/queries";
import ActivityScreen from "..";
import { timeAgo } from "../utils/timeAgo";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: mockPush, back: mockBack }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
// Reanimated needs a native runtime; the screen only needs the placeholder to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});
jest.mock("@/hooks/api/activity", () => ({
  useActivity: jest.fn(),
  useMarkActivityRead: jest.fn(),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const NOW = Date.parse("2026-12-22T12:00:00Z");

const item = (overrides: Partial<ActivityItem> = {}): ActivityItem => ({
  id: "a1",
  kind: "split_updated",
  actor_id: "u-juan",
  actor_user_name: "juan",
  actor_first_name: "Juan",
  actor_last_name: null,
  actor_avatar_url: null,
  split_id: "s1",
  split_name: "PPL",
  routine_ids: ["r1"],
  routine_names: ["Push"],
  created_at: new Date(NOW - 5 * 60_000).toISOString(),
  read_at: null,
  ...overrides,
});

const markRead = jest.fn();
const refetch = jest.fn();

const activity = (state: Partial<ReturnType<typeof useActivity>>) =>
  (useActivity as jest.Mock).mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch,
    ...state,
  });

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ActivityScreen />
    </SafeAreaProvider>
  );

beforeEach(() => {
  jest.spyOn(Date, "now").mockReturnValue(NOW);
  mockPush.mockReset();
  mockBack.mockReset();
  markRead.mockReset();
  refetch.mockReset();
  (useMarkActivityRead as jest.Mock).mockReturnValue({ mutate: markRead });
});

afterEach(() => jest.restoreAllMocks());

// S4, S7: the inbox lists who updated which split, its routines and when.
describe("ActivityScreen", () => {
  it("lists each update with the author, the split, its routines and how long ago", async () => {
    activity({
      data: [
        item(),
        item({
          id: "a2",
          actor_id: "u-ana",
          actor_user_name: null,
          actor_first_name: "Ana",
          split_name: "Torso",
          routine_ids: ["r2", "r3"],
          routine_names: ["Torso A", "Torso B"],
          created_at: new Date(NOW - 3 * 86_400_000).toISOString(),
          read_at: new Date(NOW).toISOString(),
        }),
      ],
    });
    await setup();

    expect(screen.getByText("@juan actualizó su split PPL")).toBeTruthy();
    expect(screen.getByText("Push · hace 5 min")).toBeTruthy();
    expect(screen.getByText("Ana actualizó su split Torso")).toBeTruthy();
    expect(screen.getByText("Torso A, Torso B · hace 3 días")).toBeTruthy();
    // Only the unread one is marked as new.
    expect(screen.getAllByText("Sin leer")).toHaveLength(1);
  });

  // S7: opening the inbox marks its items read.
  it("marks the unread items read once they are shown", async () => {
    activity({ data: [item(), item({ id: "a2", read_at: new Date(NOW).toISOString() })] });
    const { rerender } = await setup();

    expect(markRead).toHaveBeenCalledWith(["a1"]);
    await rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <ActivityScreen />
      </SafeAreaProvider>
    );
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  it("marks nothing when everything is read", async () => {
    activity({ data: [item({ read_at: new Date(NOW).toISOString() })] });
    await setup();
    expect(markRead).not.toHaveBeenCalled();
  });

  // S7: tapping opens the author's routine, or their profile with the split.
  it("opens the shared routine when one routine changed", async () => {
    activity({ data: [item()] });
    await setup();
    await fireEvent.press(screen.getByText("@juan actualizó su split PPL"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/shared-routine/[id]", params: { id: "r1" } });
  });

  it("opens the author's profile when several or no routines changed", async () => {
    activity({
      data: [
        item({ routine_ids: ["r1", "r2"], routine_names: ["Push", "Pull"] }),
        item({ id: "a2", split_name: "Torso", routine_ids: [], routine_names: [] }),
      ],
    });
    await setup();
    await fireEvent.press(screen.getByText("@juan actualizó su split PPL"));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/user/[id]", params: { id: "u-juan" } });

    expect(screen.getByText("hace 5 min")).toBeTruthy();
    await fireEvent.press(screen.getByText("@juan actualizó su split Torso"));
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it("says when there is nothing yet", async () => {
    activity({ data: [] });
    await setup();
    expect(screen.getByText("Aún no hay novedades")).toBeTruthy();
  });

  it("offers to retry when it can't load", async () => {
    activity({ isError: true });
    await setup();
    expect(screen.getByText("No pudimos cargar tu actividad")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("goes back", async () => {
    activity({ isLoading: true });
    await setup();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockBack).toHaveBeenCalled();
  });

  it("asks again when focused", async () => {
    activity({ data: [] });
    await setup();
    expect(refetch).toHaveBeenCalledWith({ cancelRefetch: false });
  });
});

describe("timeAgo", () => {
  const t = (key: string, params?: Record<string, string | number>) =>
    `${key}${params ? `:${params.count}` : ""}`;
  const ago = (ms: number) => timeAgo(t, new Date(NOW - ms).toISOString(), NOW);

  it("counts minutes, hours and days", () => {
    expect(ago(30_000)).toBe("activity.time.now");
    expect(ago(-60_000)).toBe("activity.time.now");
    expect(ago(60_000)).toBe("activity.time.minutes:1");
    expect(ago(59 * 60_000)).toBe("activity.time.minutes:59");
    expect(ago(60 * 60_000)).toBe("activity.time.hours:1");
    expect(ago(23 * 3_600_000)).toBe("activity.time.hours:23");
    expect(ago(24 * 3_600_000)).toBe("activity.time.days:1");
    expect(ago(40 * 86_400_000)).toBe("activity.time.days:40");
  });
});
