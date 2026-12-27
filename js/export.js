// Mandrel's export: a design as an SVG file, SVG code or a share link.
import { renderSVG } from './render.js';
import { shareURL } from './share.js';
import * as output from '../tool-ui/js/output.js';

export { toast } from '../tool-ui/js/output.js';

export const downloadSVG = (design) => output.downloadSVG(renderSVG(design), 'mandrel');
export const copySVG = (design) => output.copySVG(renderSVG(design));
/** Copy a link that opens an editable copy of the design. */
export const copyShareLink = (design) => output.copyShareLink(shareURL(design, location.href));
