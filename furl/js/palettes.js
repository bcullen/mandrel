// Color sequences for ribbons. Each is a loop: a ribbon takes a run of neighboring colors from it, so
// the odd contrasting color becomes a thin accent among gradual changes.
import { PALETTES } from '../../tool-ui/js/palettes.js';

const seq = (name, bg, colors) => ({ name, bg, colors: colors.split(' ').map((c) => `#${c}`) });

export const SEQUENCES = [
  seq('Blossom', '#fbf7bf', 'f9f075 94abc5 f4ef82 dee895 cfe4a5 d3e5a2 ffd6a2 fdcba2 f9b49e f7a298 f48eac ec8dba f8b7c8 facacd fee7e1 fde0dc fac7ca f6aec7 f49ec4 ec8dba fbf7bf fdf385 a4ddf2 94abc5'),
  seq('Meadow', '#fff3b0', 'd2e288 4fa392 dce687 edec86 f6f086 fef385 ffea82 ffd67d fec979 f9a36f f58466 ffebc4 ffe5be fdd1a9 fab58f f8a07c f58466 b1d08b 9bc58e 89bc8f 67ad91 4fa392'),
  seq('Shell', '#ffefcc', 'e6b4c3 ebb1af f5ab98 f5ab95 f9b295 fbbe9f fccaa9 ffe3c1 ffefcc ffe3c1 b7cbb7 c1c8bb ccc6be d6c3c3 9bd3ae 83c9b2 6ec1b7 58bcbc 72c3c1 9fd2c6 d8e9cf'),
  // Mandrel's palettes, running there and back so the loop has no jump.
  ...PALETTES.map((p) => ({ name: p.name, bg: p.bg, colors: [...p.colors, ...p.colors.slice(1, -1).reverse()] })),
];
