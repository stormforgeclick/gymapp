import { fireEvent, render, screen } from "@testing-library/react-native";

import LineChart, { type LineChartPoint } from "../LineChart";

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

const LABEL = "1RM est. de Press banca: de 80 a 90 kg en 3 meses";

const points = (count: number): LineChartPoint[] =>
  Array.from({ length: count }, (_, index) => ({
    date: new Date(2026, 9, 1 + index),
    value: 80 + index,
  }));

const setup = async (props: Partial<React.ComponentProps<typeof LineChart>> = {}) => {
  const onSelect = jest.fn();
  const view = await render(
    <LineChart
      points={points(3)}
      selectedIndex={2}
      onSelect={onSelect}
      formatValue={(value) => `${value} kg`}
      formatDate={(date) => `${date.getDate()}/${date.getMonth() + 1}`}
      accessibilityLabel={LABEL}
      {...props}
    />
  );
  return { ...view, onSelect };
};

/** The chart draws once it knows its width, which a real screen reports after layout. */
const measure = (width = 300) =>
  fireEvent(screen.getByLabelText(LABEL), "layout", {
    nativeEvent: { layout: { width, height: 200, x: 0, y: 0 } },
  });

describe("LineChart", () => {
  it("tells a screen reader what the chart shows", async () => {
    await setup();

    expect(screen.getByLabelText(LABEL)).toBeTruthy();
  });

  it("marks every session when there are few", async () => {
    await setup();
    await measure();

    expect(screen.getAllByTestId("chart-point")).toHaveLength(3);
    expect(screen.getAllByTestId("chart-selected")).toHaveLength(1);
  });

  it("marks only the selected session when there are too many to tell apart", async () => {
    await setup({ points: points(40), selectedIndex: 39 });
    await measure();

    expect(screen.queryAllByTestId("chart-point")).toHaveLength(0);
    expect(screen.getAllByTestId("chart-selected")).toHaveLength(1);
  });

  it("draws nothing until it knows how wide it is", async () => {
    await setup();

    expect(screen.queryAllByTestId("chart-selected")).toHaveLength(0);
  });

  it("selects the session closest to where the finger touches", async () => {
    const { onSelect } = await setup();
    await measure();
    const surface = screen.getByTestId("chart-touch");

    await fireEvent(surface, "touchStart", { nativeEvent: { locationX: 0 } });
    await fireEvent(surface, "touchMove", { nativeEvent: { locationX: 150 } });
    await fireEvent(surface, "touchMove", { nativeEvent: { locationX: 299 } });

    expect(onSelect.mock.calls.map(([index]) => index)).toEqual([0, 1, 2]);
  });

  it("lets a screen reader move the selection one session at a time", async () => {
    const { onSelect } = await setup({ selectedIndex: 1 });
    const chart = screen.getByLabelText(LABEL);

    await fireEvent(chart, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    await fireEvent(chart, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });

    expect(onSelect.mock.calls.map(([index]) => index)).toEqual([2, 0]);
  });

  it("does not move past either end", async () => {
    const { onSelect } = await setup({ selectedIndex: 2 });
    await fireEvent(screen.getByLabelText(LABEL), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("copes with a single session", async () => {
    await setup({ points: points(1), selectedIndex: 0 });
    await measure();

    expect(screen.getAllByTestId("chart-selected")).toHaveLength(1);
  });
});
