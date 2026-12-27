// Furl's share links (see tool-ui/js/link.js for the format).
import { createLinks } from '../../tool-ui/js/link.js';
import { sanitizeDesign } from './state.js';

const MAX_RIBBONS = 60;

export const { encodeDesign, decodeDesign, shareURL } = createLinks({
  sanitize: sanitizeDesign,
  isEmpty: (d) => !d.ribbons.length,
  withinLimits: (d) => !Array.isArray(d?.ribbons) || d.ribbons.length <= MAX_RIBBONS,
});
