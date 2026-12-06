/**
 * The palette: every part row on offer, grouped by role, one button each with its icon at the left. It reads the rows and
 * nothing else, so a row added to the catalog shows up with no change here. A sensor's button has
 * one line under it saying what the sensor reveals. A button picks its part up: a click or Enter
 * holds it for the board to place, and a mouse drag off the button carries it to the board in one gesture.
 */
import type { PartRow, Role } from '../engine/part';
import type { Grip } from './board';
import { iconSvg } from './icon-draw';
import { iconFor } from './icons';
import { reveals } from './sensors';
import { stripeSvg } from './stripe';

/** Screen pixels a pressed mouse may move and still be a click on the button. */
const DRAG_SLOP = 4;

/** An entry's icon, in pixels across. */
const ICON_SIZE = 16;

/** The stripe of a role beside its heading, in pixels tall. */
const HEADING_STRIPE = 12;

/** Every role's heading. Typed by role, so a new role cannot ship without one; the order is the order shown. */
const ROLES: Record<Role, string> = {
  source: 'Sources',
  worker: 'Workers',
  gate: 'Gates',
  sensor: 'Sensors',
  controller: 'Controllers',
};

/** Fills `root` with a group per role that has rows. A scripted row is for headless layouts and is never listed. The root is hidden when nothing is on offer. */
export function buildPalette(root: HTMLElement, rows: Iterable<PartRow>, pickUp: (kind: string, grip: Grip) => void): void {
  const offered = [...rows].filter(row => !row.scripted);
  // A drag that ends back on its button still ends in a click on it: that click is not a pick up.
  let dragged = false;
  root.replaceChildren();
  root.hidden = offered.length === 0;
  if (offered.length === 0) return;
  const title = document.createElement('h2');
  title.textContent = 'Parts';
  root.append(title);
  for (const [role, label] of Object.entries(ROLES) as [Role, string][]) {
    const group = offered.filter(row => row.role === role);
    if (group.length === 0) continue;
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    const list = document.createElement('ul');
    heading.append(stripeSvg(role, HEADING_STRIPE), label);
    for (const row of group) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const name = document.createElement('span');
      name.textContent = row.kind;
      button.append(iconSvg(iconFor(row), ICON_SIZE), name);
      button.setAttribute('aria-label', `Place ${row.kind}`);
      button.addEventListener('keydown', () => (dragged = false));
      button.addEventListener('click', e => {
        if (dragged) dragged = false;
        else pickUp(row.kind, e.detail === 0 ? 'key' : 'click');
      });
      button.addEventListener('pointerdown', down => {
        dragged = false;
        if (down.button !== 0 || down.pointerType === 'touch') return;
        const stop = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', stop);
          window.removeEventListener('pointercancel', stop);
        };
        const move = (e: PointerEvent) => {
          if (e.pointerId !== down.pointerId || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= DRAG_SLOP) return;
          stop();
          dragged = true;
          pickUp(row.kind, { drag: down.pointerId });
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', stop);
        window.addEventListener('pointercancel', stop);
      });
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
