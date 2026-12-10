import { getCalendars } from "expo-localization";

import { deviceTimeZone } from "../timeZone";

jest.mock("expo-localization", () => ({ getCalendars: jest.fn() }));

const calendars = getCalendars as jest.Mock;

describe("deviceTimeZone", () => {
  it("is the time zone of the phone's calendar", () => {
    calendars.mockReturnValue([{ timeZone: "Europe/Madrid" }]);

    expect(deviceTimeZone()).toBe("Europe/Madrid");
  });

  it("falls back to the time zone of the JavaScript engine when the phone gives none", () => {
    calendars.mockReturnValue([{ timeZone: null }]);

    expect(deviceTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("falls back the same way when the phone has no calendar", () => {
    calendars.mockReturnValue([]);

    expect(deviceTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
