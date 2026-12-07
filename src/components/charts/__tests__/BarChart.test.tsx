import { fireEvent, render, screen } from "@testing-library/react-native";

import BarChart, { type BarChartBar } from "../BarChart";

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

const bars: BarChartBar[] = [
  { value: 2, label: "Semana del 9 nov: 2 entrenamientos" },
  { value: 0, label: "Semana del 16 nov: 0 entrenamientos" },
  { value: 3, label: "Semana del 23 nov: 3 entrenamientos" },
];

const setup = async (props: Partial<React.ComponentProps<typeof BarChart>> = {}) => {
  const onSelect = jest.fn();
  const view = await render(
    <BarChart bars={bars} selectedIndex={2} onSelect={onSelect} accessibilityLabel="Entrenos por semana" {...props} />
  );
  return { ...view, onSelect };
};

const measure = () =>
  fireEvent(screen.getByLabelText("Entrenos por semana"), "layout", {
    nativeEvent: { layout: { width: 300, height: 120, x: 0, y: 0 } },
  });

describe("BarChart", () => {
  it("has a button per bar that says what that bar is", async () => {
    await setup();

    bars.forEach((bar) => expect(screen.getByRole("button", { name: bar.label })).toBeTruthy());
  });

  it("selects the bar that is pressed, even an empty one", async () => {
    const { onSelect } = await setup();

    await fireEvent.press(screen.getByRole("button", { name: bars[1].label }));

    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("tells a screen reader which bar is selected", async () => {
    await setup({ selectedIndex: 0 });

    expect(screen.getByRole("button", { name: bars[0].label, selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: bars[2].label, selected: false })).toBeTruthy();
  });

  it("draws a bar for every week, empty weeks included, once it knows its width", async () => {
    await setup();
    await measure();

    expect(screen.getAllByTestId("chart-bar")).toHaveLength(3);
  });

  it("draws nothing until it knows how wide it is", async () => {
    await setup();

    expect(screen.queryAllByTestId("chart-bar")).toHaveLength(0);
  });

  it("copes with no bars at all", async () => {
    await setup({ bars: [], selectedIndex: null });
    await measure();

    expect(screen.queryAllByTestId("chart-bar")).toHaveLength(0);
  });
});
