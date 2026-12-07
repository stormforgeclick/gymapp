import { readFileSync } from "node:fs";
import { join } from "node:path";

import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import { translate } from "../../src/i18n/translate";
import { CARD_LABEL, DRAG_HANDLE_WIDTH_DP, dragFromHandle, parseCards } from "../e2e-cards";

const node = (attributes: Record<string, string>) =>
  `<node ${Object.entries(attributes)
    .map(([key, value]) => `${key}="${value}"`)
    .join(" ")} />`;

const card = (label: string, bounds: string) =>
  node({
    "resource-id": "routine-exercise-title",
    "content-desc": label,
    bounds,
  });

const dump = (...nodes: string[]) => `<?xml version='1.0'?><hierarchy>${nodes.join("")}</hierarchy>`;

describe("parseCards", () => {
  it("reads each exercise card with its name, position and bounds", () => {
    const cards = parseCards(
      dump(card("Remo, ejercicio 1 de 2", "[100,300][1000,520]"), card("Curl, ejercicio 2 de 2", "[100,560][1000,700]"))
    );

    expect(cards).toEqual([
      { name: "Remo", position: 1, left: 100, top: 300, right: 1000, bottom: 520 },
      { name: "Curl", position: 2, left: 100, top: 560, right: 1000, bottom: 700 },
    ]);
  });

  it("lists them top to bottom whatever order the dump has them in", () => {
    const cards = parseCards(
      dump(card("Curl, ejercicio 2 de 2", "[100,560][1000,700]"), card("Remo, ejercicio 1 de 2", "[100,300][1000,520]"))
    );

    expect(cards.map((c) => c.name)).toEqual(["Remo", "Curl"]);
  });

  it("understands the English label", () => {
    expect(parseCards(dump(card("Row, exercise 3 of 5", "[0,0][10,10]")))[0]).toMatchObject({
      name: "Row",
      position: 3,
    });
  });

  it("decodes the characters the dump escapes in a name", () => {
    const [first] = parseCards(dump(card("Curl &quot;EZ&quot; &amp; barra, ejercicio 1 de 1", "[0,0][10,10]")));

    expect(first.name).toBe('Curl "EZ" & barra');
  });

  it("keeps a name that has a comma in it", () => {
    const [first] = parseCards(dump(card("Sentado, flexión, ejercicio 1 de 1", "[0,0][10,10]")));

    expect(first.name).toBe("Sentado, flexión");
  });

  it("ignores everything that is not a card", () => {
    const cards = parseCards(
      dump(
        node({ "resource-id": "add-exercise-button", "content-desc": "Agregar ejercicio", bounds: "[0,0][5,5]" }),
        card("Remo, ejercicio 1 de 1", "[0,0][10,10]")
      )
    );

    expect(cards).toHaveLength(1);
  });

  it("refuses a card whose label it cannot read, instead of guessing an order", () => {
    expect(() => parseCards(dump(card("Remo", "[0,0][10,10]")))).toThrow('Unexpected card label: "Remo"');
  });
});

describe("the card label", () => {
  // The script reads what the app writes for a screen reader: if the app changes it, this fails.
  it.each([
    ["es", es],
    ["en", en],
  ] as const)("is the one the app writes in %s", (_language, dictionary) => {
    const label = translate(dictionary, "routineDetails.reorder.rowA11y", {
      name: "Remo inclinado",
      n: 2,
      total: 5,
    });

    expect(CARD_LABEL.exec(label)?.slice(1)).toEqual(["Remo inclinado", "2", "5"]);
  });
});

describe("dragFromHandle", () => {
  const first = { name: "A", position: 1, left: 142, top: 300, right: 1038, bottom: 520 };
  const middle = { name: "B", position: 2, left: 142, top: 560, right: 1038, bottom: 700 };
  const last = { name: "C", position: 3, left: 142, top: 740, right: 1038, bottom: 1040 };

  it("presses the handle, in the strip to the left of the first card, at its vertical middle", () => {
    // 420 dpi is 2.625 pixels per dp, so half the 44dp handle is 57.75 px.
    const { fromX, fromY } = dragFromHandle([first, middle, last], 2.625);

    expect(fromX).toBe(142 - 58);
    expect(fromY).toBe(410);
  });

  // Cards are as tall as their names are long: the spacing between the first two says nothing
  // about where the last one is.
  it("aims at the last card itself, however tall it is next to the first ones", () => {
    const short = { name: "A", position: 1, left: 142, top: 300, right: 1038, bottom: 340 };
    const alsoShort = { name: "B", position: 2, left: 142, top: 352, right: 1038, bottom: 392 };
    const tall = { name: "C", position: 3, left: 142, top: 404, right: 1038, bottom: 704 };

    // The middle of the tall card (554) plus 30% of its height (90).
    expect(dragFromHandle([short, alsoShort, tall], 2.625).toY).toBe(644);
  });

  it("drops it past the middle of the last card, which is where it changes places", () => {
    const { toX, toY } = dragFromHandle([first, middle, last], 2.625);

    expect(toX).toBe(142 - 58);
    // The middle of the last card (890) plus 30% of its height (300).
    expect(toY).toBe(980);
  });

  it("follows the screen density", () => {
    expect(dragFromHandle([first, middle, last], 1).fromX).toBe(142 - 22);
    expect(dragFromHandle([first, middle, last], 3).fromX).toBe(142 - 66);
  });
});

describe("the handle width the script assumes", () => {
  it("is the width the app draws", () => {
    const source = readFileSync(
      join(__dirname, "..", "..", "src", "views", "RoutineDetails", "components", "DragHandle.tsx"),
      "utf8"
    );

    expect(Number(/DRAG_HANDLE_WIDTH = (\d+);/.exec(source)?.[1])).toBe(DRAG_HANDLE_WIDTH_DP);
  });
});
