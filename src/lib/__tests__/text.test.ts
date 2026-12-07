import { capitalize, getInitials, matchesSearch } from "../text";

describe("matchesSearch", () => {
  it("finds text that contains what was typed", () => {
    expect(matchesSearch("Press de banca", "banca")).toBe(true);
    expect(matchesSearch("Press de banca", "tijera")).toBe(false);
  });

  it("ignores capital letters", () => {
    expect(matchesSearch("Press de banca", "PRESS")).toBe(true);
    expect(matchesSearch("press de banca", "Banca")).toBe(true);
  });

  it("ignores accents on either side", () => {
    expect(matchesSearch("Extensión de tríceps", "triceps")).toBe(true);
    expect(matchesSearch("Triceps", "tríceps")).toBe(true);
  });

  it("keeps ñ as its own letter", () => {
    expect(matchesSearch("Pino", "piño")).toBe(false);
    expect(matchesSearch("Piño", "piño")).toBe(true);
  });

  it("ignores spaces around what was typed", () => {
    expect(matchesSearch("Press de banca", "  banca ")).toBe(true);
  });

  it("matches everything while nothing is typed", () => {
    expect(matchesSearch("Press de banca", "")).toBe(true);
    expect(matchesSearch("Press de banca", "   ")).toBe(true);
  });
});

describe("capitalize", () => {
  it("uppercases the first letter", () => {
    expect(capitalize("press de banca")).toBe("Press de banca");
  });

  it("leaves the rest of the text as it is", () => {
    expect(capitalize("hOLA Mundo")).toBe("HOLA Mundo");
  });

  it("handles accented letters", () => {
    expect(capitalize("ñandú")).toBe("Ñandú");
  });

  it("returns an empty string as it is", () => {
    expect(capitalize("")).toBe("");
  });
});

describe("getInitials", () => {
  it("takes the first letter of up to two words", () => {
    expect(getInitials("ana lopez")).toBe("AL");
  });

  it("stops at two letters however many words there are", () => {
    expect(getInitials("ana maria lopez")).toBe("AM");
  });

  it("drops the @ of a user name", () => {
    expect(getInitials("@ana")).toBe("A");
  });

  it("ignores extra whitespace", () => {
    expect(getInitials("  ana    lopez  ")).toBe("AL");
  });

  it("returns an empty string for an empty name", () => {
    expect(getInitials("")).toBe("");
    expect(getInitials("   ")).toBe("");
  });
});
