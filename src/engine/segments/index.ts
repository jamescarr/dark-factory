/** Market segments, one line per entry, sorted by name. */
import type { SegmentRow } from '../market';
import { enterprise } from './enterprise';
import { hobbyists } from './hobbyists';
import { teams } from './teams';

export const SEGMENTS: readonly SegmentRow[] = [
  enterprise,
  hobbyists,
  teams,
];
