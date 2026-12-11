import { render, screen } from "@testing-library/react-native";

import SetsReadList from "../SetsReadList";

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

const sets = [
  { id: "a", position: 1, min_reps: 8, max_reps: 12, weight: 60 },
  { id: "b", position: 2, min_reps: 10, max_reps: 10, weight: null },
];

describe("SetsReadList", () => {
  it("writes a rep range with an en dash, on screen and for screen readers", async () => {
    await render(<SetsReadList sets={sets} />);

    expect(screen.getByText("8–12 reps")).toBeTruthy();
    expect(screen.queryByText("8-12 reps")).toBeNull();
    expect(screen.getByLabelText("Serie 1, 8–12 repeticiones, 60 kg")).toBeTruthy();
  });

  it("keeps a fixed count as a single number", async () => {
    await render(<SetsReadList sets={sets} />);

    expect(screen.getByText("10 reps")).toBeTruthy();
    expect(screen.getByLabelText("Serie 2, 10 repeticiones")).toBeTruthy();
  });
});
