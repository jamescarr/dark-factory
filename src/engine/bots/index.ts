/** Bots, one line per entry, sorted by name. */
import type { Bot } from '../bot';
import { clicker } from './clicker';
import { hand } from './hand';
import { idle } from './idle';
import { launcher } from './launcher';
import { loudestFirst } from './loudest-first';
import { marketer } from './marketer';
import { neverShips } from './never-ships';
import { onCall } from './on-call';
import { raiser } from './raiser';
import { scribe } from './scribe';
import { shipsFit } from './ships-fit';
import { shipsMisfit } from './ships-misfit';
import { sunsetter } from './sunsetter';
import { swapper } from './swapper';
import { valueLed } from './value-led';

export const BOTS: readonly Bot[] = [
  clicker,
  hand,
  idle,
  launcher,
  loudestFirst,
  marketer,
  neverShips,
  onCall,
  raiser,
  scribe,
  shipsFit,
  shipsMisfit,
  sunsetter,
  swapper,
  valueLed,
];
