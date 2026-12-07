/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { advice } from './advice';
import { backlog } from './backlog';
import { ceiling } from './ceiling';
import { chaos } from './chaos';
import { codebase } from './codebase';
import { competitors } from './competitors';
import { conflicts } from './conflicts';
import { deck } from './deck';
import { debt } from './debt';
import { deploy } from './deploy';
import { dora } from './dora';
import { errorBudget } from './error-budget';
import { flow } from './flow';
import { funding } from './funding';
import { headroom } from './headroom';
import { incidents } from './incidents';
import { injections } from './injections';
import { knowledge } from './knowledge';
import { launches } from './launches';
import { lead } from './lead';
import { ledger } from './ledger';
import { market } from './market';
import { marketing } from './marketing';
import { milestones } from './milestones';
import { models } from './models';
import { outside } from './outside';
import { plans } from './plans';
import { postmortems } from './postmortems';
import { questions } from './questions';
import { reputation } from './reputation';
import { requests } from './requests';
import { response } from './response';
import { routing } from './routing';
import { runs } from './runs';
import { scale } from './scale';
import { sensors } from './sensors';
import { signals } from './signals';
import { suite } from './suite';
import { support } from './support';
import { tanks } from './tanks';
import { tracker } from './tracker';
import { wip } from './wip';
import { work } from './work';

export const SYSTEMS: readonly AnySystem[] = [
  advice,
  backlog,
  ceiling,
  chaos,
  codebase,
  competitors,
  conflicts,
  deck,
  debt,
  deploy,
  dora,
  errorBudget,
  flow,
  funding,
  headroom,
  incidents,
  injections,
  knowledge,
  launches,
  lead,
  ledger,
  market,
  marketing,
  milestones,
  models,
  outside,
  plans,
  postmortems,
  questions,
  reputation,
  requests,
  response,
  routing,
  runs,
  scale,
  sensors,
  signals,
  suite,
  support,
  tanks,
  tracker,
  wip,
  work,
];
