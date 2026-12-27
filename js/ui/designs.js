// Mandrel's saved designs and Randomize all (see tool-ui/js/designs.js).
import * as store from '../state.js';
import { randomDesign } from '../random.js';
import { renderSVG } from '../render.js';
import * as storage from '../storage.js';
import * as designs from '../../tool-ui/js/designs.js';
import { randomOptions } from './randomize.js';

export { markPristine, openShared, saveDesign } from '../../tool-ui/js/designs.js';

export const initDesigns = () => designs.initDesigns({
  prefix: 'mandrel',
  store,
  storage,
  renderSVG,
  describe: (d) => `${d.bundles.length} bundle${d.bundles.length === 1 ? '' : 's'}`,
  randomize: ({ canvas: { width, height, background } }) => randomDesign(width, height, { ...randomOptions(), background }),
});
