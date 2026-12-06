import type { MilestoneRow } from '../milestone';

/** A gate catches the first conflict between two changes. */
export const firstConflict: MilestoneRow = { name: 'first conflict', count: 'conflicts', level: 1 };
