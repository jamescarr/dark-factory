/**
 * List every part row and what it says.
 *
 *   bun run parts
 *
 * Prints one `kind | role | icon | unlock | says` line per row, then `parts: N, without says: N`.
 */
import { PARTS } from '../engine/parts';

for (const row of PARTS) console.log([row.kind, row.role, row.icon, row.unlock, row.says].join(' | '));
console.log(`parts: ${PARTS.length}, without says: ${PARTS.filter(row => row.says === '').length}`);
