export function commitFocusedField() {
  (document.activeElement as HTMLElement | null)?.blur();
}
