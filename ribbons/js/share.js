// Ribbons' share links (see js/shared/link.js for the format).
import { createLinks } from '../../js/shared/link.js';
import { sanitizeDesign } from './state.js';

const MAX_RIBBONS = 60;

export const { encodeDesign, decodeDesign, shareURL } = createLinks({
  sanitize: sanitizeDesign,
  isEmpty: (d) => !d.ribbons.length,
  withinLimits: (d) => !Array.isArray(d?.ribbons) || d.ribbons.length <= MAX_RIBBONS,
});
