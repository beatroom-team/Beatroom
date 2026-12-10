/** Roles whose own keyboard handling uses Space. */
const SPACE_ROLES = new Set([
  "button",
  "checkbox",
  "gridcell",
  "link",
  "menuitem",
  "option",
  "radio",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
]);

const SPACE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A", "SUMMARY"]);

/**
 * True if a Space keypress on `target` may toggle play. False when the focused element
 * uses Space itself (buttons, grid cells, inputs, sliders, editable text), so the
 * shortcut never steals a step toggle or a typed space.
 */
export function canUseSpaceShortcut(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  if (target.isContentEditable) return false;
  if (SPACE_TAGS.has(target.tagName)) return false;
  const role = target.getAttribute("role");
  return !(role && SPACE_ROLES.has(role));
}
