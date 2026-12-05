/**
 * An outside event is a row in the deck. `perDay` is the chance, in [0, 1], that the event lands
 * on any one game day. Which days it lands on comes from the seed alone (see `systems/deck.ts`),
 * so a seed deals the same deck whatever the player builds. A row has no effect of its own yet;
 * effects come with the bullets that make outside events open incidents.
 */
export interface OutsideRow {
  readonly kind: string;
  readonly perDay: number;
}
