// Placeholder names for designs that haven't been saved yet, such as “Velvet Sunset”.

const ADJECTIVES = [
  'Amber', 'Breezy', 'Cosmic', 'Dusty', 'Electric', 'Faded', 'Golden', 'Groovy', 'Hazy', 'Lunar',
  'Mellow', 'Midnight', 'Neon', 'Painted', 'Quiet', 'Rolling', 'Rosy', 'Solar', 'Sunny', 'Tangerine',
  'Velvet', 'Wandering', 'Warm', 'Winding',
];
const NOUNS = [
  'Arcade', 'Avenue', 'Boogie', 'Boulevard', 'Canyon', 'Cascade', 'Coast', 'Current', 'Daydream', 'Drift',
  'Echo', 'Harbor', 'Highway', 'Horizon', 'Lagoon', 'Meadow', 'Mirage', 'Orbit', 'Parade', 'Ripple',
  'River', 'Sunset', 'Swirl', 'Tempo',
];

const pick = (list, random) => list[Math.floor(random() * list.length)];

/** A random two-word name that isn't in `taken`. */
export function placeholderName(taken = [], random = Math.random) {
  const used = new Set(taken);
  const base = () => `${pick(ADJECTIVES, random)} ${pick(NOUNS, random)}`;
  let name = base();
  for (let i = 0; i < 20 && used.has(name); i++) name = base();
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}
