// Mandrel's share links (see tool-ui/js/link.js for the format).
import { sanitizeDesign } from './state.js';
import { createLinks } from '../tool-ui/js/link.js';

export { sharedFromHash } from '../tool-ui/js/link.js';

const MAX_BUNDLES = 100;
const MAX_MANDRELS = 200;
const MAX_POINTS = 2000; // in all bundles together

const count = (list) => (Array.isArray(list) ? list.length : 0);

export const { encodeDesign, decodeDesign, shareURL } = createLinks({
  sanitize: sanitizeDesign,
  isEmpty: (d) => !d.bundles.length,
  withinLimits: (d) => {
    const bundles = Array.isArray(d?.bundles) ? d.bundles : [];
    const points = bundles.reduce((n, b) => n + count(b?.points), 0);
    return bundles.length <= MAX_BUNDLES && count(d?.mandrels) <= MAX_MANDRELS && points <= MAX_POINTS;
  },
});
