/**
 * What the end-to-end script knows about the routine's exercise cards: how to read
 * them from an `uiautomator dump` and where to press and drop to move the first one
 * to the end. Kept apart from the script (which drives a device) so it can be tested.
 */

export type Card = {
  name: string;
  position: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/**
 * Width of the drag handle in dp. It mirrors DRAG_HANDLE_WIDTH in
 * src/views/RoutineDetails/components/DragHandle.tsx; a test keeps the two equal.
 */
export const DRAG_HANDLE_WIDTH_DP = 44;

/** What the app tells a screen reader about a card: "Name, exercise 2 of 3" / "Name, ejercicio 2 de 3". */
export const CARD_LABEL = /^(.*), (?:ejercicio|exercise) (\d+) (?:de|of) (\d+)$/;

const ATTRIBUTE = (node: string, name: string) =>
  new RegExp(`${name}="([^"]*)"`).exec(node)?.[1] ?? "";

const decode = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** The exercise cards in a dump of the screen, top to bottom. */
export function parseCards(xml: string): Card[] {
  return xml
    .split("<node ")
    .filter((node) => ATTRIBUTE(node, "resource-id") === "routine-exercise-title")
    .map((node) => {
      const label = decode(ATTRIBUTE(node, "content-desc"));
      const match = CARD_LABEL.exec(label);
      const bounds = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(ATTRIBUTE(node, "bounds"));
      if (!match || !bounds) throw new Error(`Unexpected card label: "${label}"`);
      const [left, top, right, bottom] = bounds.slice(1).map(Number);
      return { name: match[1], position: Number(match[2]), left, top, right, bottom };
    })
    .sort((a, b) => a.top - b.top);
}

/**
 * Where to press and where to let go to drag the first card past the last one.
 *
 * The press is on the handle: the strip to the left of the card's text, as wide as
 * `DRAG_HANDLE_WIDTH_DP`, at the card's vertical middle. The drop is a little past
 * the middle of the last card, which is where the first one takes its place. Cards
 * are as tall as their names are long, so the target comes from the last card itself.
 */
export function dragFromHandle(cards: Card[], pixelsPerDp: number) {
  const first = cards[0];
  const last = cards[cards.length - 1];
  const x = Math.round(first.left - (DRAG_HANDLE_WIDTH_DP / 2) * pixelsPerDp);
  const middle = (card: Card) => (card.top + card.bottom) / 2;

  return {
    fromX: x,
    fromY: Math.round(middle(first)),
    toX: x,
    toY: Math.round(middle(last) + 0.3 * (last.bottom - last.top)),
  };
}
