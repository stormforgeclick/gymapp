import { fireEvent, render, screen } from "@testing-library/react-native";

import { useMyProfile, useUpdateProfile } from "@/hooks/api/profile";
import EditProfileScreen from "..";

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
jest.mock("expo-router", () => {
  const mockRouter = { back: jest.fn() };
  const mockNavigation = { addListener: jest.fn(() => () => {}), dispatch: jest.fn() };
  return { useRouter: () => mockRouter, useNavigation: () => mockNavigation };
});
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: jest.fn() }) }));
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: jest.fn() }) }));
jest.mock("@/hooks/api/profile", () => ({ useMyProfile: jest.fn(), useUpdateProfile: jest.fn() }));

const profile = {
  id: "u1",
  user_name: "ana_fit",
  first_name: "Ana",
  last_name: "García",
  bio: "Fuerza",
  avatar_url: null,
  profile_privacy: "public",
  rest_timer_seconds: 90,
};

const setup = async () => {
  const mutate = jest.fn();
  (useMyProfile as jest.Mock).mockReturnValue({ data: profile, isError: false, refetch: jest.fn() });
  (useUpdateProfile as jest.Mock).mockReturnValue({ mutate, isPending: false });
  await render(<EditProfileScreen />);
  return { mutate };
};

const firstName = () => screen.getByLabelText("Nombre");
const lastName = () => screen.getByLabelText("Apellido");
const userName = () => screen.getByLabelText("Usuario");
const bio = () => screen.getByLabelText("Bio");
const save = () => screen.getByRole("button", { name: "Guardar" });

// S3: free-text fields are uncontrolled (`defaultValue`), so typing in the middle
// of a word keeps the cursor in place; the form still follows what is typed.
describe("Edit profile, text fields", () => {
  it("starts each field from the saved profile without controlling it", async () => {
    await setup();

    const fields = [
      [firstName(), "Ana"],
      [lastName(), "García"],
      [userName(), "ana_fit"],
      [bio(), "Fuerza"],
    ] as const;
    for (const [field, saved] of fields) {
      expect(field.props.value).toBeUndefined();
      expect(field.props.defaultValue).toBe(saved);
      expect(field).toHaveDisplayValue(saved);
    }
  });

  it("saves what was typed and keeps the bio counter in step", async () => {
    const { mutate } = await setup();

    await fireEvent.changeText(firstName(), "Anabel");
    await fireEvent.changeText(lastName(), "Gómez");
    await fireEvent.changeText(bio(), "Fuerza y cardio");
    expect(screen.getByText("15/500")).toBeTruthy();
    await fireEvent.press(save());

    expect(mutate).toHaveBeenCalledWith(
      { first_name: "Anabel", last_name: "Gómez", user_name: "ana_fit", bio: "Fuerza y cardio" },
      expect.anything()
    );
  });

  it("does not rewrite the user name while it is typed", async () => {
    await setup();

    await fireEvent.changeText(userName(), "Ana Fit");

    expect(userName()).toHaveDisplayValue("Ana Fit");
    expect(userName().props.value).toBeUndefined();
  });

  it("cleans the user name when leaving the field, and shows the clean one", async () => {
    await setup();

    await fireEvent.changeText(userName(), "Ana.Fit 2");
    await fireEvent(userName(), "blur");

    expect(userName()).toHaveDisplayValue("anafit2");
    expect(screen.queryByText("Usa de 3 a 20 caracteres: letras minúsculas, números o guion bajo")).toBeNull();
  });

  it("cleans the user name before saving, even without leaving the field", async () => {
    const { mutate } = await setup();

    await fireEvent.changeText(userName(), "Ana_Fit 2");
    expect(save()).not.toBeDisabled();
    await fireEvent.press(save());

    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ user_name: "ana_fit2" }),
      expect.anything()
    );
    expect(userName()).toHaveDisplayValue("ana_fit2");
  });

  it("counts a user name that only differs in capitals as unchanged", async () => {
    await setup();

    await fireEvent.changeText(userName(), "Ana_Fit");

    expect(save()).toBeDisabled();
  });

  it("still refuses a user name that is too short once cleaned", async () => {
    const { mutate } = await setup();

    await fireEvent.changeText(userName(), "A!");
    await fireEvent(userName(), "blur");

    expect(userName()).toHaveDisplayValue("a");
    expect(
      screen.getByText("Usa de 3 a 20 caracteres: letras minúsculas, números o guion bajo")
    ).toBeTruthy();
    expect(save()).toBeDisabled();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("keeps the 20 character limit on the user name", async () => {
    await setup();

    expect(userName().props.maxLength).toBe(20);
  });
});
