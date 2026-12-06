/**
 * The words of a refusal. A reason is one lowercase clause. The engine gives most of them; the few
 * the page gives itself are here. A note beside a control says the reason in a sentence.
 */

/** Why the board will not put a tile where another tile already is. */
export const TAKEN = 'another tile already covers that place';

/** Why a funding amount is held back, when the engine would take it: the balance and the grid it is funded on. */
export const FUNDING = {
  unaffordable: (step: number) => `the balance does not cover one step of ${step} tokens`,
  belowStep: (step: number) => `the amount is under one step of ${step} tokens`,
} as const;

/** A reason as a sentence of its own, led by what was refused. */
export function refusedSentence(what: string, reason: string): string {
  return `${what}: ${reason}.`;
}
