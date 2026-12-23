import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";

import { getRoutines, type Routine } from "@/hooks/api/routines/queries";
import { getSplits, type Split } from "@/hooks/api/splits/queries";
import { useActiveWorkout, useLastWorkouts } from "@/hooks/api/workouts";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import HomeScreen from "..";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
// The preferences provider reads the device storage, which does not exist under Jest.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

// The routines and splits go through the real hooks; only the server is replaced.
jest.mock("@/hooks/api/routines/queries", () => ({ getRoutines: jest.fn() }));
jest.mock("@/hooks/api/splits/queries", () => ({ getSplits: jest.fn() }));
jest.mock("@/hooks/api/workouts", () => ({
  useActiveWorkout: jest.fn(),
  useLastWorkouts: jest.fn(),
}));
jest.mock("@/hooks/useStartRoutineWorkout", () => ({ useStartRoutineWorkout: jest.fn() }));

// The parts of Home outside the routines list have their own tests.
jest.mock("@/views/Splits/SplitSwitcher", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/ui/ActiveWorkoutBanner", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/ActivityBell", () => ({ __esModule: true, default: () => null }));
// Reanimated needs a native runtime; the screen only needs the placeholder to exist.
jest.mock("@/components/ui/Skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View /> };
});

const split: Split = { id: "s1", name: "PPL", is_active: true } as Split;
const routines = [
  { id: "r1", name: "Empuje", color: "#C8FF00", quantity: 2, tags: [], split_id: "s1" },
  { id: "r2", name: "Pierna", color: "#00C8FF", quantity: 4, tags: [], split_id: "s1" },
] as unknown as Routine[];

let client: QueryClient;

const renderHome = async () =>
  render(
    <QueryClientProvider client={client}>
      <HomeScreen />
    </QueryClientProvider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null, isLoading: false });
  (useLastWorkouts as jest.Mock).mockReturnValue({ data: [], isLoading: false });
  (useStartRoutineWorkout as jest.Mock).mockReturnValue({
    start: jest.fn(),
    isStarting: false,
    activeRoutineId: null,
  });
  (getSplits as jest.Mock).mockResolvedValue([split]);
  (getRoutines as jest.Mock).mockResolvedValue(routines);
});

afterEach(() => {
  client.clear();
  onlineManager.setOnline(true);
});

describe("HomeScreen offline (S3)", () => {
  it("shows the routines it last saw", async () => {
    client.setQueryData(["splits"], [split]);
    client.setQueryData(["routines", "es"], routines);
    onlineManager.setOnline(false);

    await renderHome();

    // Also suggested for today, so it shows twice.
    expect(await screen.findAllByText("Empuje")).toHaveLength(2);
    expect(screen.getByText("Pierna")).toBeTruthy();
    expect(screen.queryByText("Sin conexión")).toBeNull();
  });

  it("with nothing saved, says there is no connection instead of an empty split", async () => {
    onlineManager.setOnline(false);

    await renderHome();

    expect(await screen.findByText("Sin conexión")).toBeTruthy();
    expect(screen.getByText("Conéctate para ver tus rutinas")).toBeTruthy();
    expect(screen.queryByText("Este split aún no tiene rutinas")).toBeNull();
    expect(screen.queryByText("Crear tu primera rutina")).toBeNull();
    expect(getRoutines).not.toHaveBeenCalled();
    expect(getSplits).not.toHaveBeenCalled();
  });

  it("shows the routines once the connection comes back", async () => {
    onlineManager.setOnline(false);
    await renderHome();
    expect(await screen.findByText("Sin conexión")).toBeTruthy();

    await act(async () => onlineManager.setOnline(true));

    expect(await screen.findByText("Pierna")).toBeTruthy();
    expect(screen.queryByText("Sin conexión")).toBeNull();
  });

  // Online, a split without routines still offers to create the first one.
  it("still says the split has no routines when it really has none", async () => {
    (getRoutines as jest.Mock).mockResolvedValue([]);

    await renderHome();

    expect(await screen.findByText("Este split aún no tiene rutinas")).toBeTruthy();
    expect(screen.getByText("Crear tu primera rutina")).toBeTruthy();
    expect(screen.queryByText("Sin conexión")).toBeNull();
  });
});
