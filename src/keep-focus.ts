// Redraws a list without dropping the keyboard out of it: focus goes to the
// same place in the new rows.
export function keepFocus(list: HTMLElement, redraw: () => void): void {
  const at = Array.from(list.children).findIndex((row) =>
    row.contains(document.activeElement),
  );
  redraw();
  if (at < 0) return;
  list.children[at]?.querySelector('button')?.focus();
}
