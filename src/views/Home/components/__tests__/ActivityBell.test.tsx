import { fireEvent, render, screen } from "@testing-library/react-native";

import { useUnreadActivityCount } from "@/hooks/api/activity";
import ActivityBell from "../ActivityBell";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/api/activity", () => ({ useUnreadActivityCount: jest.fn() }));

const refetch = jest.fn();

const unread = (count: number | undefined) =>
  (useUnreadActivityCount as jest.Mock).mockReturnValue({ data: count, refetch });

beforeEach(() => {
  mockPush.mockReset();
  refetch.mockReset();
});

// S4, S7: a bell with the unread count in the Home header opens the inbox.
describe("ActivityBell", () => {
  it("without unread items is a plain bell", async () => {
    unread(0);
    await render(<ActivityBell />);
    expect(screen.getByRole("button", { name: "Actividad" })).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("shows how many are unread", async () => {
    unread(3);
    await render(<ActivityBell />);
    expect(screen.getByRole("button", { name: "Actividad, 3 novedades sin leer" })).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("says one in the singular and caps a long count", async () => {
    unread(1);
    const { rerender } = await render(<ActivityBell />);
    expect(screen.getByRole("button", { name: "Actividad, 1 novedad sin leer" })).toBeTruthy();

    unread(12);
    await rerender(<ActivityBell />);
    expect(screen.getByText("9+")).toBeTruthy();
  });

  it("while the count loads is a plain bell", async () => {
    unread(undefined);
    await render(<ActivityBell />);
    expect(screen.getByRole("button", { name: "Actividad" })).toBeTruthy();
  });

  it("opens the Activity screen", async () => {
    unread(2);
    await render(<ActivityBell />);
    await fireEvent.press(screen.getByRole("button", { name: "Actividad, 2 novedades sin leer" }));
    expect(mockPush).toHaveBeenCalledWith("/activity");
  });

  // Polled every 60 s by the hook, and asked again whenever Home is focused.
  it("asks again when Home is focused", async () => {
    unread(0);
    await render(<ActivityBell />);
    expect(refetch).toHaveBeenCalledWith({ cancelRefetch: false });
  });
});
