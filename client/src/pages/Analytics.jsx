// Analytics.jsx - "Wardrobe analytics" (Figma: The Analytics).
// Everything is worked out in the browser from the closet pieces and the
// wear log:
//   - "All time" uses each piece's times worn (what's on the closet card)
//   - "30 days" / "90 days" count the days logged with "Wear this" / "Log
//     it as worn" in that window
// Cost per wear is always price paid ÷ times worn, all time.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ToggleGroup } from 'radix-ui';
import { motion } from 'motion/react';
import { getItems, getWears } from '../api.js';
import { CATEGORIES, categoryOf, colorHex, closetCostPerWear, costPerWear, dollars, isNeutral, money } from '../closetOptions.js';
import { addDays, today as todayStr } from '../dates.js';

const RANGES = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: 'all', label: 'All time' }
];

const RangeInk = () => (
  <motion.span layoutId="analytics-range-ink" className="seg-ink"
               transition={{ type: 'spring', stiffness: 520, damping: 42 }} />
);

export default function Analytics() {
  const navigate = useNavigate();
  const today = todayStr();
  const [items, setItems] = useState([]);
  const [range, setRange] = useState('all');
  const [rangeWears, setRangeWears] = useState(new Map());
  const [sort, setSort] = useState('best');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getItems().then(setItems).catch(err => setError(err.message)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (range === 'all') return;
    getWears(addDays(today, -Number(range) + 1))
      .then(rows => setRangeWears(new Map(rows.map(r => [r.item_id, Number(r.wears)]))))
      .catch(err => setError(err.message));
  }, [range, today]);

  const wearsOf = item => (range === 'all' ? Number(item.times_worn) || 0 : rangeWears.get(item.item_id) || 0);
  const rangeText = range === 'all' ? 'all time' : `the last ${range} days`;
  const rangeShort = range === 'all' ? 'All time' : `${range} days`;

  // ----- Top cards -----
  const categoriesOwned = new Set(items.map(categoryOf)).size;
  const closetValue = items.reduce((s, i) => s + (Number(i.price) || 0), 0);
  const avgCpw = closetCostPerWear(items);
  const totalWears = items.reduce((s, i) => s + (Number(i.times_worn) || 0), 0);
  const wornCount = items.filter(i => wearsOf(i) > 0).length;

  // ----- Cost per wear table -----
  const cpwRows = useMemo(() => {
    const rows = items.filter(i => Number(i.price) > 0).map(i => ({ item: i, cpw: costPerWear(i) }));
    const value = r => (r.cpw == null ? Infinity : r.cpw);
    rows.sort((a, b) => (sort === 'best' ? value(a) - value(b) : value(b) - value(a)));
    return rows;
  }, [items, sort]);
  const maxCpw = Math.max(...cpwRows.filter(r => r.cpw != null).map(r => r.cpw), 1);

  // ----- Most / least worn -----
  const ranked = [...items].sort((a, b) => wearsOf(b) - wearsOf(a));
  const mostWorn = ranked.filter(i => wearsOf(i) > 0).slice(0, 6);
  const maxWears = mostWorn.length ? wearsOf(mostWorn[0]) : 1;
  const leastWorn = [...ranked].reverse().slice(0, 4);

  // ----- Colors -----
  const colors = useMemo(() => {
    const counts = {};
    items.forEach(i => {
      const key = i.color ? i.color.trim() : 'No color';
      const norm = key.charAt(0).toUpperCase() + key.slice(1).toLowerCase();
      counts[norm] = (counts[norm] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({ name, count, pct: count / (items.length || 1) }))
      .sort((a, b) => b.count - a.count);
  }, [items]);
  const neutralPct = Math.round(100 * items.filter(i => isNeutral(i.color)).length / (items.length || 1));

  // ----- Categories -----
  const categories = CATEGORIES.map(c => {
    const pieces = items.filter(i => categoryOf(i) === c.value);
    const wears = pieces.reduce((s, i) => s + wearsOf(i), 0);
    return { ...c, pieces: pieces.length, wears, perPiece: pieces.length ? wears / pieces.length : 0 };
  });
  const maxCatWears = Math.max(...categories.map(c => c.wears), 1);
  const topCat = [...categories].filter(c => c.pieces).sort((a, b) => b.perPiece - a.perPiece)[0];
  const missing = categories.filter(c => !c.pieces).map(c => c.card.toLowerCase());
  const shoes = categories.find(c => c.value === 'shoes');

  const categoryInsight = !items.length ? '' : [
    topCat && topCat.wears ? `${topCat.card} get the most wear per piece.` : 'Log a few outfits to see which categories you reach for.',
    missing.length ? `You own no ${missing.join(' or ')} yet.` : '',
    shoes && shoes.pieces ? `${shoes.pieces} ${shoes.pieces === 1 ? 'pair' : 'pairs'} of shoes cover your days.` : ''
  ].filter(Boolean).join(' ');

  const colorInsight = !items.length ? '' : neutralPct >= 70
    ? `${neutralPct}% of your closet is neutral. A wishlist piece in an accent color would add range without breaking your palette.`
    : neutralPct >= 40
      ? `${neutralPct}% of your closet is neutral, with room for the colors you already like.`
      : `Only ${neutralPct}% of your closet is neutral. A few basics in black, white or gray would tie more outfits together.`;

  return (
    <section className="analytics">
      <header className="page-head">
        <div>
          <h1 className="page-title">Wardrobe <em>analytics</em></h1>
          <p className="page-sub">What you actually wear, what it costs per wear, and where your closet leans.</p>
        </div>
        <ToggleGroup.Root type="single" className="segmented" aria-label="Time range" value={range}
                          onValueChange={v => { if (v) setRange(v); }}>
          {RANGES.map(r => (
            <ToggleGroup.Item key={r.value} value={r.value} className="seg">
              {range === r.value && <RangeInk />}
              <span className="seg-text">{r.label}</span>
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="stat-row">
        <div className="stat">
          <p className="eyebrow">Pieces in the closet</p>
          <p className="stat-num">{items.length}</p>
          <p className="stat-sub">{categoriesOwned} {categoriesOwned === 1 ? 'category' : 'categories'}</p>
        </div>
        <div className="stat">
          <p className="eyebrow">Closet value</p>
          <p className="stat-num">{dollars(closetValue)}</p>
          <p className="stat-sub">total price paid</p>
        </div>
        <div className="stat stat-dark">
          <p className="eyebrow">Avg cost per wear</p>
          <p className="stat-num">{avgCpw ? money(avgCpw) : '—'}</p>
          <p className="stat-sub">{totalWears} logged wears, all time</p>
        </div>
        <div className="stat">
          <p className="eyebrow">Pieces worn</p>
          <p className="stat-num">{wornCount} <em>of</em> {items.length}</p>
          <p className="stat-sub">in {rangeText}</p>
        </div>
      </div>

      {loading ? <p className="muted">Adding things up…</p> : !items.length ? (
        <div className="closet-empty">
          <h2>Nothing to measure yet</h2>
          <p>Add pieces to The Closet and log what you wear to see your analytics.</p>
          <button type="button" className="btn btn-dark" onClick={() => navigate('/closet?add=1')}>+ Add a piece</button>
        </div>
      ) : (
        <>
          <div className="analytics-grid">
            <section className="box cpw">
              <div className="cpw-head">
                <h2 className="box-title"><em>Cost per wear</em></h2>
                <div className="cpw-sort" role="group" aria-label="Sort">
                  <button type="button" className={sort === 'best' ? 'btn btn-dark' : 'btn'} aria-pressed={sort === 'best'}
                          onClick={() => setSort('best')}>Best value</button>
                  <button type="button" className={sort === 'needs' ? 'btn btn-dark' : 'btn'} aria-pressed={sort === 'needs'}
                          onClick={() => setSort('needs')}>Needs more wear</button>
                </div>
              </div>
              <div className="table-scroll">
                <table className="cpw-table">
                  <thead>
                    <tr><th>Piece</th><th>Paid</th><th>Wears</th><th className="num">Cost/wear</th><th>Relative cost</th></tr>
                  </thead>
                  <tbody>
                    {cpwRows.map(({ item, cpw }) => (
                      <motion.tr key={item.item_id} layout transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
                        <td><span className="cpw-piece"><img src={item.image_url} alt="" />{item.name}</span></td>
                        <td>{dollars(item.price)}</td>
                        <td>{Number(item.times_worn) || 0}</td>
                        <td className="num"><strong>{cpw == null ? 'Not worn' : money(cpw)}</strong></td>
                        <td>
                          <span className="bar"><span className="bar-fill"
                            style={{ width: `${cpw == null ? 100 : Math.max(2, (cpw / maxCpw) * 100)}%` }} /></span>
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="footnote">Cost per wear = price paid ÷ times worn. It drops every time you log an outfit.</p>
            </section>

            <div className="analytics-side">
              <section className="box">
                <div className="box-head"><p className="eyebrow">Most worn</p><p className="eyebrow">{rangeShort}</p></div>
                {mostWorn.length ? (
                  <ul className="rank-list">
                    {mostWorn.map(i => (
                      <li key={i.item_id}>
                        <span className="rank-name">{i.name}</span>
                        <span className="rank-count">{wearsOf(i)}x</span>
                        <span className="bar"><span className="bar-fill" style={{ width: `${(wearsOf(i) / maxWears) * 100}%` }} /></span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">Nothing logged in {rangeText}. Tap “Wear this” on Today to start.</p>}
              </section>

              <section className="box">
                <div className="box-head"><p className="eyebrow">Least worn</p><p className="eyebrow">{rangeShort}</p></div>
                <ul className="least-list">
                  {leastWorn.map(i => {
                    const n = wearsOf(i);
                    return (
                      <li key={i.item_id}>
                        <img src={i.image_url} alt="" />
                        <span className="least-text">
                          <span className="rank-name">{i.name}</span>
                          <span className="muted">
                            {n === 0 ? (range === 'all' ? 'Never worn' : `Not worn in ${range} days`)
                              : `Worn ${n}x${range === 'all' ? '' : ` in ${range} days`}`}
                          </span>
                        </span>
                        <button type="button" className="btn" onClick={() => navigate(`/builder?items=${i.item_id}`)}>Style it</button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>

          <div className="breakdowns">
            <section className="box">
              <h2 className="box-title">Color <em>breakdowns</em></h2>
              <div className="color-bar" role="img"
                   aria-label={colors.map(c => `${c.name} ${Math.round(c.pct * 100)}%`).join(', ')}>
                {colors.map(c => (
                  <span key={c.name} style={{ width: `${c.pct * 100}%`, background: colorHex(c.name) }} title={c.name} />
                ))}
              </div>
              <ul className="color-legend">
                {colors.map(c => (
                  <li key={c.name}><i style={{ background: colorHex(c.name) }} />{c.name} <span>{Math.round(c.pct * 100)}%</span></li>
                ))}
              </ul>
              <p className="insight">{colorInsight}</p>
            </section>

            <section className="box">
              <h2 className="box-title">Category <em>breakdowns</em></h2>
              <ul className="cat-list">
                {categories.map(c => (
                  <li key={c.value}>
                    <span className="cat-name">{c.card}</span>
                    <span className="bar"><span className="bar-fill" style={{ width: `${(c.wears / maxCatWears) * 100}%` }} /></span>
                    <span className="cat-nums">{c.pieces} · {c.wears}</span>
                  </li>
                ))}
              </ul>
              <p className="footnote">Pieces · wears in {rangeText}</p>
              <p className="insight">{categoryInsight}</p>
            </section>
          </div>
        </>
      )}
    </section>
  );
}
