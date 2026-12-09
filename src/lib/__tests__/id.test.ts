import * as Crypto from "expo-crypto";

import { newId } from "../id";

jest.mock("expo-crypto", () => ({ randomUUID: jest.fn(() => "0b5a2e4c-1111-4222-8333-944455556666") }));

describe("newId", () => {
  it("answers a random UUID made on the phone", () => {
    expect(newId()).toBe("0b5a2e4c-1111-4222-8333-944455556666");
    expect(Crypto.randomUUID).toHaveBeenCalledTimes(1);
  });
});
