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
});
