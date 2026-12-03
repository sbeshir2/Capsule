// suggest.js - Capsule's outfit picks for Today ("Capsule's pick") and the
// "Next 5 days" cards. Everything comes from the user's own closet.
//
// The picks are "random" but repeatable: the same day gives the same three
// options, so the page doesn't change every time it's opened. Shuffle moves
// to the next option.
import { categoryOf, isNeutral } from './closetOptions.js';

// A small seeded random number generator: same seed -> same numbers
function seeded(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// Light shoes that rain would ruin
const isLight = item => ['white', 'off-white', 'cream', 'beige', 'ivory'].includes(String(item.color || '').toLowerCase());

/**
 * One outfit: [outerwear?, top + bottom (or a dress), shoes, accessory?]
 * ctx = { seed, season: 'fw'|'ss', high, rain, avoid: Set of item ids to skip if possible }
 */
export function pickOutfit(items, { seed, season, high = null, rain = 0, avoid = new Set() }) {
  const random = seeded(seed);
  const inSeason = i => !i.season || i.season === 'all' || i.season === season;

  const poolFor = category => {
    const all = items.filter(i => categoryOf(i) === category);
    const fits = all.filter(inSeason);
    return fits.length ? fits : all;
  };
  // Shuffle with the seed, put "avoid" pieces last, take the first
  const choose = (list, prefer = () => true) => {
    if (!list.length) return null;
    const ranked = list.map(i => ({ i, r: random() + (avoid.has(i.item_id) ? 1 : 0) + (prefer(i) ? 0 : 2) }))
      .sort((a, b) => a.r - b.r);
    return ranked[0].i;
  };

  const tops = poolFor('tops');
  const bottoms = poolFor('bottoms');
  const dresses = poolFor('dress');
  const needsLayer = high == null ? season === 'fw' : (high < 65 || rain >= 60);

  const outfit = [];
  if (needsLayer) outfit.push(choose(poolFor('outerwear')));
  const useDress = dresses.length && (!(tops.length && bottoms.length) || random() < 0.3);
  if (useDress) outfit.push(choose(dresses));
  else outfit.push(choose(tops), choose(bottoms));
  // Rainy day: prefer darker shoes
  outfit.push(choose(poolFor('shoes'), rain >= 50 ? i => !isLight(i) : undefined));

  return outfit.filter(Boolean);
}

// Enough pieces in the closet to make an outfit?
export const canSuggest = items =>
  items.some(i => categoryOf(i) === 'shoes') &&
  (items.some(i => categoryOf(i) === 'dress') ||
   (items.some(i => categoryOf(i) === 'tops') && items.some(i => categoryOf(i) === 'bottoms')));

// Three different options for one day
export function dayOptions(items, ctx, count = 3) {
  const options = [];
  const used = new Set();
  for (let n = 1; n <= count; n++) {
    const outfit = pickOutfit(items, { ...ctx, seed: `${ctx.seed}#${n}`, avoid: used });
    outfit.forEach(i => used.add(i.item_id));
    options.push(outfit);
  }
  return options;
}

// The user's style picks from the quiz, if they took it in this browser tab
export function quizVibes() {
  try {
    const quiz = JSON.parse(sessionStorage.getItem('capsule.quiz'));
    const vibes = (quiz && quiz.answers && quiz.answers.vibes) || [];
    return vibes.filter(v => v !== '__other')
      .map(v => v.replace(/(^|-)(\w)/g, (_, dash, c) => (dash ? ' ' : '') + c.toUpperCase()));
  } catch {
    return [];
  }
}

/**
 * Short reasons shown under "Why this works today", like
 *   "50° → cold enough for the Gray trench"
 */
export function outfitReasons(outfit, { day, events = [], season }) {
  const reasons = [];
  const outer = outfit.find(i => categoryOf(i) === 'outerwear');
  const shoes = outfit.find(i => categoryOf(i) === 'shoes');

  if (day) {
    if (outer) reasons.push(`${day.high}° → cool enough for the ${outer.name}`);
    else if (day.high >= 78) reasons.push(`${day.high}° → keep it light`);
    else reasons.push(`${day.high}° → no coat needed`);
    if (shoes) {
      reasons.push(day.rain >= 50
        ? `${day.rain}% chance of rain → ${shoes.name} can handle it`
        : `Dry today → the ${shoes.name} are in`);
    }
  } else {
    reasons.push(season === 'fw' ? 'Fall · winter pieces from your closet' : 'Spring · summer pieces from your closet');
  }

  const next = events[0];
  if (next) {
    const neutral = outfit.filter(i => isNeutral(i.color)).length >= outfit.length - 1;
    reasons.push(`${next.title} → ${neutral ? 'minimal, but put together' : 'a little color for it'}`);
  }

  const vibes = quizVibes();
  if (vibes.length) reasons.push(`Matches your ${vibes.slice(0, 2).join(' + ')} picks`);
  return reasons;
}
