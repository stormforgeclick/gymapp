import { beginSignOut, cancelSignOut, takeSignOut } from "../session";

describe("sign-out intent", () => {
  afterEach(() => cancelSignOut());

  it("is not there unless the person signs out", () => {
    expect(takeSignOut()).toBe(false);
  });

  it("is taken once after the person signs out", () => {
    beginSignOut();

    expect(takeSignOut()).toBe(true);
    expect(takeSignOut()).toBe(false);
  });

  it("is gone when signing out did not happen", () => {
    beginSignOut();
    cancelSignOut();

    expect(takeSignOut()).toBe(false);
  });
});
