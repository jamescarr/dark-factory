/**
 * The palette: every part row on offer, grouped by role, one button each. It reads the rows and
 * nothing else, so a row added to the catalog shows up with no change here. A sensor's button has
 * one line under it saying what the sensor reveals.
 */
import type { PartRow, Role } from '../engine/part';
import { reveals } from './sensors';

/** Every role's heading. Typed by role, so a new role cannot ship without one; the order is the order shown. */
const ROLES: Record<Role, string> = {
  source: 'Sources',
  worker: 'Workers',
  gate: 'Gates',
  sensor: 'Sensors',
  controller: 'Controllers',
};

/** Fills `root` with a group per role that has rows. A scripted row is for headless layouts and is never listed. The root is hidden when nothing is on offer. */
export function buildPalette(root: HTMLElement, rows: Iterable<PartRow>, place: (kind: string) => void): void {
  const offered = [...rows].filter(row => !row.scripted);
  root.replaceChildren();
  root.hidden = offered.length === 0;
  if (offered.length === 0) return;
  const title = document.createElement('h2');
  title.textContent = 'Parts';
  root.append(title);
  for (const [role, label] of Object.entries(ROLES)) {
    const group = offered.filter(row => row.role === role);
    if (group.length === 0) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    const list = document.createElement('ul');
    heading.textContent = label;
    for (const row of group) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = row.kind;
      button.setAttribute('aria-label', `Place ${row.kind}`);
      button.addEventListener('click', () => place(row.kind));
      item.append(button);
      const says = reveals(row);
      if (says) {
        // A sensor says in one line what it reveals; the button is described by it for a screen reader.
        const note = document.createElement('span');
        note.className = 'reveals';
        note.id = `reveals-${row.kind.replace(/\s+/g, '-')}`;
        note.textContent = says;
        button.setAttribute('aria-describedby', note.id);
        item.append(note);
      }
      list.append(item);
    }
    section.append(heading, list);
    root.append(section);
  }
}
