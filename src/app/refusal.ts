/**
 * The words of a refusal. A reason is one lowercase clause. The engine gives most of them; the few
 * the page gives itself are here. A note beside a control says the reason in a sentence.
 */

/** Why the board will not put a tile where another tile already is. */
export const TAKEN = 'another tile already covers that place';

/** Why the board will not put a tile so near another that the two would touch. */
export const CLOSE = 'another tile is too close';

/** Why the board will not put a tile where the edge of what the canvas shows pulls it in, nearer another tile than the room a tile keeps. */
export const EDGE = "no room between another tile and the board's edge";

/**
 * Why a drag or an arrow key moves a tile nowhere: the room it keeps past its body would cross the edge of what the canvas
 * shows, or the drag ended on the tile's own place.
 */
export const STAYED = { edge: "no room at the board's edge", same: 'the drag ended where the tile already stands' } as const;

/** Why a wire pulled from a port and let go away from every port and tile is not drawn. */
export const NO_PORT = 'the wire ended on no port';

/** Why a zoom key moves nothing: the view is at its closest, or board text is at its least size on screen. */
export const ZOOM = { closest: 'the board is as close as it gets', smallest: 'board text is already at its smallest size' } as const;

/** Why a wire let go on a port that faces the same way as the one it came from is not drawn, by that port's way. */
export const SAME_WAY = { out: 'both ports are outputs', in: 'both ports are inputs' } as const;

/** Why a funding amount is held back, when the engine would take it: the balance and the grid it is funded on. */
export const FUNDING = {
  unaffordable: (step: number) => `the balance does not cover one step of ${step} tokens`,
  belowStep: (step: number) => `the amount is under one step of ${step} tokens`,
} as const;

/** A reason as a sentence of its own, led by what was refused. */
export function refusedSentence(what: string, reason: string): string {
  return `${what}: ${reason}.`;
}
