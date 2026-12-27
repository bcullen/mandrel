// Mandrel's version of what every tool's page has: its export note and keyboard shortcuts.
import { buildPage, DESIGN_KEYS } from '../tool-ui/js/page.js';

const SHORTCUTS = [
  ['V', 'Select tool: click to select, drag a bundle to move it'],
  ['P', 'Pen tool: click to place points and draw a new bundle; double-click, click the last point, or <kbd>Enter</kbd> to finish. <kbd>⌫</kbd> removes the last point, <kbd>Esc</kbd> cancels'],
  ['A', 'Point tool: click a bundle to add a turn (drag to bend it)'],
  ['Double-click', 'With Select: add a turn to the selected bundle'],
  ['M', 'Mandrel tool: click to place, drag outward to size'],
  ['H', 'Hand tool: drag anywhere to move all bundles, mandrels and the vanishing point as one (<kbd>Shift</kbd> keeps it horizontal or vertical)'],
  ['Space', 'Hold for the Hand tool; let go to go back to the tool you had'],
  ...DESIGN_KEYS,
  ['←↑→↓', 'Nudge the selected turn, mandrel or bundle (<kbd>Shift</kbd> ×10)'],
  ['⌫', 'Delete the selected turn or mandrel'],
  ['Esc', 'Back to the Select tool, then deselect'],
  ['Shift', 'While dragging: snap to 45° (mandrel size: 10px steps, width: 5%)'],
  ['Alt', 'While dragging: snap to the 20px grid'],
];

export const initPage = () => buildPage({
  tool: 'mandrel',
  noun: 'bundle',
  exportNote: 'SVGs leave out mandrels and hidden bundles. A share link opens an editable copy of the whole design, including both.',
  shortcuts: SHORTCUTS,
});
