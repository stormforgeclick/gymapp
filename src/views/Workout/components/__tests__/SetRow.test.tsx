import { render, screen, userEvent } from "@testing-library/react-native";

import { makeSet } from "@/test-utils/factories";
import SetRow from "../SetRow";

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

const setup = (props: Partial<React.ComponentProps<typeof SetRow>> = {}) =>
  render(
    <SetRow
      set={makeSet()}
      number={1}
      label="1"
      placeholderReps={null}
      previous={null}
      onChange={jest.fn()}
      {...props}
    />
  );

describe("SetRow", () => {
  it("shows the label it is given in the set column", async () => {
    await setup({ set: makeSet({ set_type: "warmup" }), label: "W" });

    expect(screen.getByText("W")).toBeTruthy();
  });

  it("turns a warm-up into a drop set when its type is pressed", async () => {
    const onChange = jest.fn();
    await setup({ set: makeSet({ set_type: "warmup" }), label: "W", onChange });

    await userEvent
      .setup()
      .press(screen.getByLabelText("Tipo de la serie 1: calentamiento"));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ set_type: "drop" });
  });

  it("turns a normal set into a warm-up when its type is pressed", async () => {
    const onChange = jest.fn();
    await setup({ set: makeSet({ set_type: "normal" }), onChange });

    await userEvent.setup().press(screen.getByLabelText("Tipo de la serie 1: normal"));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ set_type: "warmup" });
  });

  describe("last time", () => {
    const copyLabel = "Copiar la vez pasada en la serie 1: 80×8";

    it("shows what was done last time", async () => {
      await setup({ previous: { weight: 80, reps: 8 } });

      expect(screen.getByText("80×8")).toBeTruthy();
      expect(screen.getByRole("button", { name: copyLabel })).toBeTruthy();
    });

    it("copies only the weight and reps when pressed", async () => {
      const onChange = jest.fn();
      await setup({
        set: makeSet({ set_type: "drop", completed: false }),
        previous: { weight: 80, reps: 8 },
        onChange,
      });

      await userEvent.setup().press(screen.getByLabelText(copyLabel));

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith({ weight: 80, reps: 8 });
    });

    it("copies a last time without weight as no weight", async () => {
      const onChange = jest.fn();
      await setup({ previous: { weight: null, reps: 12 }, onChange });

      await userEvent
        .setup()
        .press(screen.getByLabelText("Copiar la vez pasada en la serie 1: ×12"));

      expect(onChange).toHaveBeenCalledWith({ weight: null, reps: 12 });
    });

    it("shows a dash and no button when there is nothing from last time", async () => {
      await setup({ previous: null });

      expect(screen.getByText("—")).toBeTruthy();
      expect(screen.getByLabelText("Serie 1: sin datos de la vez pasada")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /vez pasada/ })).toBeNull();
    });

    it("shows the copied values in the inputs once the set has them", async () => {
      const onChange = jest.fn();
      const previous = { weight: 80, reps: 8 };
      const { rerender } = await setup({ previous, onChange });

      await userEvent.setup().press(screen.getByLabelText(copyLabel));
      const patch = onChange.mock.calls[0][0];

      await rerender(
        <SetRow
          set={makeSet(patch)}
          number={1}
          label="1"
          placeholderReps={null}
          previous={previous}
          onChange={onChange}
        />
      );

      expect(screen.getByLabelText("Peso de la serie 1, en kilogramos")).toHaveDisplayValue("80");
      expect(screen.getByLabelText("Repeticiones de la serie 1")).toHaveDisplayValue("8");
    });
  });
});
