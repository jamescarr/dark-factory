/**
 * Check the icons.
 *
 *   bun run icons
 *
 * Prints `icons: N`, `parts: N`, `parts on a role icon: <kinds or none>` and `bad paths: N`. A path
 * is bad when it uses a command other than M, L, H, V, A, C, Z or leaves the 24 by 24 grid; each
 * bad path is named on stderr and the exit status is 1.
 */
import { PARTS } from '../engine/parts';
import { pathFault } from '../app/icon-path';
import { ICONS, onRoleIcon } from '../app/icons';

const bad = ICONS.flatMap(icon => {
  const fault = pathFault(icon.d);
  return fault === null ? [] : [`${icon.name}: ${fault}`];
});
const onRole = PARTS.filter(onRoleIcon).map(row => row.kind);

console.log(`icons: ${ICONS.length}`);
console.log(`parts: ${PARTS.length}`);
console.log(`parts on a role icon: ${onRole.length === 0 ? 'none' : onRole.join(', ')}`);
console.log(`bad paths: ${bad.length}`);
for (const line of bad) console.error(`bad path ${line}`);
if (bad.length > 0) process.exitCode = 1;
