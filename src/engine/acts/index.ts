/** Acts, one line per entry, sorted by name. */
import type { Act } from '../act';
import { addIdea } from './add-idea';
import { answer } from './answer';
import { deploy } from './deploy';
import { dropRequest } from './drop-request';
import { improveTemplate } from './improve-template';
import { launch } from './launch';
import { merge } from './merge';
import { moveItem } from './move-item';
import { prompt } from './prompt';
import { rePrompt } from './re-prompt';
import { readResult } from './read-result';
import { refine } from './refine';
import { respond } from './respond';
import { sunset } from './sunset';
import { updateKnowledge } from './update-knowledge';
import { writeScenario } from './write-scenario';
import { writeTicket } from './write-ticket';

export const ACTS: readonly Act[] = [
  addIdea,
  answer,
  deploy,
  dropRequest,
  improveTemplate,
  launch,
  merge,
  moveItem,
  prompt,
  rePrompt,
  readResult,
  refine,
  respond,
  sunset,
  updateKnowledge,
  writeScenario,
  writeTicket,
];
