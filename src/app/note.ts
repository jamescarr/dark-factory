/**
 * Where a refusal shows beside a control: a note that says the reason in a sentence, and the
 * description a button the run would refuse carries for a screen reader.
 */

/**
 * Writes a refusal into the note beside a control, or clears the note. Written only when it changes. A `done` note says
 * that the control's act was queued instead, and is drawn as such and not as a refusal.
 */
export function writeNote(note: HTMLElement, text: string | null, done = false): void {
  const shown = text ?? '';
  if (note.textContent !== shown) note.textContent = shown;
  note.hidden = text === null;
  note.classList.toggle('done', done);
}

/** Makes a button carry its reason as its description for a screen reader; `reason` null clears it. */
export function describeWhy(button: HTMLElement, hidden: HTMLElement, reason: string | null): void {
  const shown = reason ?? '';
  if (hidden.textContent !== shown) hidden.textContent = shown;
  if (reason === null) button.removeAttribute('aria-describedby');
  else button.setAttribute('aria-describedby', hidden.id);
}
