/** Cost, revenue and investment are events. Any system may emit them; the ledger bullet decides what they do. */
import { emit, type World } from './world';

function checked(amount: number): number {
  if (!(amount >= 0) || !Number.isFinite(amount)) throw new RangeError(`amount must be a finite number of at least 0, got ${amount}`);
  return amount;
}

/** `account` says what was spent on (tokens, cloud, ci, rent); `source` is the part or system. */
export function cost(world: World, account: string, amount: number, source: string): void {
  world.money.cost += checked(amount);
  if (account === 'tokens') world.money.tokens += amount;
  emit(world, 'cost', { account, amount, source });
}

export function revenue(world: World, amount: number, source: string): void {
  world.money.revenue += checked(amount);
  emit(world, 'revenue', { amount, source });
}

/** Cash from outside the business, such as a funding round. It is not revenue. */
export function investment(world: World, amount: number, source: string): void {
  emit(world, 'investment', { amount: checked(amount), source });
}
