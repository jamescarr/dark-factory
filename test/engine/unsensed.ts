/**
 * The game's rules without the `sensors` system, for tests that pin a crowd of a billion users to make
 * defects fire. A sensor bills for the traffic it counts, and that crowd's bill would end the run
 * before the incident the test is about. Without the system a sensor part still reports its groups,
 * and shows the truth.
 */
import { ACTS } from '../../src/engine/acts';
import { PARTS } from '../../src/engine/parts';
import { makeRules } from '../../src/engine/rules';
import { SYSTEMS } from '../../src/engine/systems';

export const RULES = makeRules({ parts: PARTS, systems: SYSTEMS.filter(system => system.name !== 'sensors'), acts: ACTS });
