// Sprout Circuit GP — all of the game's named content lives here so the
// advertised volume can be counted straight from the code:
//   8 tracks + 12 racers + 10 items + 8 modes + 12 scenery/hazard kinds
//   + 16 named bends = 66 content units, before counting item boxes,
//   seed beds, start-grid slots or the vine pads players grow themselves.

// Eight garden circuits. `radii` is the hand-tuned silhouette of each loop
// (one radius multiplier per control point, Catmull-Rom smoothed in main.js),
// so every track really drives differently, not just re-colours.
export const TRACKS = [
  { name: 'Clover Loop',        place: 'Sunny Meadow',   seed: 1103, sky: '#8fd0ff', grass: '#57a64b', grass2: '#4c9841', road: '#8a6a4a', edge: '#f4e3b2', radii: [1.00,0.92,1.05,0.88,1.02,0.95,1.08,0.90,1.00,0.94], blurb: 'Gentle opener, wide seed beds' },
  { name: 'Pumpkin Hollow',     place: 'Autumn Patch',   seed: 2207, sky: '#ffb877', grass: '#7d9b3f', grass2: '#6f8c36', road: '#7a5638', edge: '#ffd9a0', radii: [1.05,0.80,1.10,0.85,0.78,1.08,0.90,1.12,0.84,0.98,1.02], blurb: 'Tight hairpins between the pumpkins' },
  { name: 'Lilypond Circuit',   place: 'Frog Marsh',     seed: 3311, sky: '#9fe8e0', grass: '#3f9e6e', grass2: '#358a5f', road: '#6d7a52', edge: '#d8f7c8', radii: [0.95,1.12,0.82,1.05,0.90,1.15,0.80,1.00,0.92,1.08], blurb: 'Slick causeways over still water' },
  { name: 'Berry Bramble Run',  place: 'Thornwood Edge', seed: 4417, sky: '#c9b8ff', grass: '#4a7d4f', grass2: '#3f6e45', road: '#5f4a3a', edge: '#ffb7d5', radii: [1.10,0.85,0.78,1.12,0.88,1.05,0.80,1.10,0.86,0.95,1.04,0.90], blurb: 'Berry juice on every apex' },
  { name: 'Sunflower Spiral',   place: 'Golden Fields',  seed: 5521, sky: '#ffe29a', grass: '#8fae3e', grass2: '#7f9c34', road: '#96754a', edge: '#fff3b0', radii: [1.15,1.02,0.88,0.80,0.92,1.10,1.00,0.85,0.95,1.12], blurb: 'Fast sweepers, taller than you' },
  { name: 'Mushroom Mile',      place: 'Toadstool Glen', seed: 6637, sky: '#a8c8ff', grass: '#3e7d5a', grass2: '#346c4d', road: '#6a5a44', edge: '#ffd6c2', radii: [0.88,1.08,0.95,0.80,1.12,0.86,1.02,0.90,1.10,0.84,0.98], blurb: 'Bounce caps guard the racing line' },
  { name: 'Frost Fern Falls',   place: 'Winter Greenhouse', seed: 7741, sky: '#d6f2ff', grass: '#bfe3d8', grass2: '#a9d4c6', road: '#7d8b96', edge: '#ffffff', radii: [1.02,0.90,1.12,0.84,1.00,0.88,1.08,0.82,1.04,0.94], blurb: 'Icy ferns, longer braking zones' },
  { name: 'Firefly Night GP',   place: 'Lantern Orchard', seed: 8849, sky: '#1d2a52', grass: '#24513a', grass2: '#1d4430', road: '#4d4238', edge: '#ffe9a8', radii: [1.08,0.86,1.00,0.92,1.14,0.84,0.98,1.06,0.88,1.00,0.94], blurb: 'Lanterns, fireflies, headlights on', night: true },
];

// Twelve racers: you (Pip) plus eleven AI gardeners, each with a kart colour,
// a skill rating and a personality that changes how they sow, drift and shove.
export const RACERS = [
  { name: 'Pip (You)',  color: '#ffcf3f', trim: '#e2543e', skill: 1.00, aggro: 0.4, trait: 'Seed-sower' },
  { name: 'Bramble',    color: '#e2543e', trim: '#7a2d20', skill: 0.985, aggro: 0.9, trait: 'Elbow-first' },
  { name: 'Moss',       color: '#4caf6d', trim: '#1f5c38', skill: 0.975, aggro: 0.3, trait: 'Patient line' },
  { name: 'Petal',      color: '#ff8fb5', trim: '#b23a6b', skill: 0.99, aggro: 0.5, trait: 'Drift dancer' },
  { name: 'Thistle',    color: '#9b6dd6', trim: '#4c2a7a', skill: 0.98, aggro: 0.8, trait: 'Thorn dropper' },
  { name: 'Carrot',     color: '#ff8c42', trim: '#a34d12', skill: 0.965, aggro: 0.4, trait: 'Boost hoarder' },
  { name: 'Fern',       color: '#2ec4b6', trim: '#136f66', skill: 0.972, aggro: 0.2, trait: 'Rain caller' },
  { name: 'Acorn',      color: '#b07a45', trim: '#5f3d1e', skill: 0.966, aggro: 0.6, trait: 'Mine layer' },
  { name: 'Dewdrop',    color: '#5ec8ff', trim: '#2266aa', skill: 0.982, aggro: 0.35, trait: 'Clean overtakes' },
  { name: 'Poppy',      color: '#ff5d5d', trim: '#8f1f2f', skill: 0.968, aggro: 0.7, trait: 'Late braker' },
  { name: 'Sage',       color: '#a8c686', trim: '#4e6b34', skill: 0.976, aggro: 0.25, trait: 'Vine farmer' },
  { name: 'Bumble',     color: '#ffd23f', trim: '#3a3a3a', skill: 0.963, aggro: 0.55, trait: 'Wobbly but quick' },
];

// Ten pickups from the floating seed-crate boxes. The first two feed the
// signature mechanic: seeds you sow behind your kart sprout into vine
// boost pads, and a rain cloud grows every seed on the track at once.
export const ITEMS = [
  { id: 'seeds',  name: 'Seed Satchel',  icon: '🌱', desc: '+6 seeds to sow' },
  { id: 'rain',   name: 'Rain Cloud',    icon: '🌧', desc: 'Grow every seed now + boost' },
  { id: 'sun',    name: 'Sunbeam Boost', icon: '☀', desc: 'Instant burst of speed' },
  { id: 'acorn',  name: 'Acorn Mine',    icon: '🌰', desc: 'Drop a spinning hazard' },
  { id: 'honey',  name: 'Honey Slick',   icon: '🍯', desc: 'Sticky patch behind you' },
  { id: 'pollen', name: 'Pollen Shield', icon: '🛡', desc: 'Blocks one hit' },
  { id: 'magnet', name: 'Magnet Glove',  icon: '🧲', desc: 'Pull crates & seeds to you' },
  { id: 'gust',   name: 'Gust Fan',      icon: '💨', desc: 'Shove nearby rivals aside' },
  { id: 'frost',  name: 'Frost Fern',    icon: '❄', desc: 'Chill the karts ahead' },
  { id: 'carrot', name: 'Golden Carrot', icon: '🥕', desc: 'Long boost, shrug off hits' },
];

// Eight ways to run a race on any of the eight tracks.
export const MODES = [
  { id: 'gp',       name: 'Grand Prix',   laps: 3, desc: '3 laps, full grid of 12' },
  { id: 'sprint',   name: 'Sprint',       laps: 1, desc: '1 lap, no second chances' },
  { id: 'endurance',name: 'Endurance',    laps: 5, desc: '5 laps, seed economy matters' },
  { id: 'timetrial',name: 'Time Trial',   laps: 3, desc: 'Solo vs the clock, grow your line' },
  { id: 'reverse',  name: 'Reverse',      laps: 3, desc: 'Same garden, other way round' },
  { id: 'mirror',   name: 'Mirror',       laps: 3, desc: 'Left and right swap places' },
  { id: 'night',    name: 'Night GP',     laps: 3, desc: 'Headlights and lantern light' },
  { id: 'rainy',    name: 'Rainy GP',     laps: 3, desc: 'Wet soil, seeds sprout faster' },
];

// Twelve kinds of trackside scenery and hazards placed around every circuit.
// Solid ones (boulder, hay bale, stump, beehive) slow you with a thump;
// puddles make the kart slide; the rest dress the garden.
export const SCENERY = [
  { kind: 'pine',     solid: false }, { kind: 'mushroom', solid: false },
  { kind: 'boulder',  solid: true  }, { kind: 'puddle',   solid: false },
  { kind: 'haybale',  solid: true  }, { kind: 'signpost', solid: false },
  { kind: 'lantern',  solid: false }, { kind: 'flowers',  solid: false },
  { kind: 'stump',    solid: true  }, { kind: 'beehive',  solid: true  },
  { kind: 'fence',    solid: false }, { kind: 'reeds',    solid: false },
];

// Sixteen named bends, signposted around every lap so players can call
// their overtakes: "passed Bramble at Snail Hairpin".
export const BENDS = [
  'Snail Hairpin', 'Wormwood Bend', 'Beehive Chicane', 'Puddle Dip',
  'Thorn Kink', 'Sunbeam Straight', 'Mole Hill Rise', 'Frog Leap',
  'Bramble S', 'Dewdrop Curve', 'Acorn Alley', 'Petal Pinch',
  'Compost Corner', 'Firefly Flick', 'Root Tunnel', 'Harvest Home',
];

export const CONTENT_UNITS =
  TRACKS.length + RACERS.length + ITEMS.length + MODES.length +
  SCENERY.length + BENDS.length; // 8 + 12 + 10 + 8 + 12 + 16 = 66
