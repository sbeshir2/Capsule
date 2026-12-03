// Today.jsx - the "Today" screen (Figma: Today).
//   - Capsule's pick: an outfit from the closet for today's weather, with
//     reasons, "Wear this", "Shuffle" and "Edit in builder". If the planner
//     already has an outfit for today, that comes first.
//   - Weather (after the user turns on location), today's calendar, and an
//     "evening swap" tip when there's an evening event.
//   - Next 5 days: a pick for each day, with "Add these to planner".
//   - This month / Recently added / Wishlist nudge.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getItems, getOutfits, getPlanner, getWears, getWishlist, addOutfit, planOutfit, wearPieces } from '../api.js';
import { categoryOf, categoryLabel, closetCostPerWear, dollars, money, pairsWithCount } from '../closetOptions.js';
import { addDays, greeting, plainDay, seasonFor, shortDay, timeLabel, tinyDay, today as todayStr } from '../dates.js';
import { useWeather } from '../weather.js';
import { canSuggest, dayOptions, outfitReasons, pickOutfit } from '../suggest.js';
import { useNotify } from '../notify.jsx';
import WeatherIcon from '../components/WeatherIcon.jsx';

const SLOT_ORDER = ['outerwear', 'tops', 'dress', 'bottoms', 'shoes', 'accessories'];
const bySlot = list => [...list].sort((a, b) => SLOT_ORDER.indexOf(categoryOf(a)) - SLOT_ORDER.indexOf(categoryOf(b)));
const HOURS = [9, 12, 15, 18];
const hourLabel = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

const ArrowUpRight = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" /></svg>
);
const ShuffleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
);

export default function Today({ user }) {
  const navigate = useNavigate();
  const notify = useNotify();
  const weather = useWeather();
  const today = todayStr();
  const monthFirst = `${today.slice(0, 8)}01`;

  const [items, setItems] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [planner, setPlanner] = useState({ events: [], plans: [] });
  const [wornToday, setWornToday] = useState(new Set());
  const [wishes, setWishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [option, setOption] = useState(0);      // which pick is showing
  const [busy, setBusy] = useState('');         // 'wear' | 'plan'

  function loadPlanner() {
    const from = monthFirst < today ? monthFirst : today;
    return getPlanner(from, addDays(today, 5)).then(setPlanner);
  }

  useEffect(() => {
    Promise.all([
      getItems().then(setItems),
      getOutfits().then(setOutfits),
      loadPlanner(),
      getWears(today).then(rows => setWornToday(new Set(rows.map(r => r.item_id)))),
      getWishlist().then(w => setWishes(w.items))
    ])
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itemById = useMemo(() => new Map(items.map(i => [i.item_id, i])), [items]);
  const outfitById = useMemo(() => new Map(outfits.map(o => [o.outfit_id, o])), [outfits]);
  const planFor = date => {
    const plan = planner.plans.find(p => p.date === date);
    const outfit = plan && outfitById.get(plan.outfit_id);
    return outfit ? { outfit, pieces: outfit.item_ids.map(id => itemById.get(id)).filter(Boolean) } : null;
  };

  const day = weather.data ? weather.data.days[today] : null;
  const todaysEvents = planner.events.filter(e => e.date === today);
  const season = seasonFor(today);

  // Today's options: the planned outfit first (if any), then three picks
  const options = useMemo(() => {
    const list = [];
    const planned = planFor(today);
    if (planned && planned.pieces.length) list.push({ planned: planned.outfit, pieces: bySlot(planned.pieces) });
    if (canSuggest(items)) {
      dayOptions(items, { seed: today, season, high: day ? day.high : null, rain: day ? day.rain : 0 })
        .forEach(pieces => list.push({ pieces: bySlot(pieces) }));
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, outfits, planner, day, today, season]);

  const current = options.length ? options[option % options.length] : null;
  const pickCount = options.filter(o => !o.planned).length;
  const pickNumber = current && !current.planned ? options.slice(0, (option % options.length) + 1).filter(o => !o.planned).length : 0;
  const wornAll = current && current.pieces.every(i => wornToday.has(i.item_id));
  const reasons = current ? outfitReasons(current.pieces, { day, events: todaysEvents, season }) : [];

  async function wearThis() {
    if (!current || busy) return;
    setBusy('wear');
    setError('');
    try {
      const ids = current.pieces.map(i => i.item_id);
      let outfitId = current.planned && current.planned.outfit_id;
      if (!outfitId) {
        const saved = await addOutfit({ name: `Capsule pick · ${tinyDay(today)}`, occasion: 'Everyday', item_ids: ids });
        setOutfits(list => [saved, ...list]);
        outfitId = saved.outfit_id;
      }
      const result = await wearPieces(today, ids, outfitId);
      setItems(list => list.map(i => result.items.find(u => u.item_id === i.item_id) || i));
      setWornToday(set => new Set([...set, ...ids]));
      await loadPlanner();
      setOption(0); // the worn outfit is now today's plan, shown first
      notify('Logged today’s outfit. It’s on your planner too.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  // Next 5 days: the planned outfit for a day, or a pick for its weather
  const week = useMemo(() => [1, 2, 3, 4, 5].map(n => {
    const date = addDays(today, n);
    const forecast = weather.data ? weather.data.days[date] : null;
    const planned = planFor(date);
    const pieces = planned ? planned.pieces
      : canSuggest(items) ? pickOutfit(items, { seed: date, season: seasonFor(date), high: forecast ? forecast.high : null, rain: forecast ? forecast.rain : 0 })
      : [];
    return { date, forecast, planned: Boolean(planned), pieces: bySlot(pieces) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [items, outfits, planner, weather.data, today]);
  const unplanned = week.filter(d => !d.planned && d.pieces.length);

  async function planWeek() {
    if (!unplanned.length || busy) return;
    setBusy('plan');
    setError('');
    try {
      for (const d of unplanned) {
        const saved = await addOutfit({ name: `Capsule pick · ${tinyDay(d.date)}`, occasion: 'Everyday',
          item_ids: d.pieces.map(i => i.item_id) });
        setOutfits(list => [saved, ...list]);
        await planOutfit(d.date, saved.outfit_id);
      }
      await loadPlanner();
      notify(`Added ${unplanned.length} ${unplanned.length === 1 ? 'outfit' : 'outfits'} to your planner`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  // Evening swap: an event from 5 PM on, and other shoes to change into
  const evening = todaysEvents.find(e => e.time && e.time >= '17:00');
  const currentShoes = current && current.pieces.find(i => categoryOf(i) === 'shoes');
  const swapShoes = evening && currentShoes
    ? items.filter(i => categoryOf(i) === 'shoes' && i.item_id !== currentShoes.item_id)
        .sort((a, b) => (a.times_worn || 0) - (b.times_worn || 0))[0]
    : null;

  // This month / recently added / wishlist nudge
  const loggedThisMonth = planner.plans.filter(p => p.date >= monthFirst && p.date <= today).length;
  const avgCpw = closetCostPerWear(items);
  const neverWorn = items.filter(i => !Number(i.times_worn)).length;
  const recent = items.slice(0, 4);
  const nudge = wishes[0];

  const name = user ? user.username : '';

  return (
    <section className="today">
      <header className="today-head">
        <div>
          <p className="eyebrow">{plainDay(today)}</p>
          <h1 className="page-title">{greeting()}{name && <>, <em>{name}</em></>}.</h1>
        </div>
        <div className="today-actions">
          <button type="button" className="btn" onClick={() => navigate('/closet?add=1')}>+ Add a piece</button>
          <button type="button" className="btn btn-dark" onClick={() => navigate(`/planner?day=${addDays(today, 1)}`)}>
            Plan tomorrow
          </button>
        </div>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="today-grid">
        {/* ---------- Capsule's pick ---------- */}
        <article className="box pick">
          <div className="pick-top">
            <p className="eyebrow">
              {current && current.planned ? 'From your planner'
                : pickCount ? `Capsule’s pick · Option ${pickNumber} of ${pickCount}` : 'Capsule’s pick'}
            </p>
            <span className="tag">From your closet only</span>
          </div>
          <h2 className="box-title">
            {current && current.planned
              ? <>Today’s outfit: <em>{current.planned.name}</em></>
              : <>Today’s outfit, <em>picked for the weather</em></>}
          </h2>

          {loading ? (
            <p className="muted">Picking from your closet…</p>
          ) : !current ? (
            <div className="pick-empty">
              <p>Add at least a top, a bottom and a pair of shoes (or a dress and shoes) to get daily picks.</p>
              <button type="button" className="btn btn-dark" onClick={() => navigate('/closet?add=1')}>+ Add a piece</button>
            </div>
          ) : (
            <>
              <div className="pick-pieces">
                {current.pieces.map(i => (
                  <figure key={i.item_id} className="piece">
                    <div className="piece-photo"><img src={i.image_url} alt="" /></div>
                    <figcaption>
                      <span className="piece-name">{i.name}</span>
                      <span className="piece-cat">{categoryLabel(i)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>

              <p className="eyebrow pick-why-label">Why this works today</p>
              <ul className="chips">
                {reasons.map(r => <li key={r} className="chip">{r}</li>)}
              </ul>

              <div className="pick-actions">
                <button type="button" className="btn btn-dark" onClick={wearThis} disabled={Boolean(busy) || wornAll}>
                  {wornAll ? 'Worn today ✓' : busy === 'wear' ? 'Saving…' : 'Wear this'}
                </button>
                <button type="button" className="btn btn-icon" onClick={() => setOption(o => o + 1)}
                        disabled={options.length < 2}>
                  <ShuffleIcon /> Shuffle
                </button>
                <button type="button" className="btn"
                        onClick={() => navigate(`/builder?items=${current.pieces.map(i => i.item_id).join(',')}`)}>
                  Edit in builder
                </button>
              </div>
            </>
          )}
        </article>

        {/* ---------- Right column ---------- */}
        <aside className="today-side">
          <section className="box weather">
            <p className="eyebrow">Weather · Near you</p>
            {weather.status === 'ready' && day ? (
              <>
                <div className="weather-now">
                  <WeatherIcon code={weather.data.now.code} size={54} />
                  <div>
                    <p className="weather-temp">{weather.data.now.temp}°</p>
                    <p className="weather-line">{day.label} · H {day.high}° L {day.low}°</p>
                  </div>
                </div>
                <ol className="hours">
                  {HOURS.map(h => {
                    const slot = (weather.data.hours[today] || []).find(x => x.hour === h);
                    return slot ? (
                      <li key={h}>
                        <span className="hours-time">{hourLabel(h)}</span>
                        <span className="hours-temp">{slot.temp}°</span>
                        <span className="hours-rain">{slot.rain}%</span>
                      </li>
                    ) : null;
                  })}
                </ol>
              </>
            ) : weather.status === 'loading' ? (
              <p className="muted">Loading the forecast…</p>
            ) : (
              <div className="weather-off">
                <p>{weather.status === 'error' ? weather.error : 'See today’s weather here, and get picks that match it.'}</p>
                <button type="button" className="btn" onClick={weather.enable}>
                  {weather.status === 'error' ? 'Try again' : 'Use my location'}
                </button>
              </div>
            )}
          </section>

          <section className="box">
            <div className="box-head">
              <p className="eyebrow">On your calendar</p>
              <Link to={`/planner?day=${today}`} className="text-link">Open planner</Link>
            </div>
            {todaysEvents.length ? (
              <ul className="cal-list">
                {todaysEvents.map(e => (
                  <li key={e.event_id}>
                    <span className="cal-time">{e.time ? timeLabel(e.time) : 'All day'}</span>
                    <span className="cal-title">{e.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nothing on your calendar today.</p>
            )}
          </section>

          {swapShoes && (
            <section className="box swap">
              <div className="swap-photo"><img src={swapShoes.image_url} alt="" /></div>
              <div>
                <p className="eyebrow">Evening swap · {timeLabel(evening.time)}</p>
                <p className="swap-text">
                  {evening.title} at {timeLabel(evening.time)}. Trade the {currentShoes.name} for
                  your {swapShoes.name} for the evening.
                </p>
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* ---------- Next 5 days ---------- */}
      <section className="week">
        <div className="week-head">
          <h2 className="section-title">Next 5 days: <em>what to wear…</em></h2>
          <button type="button" className="text-link week-plan" onClick={planWeek}
                  disabled={!unplanned.length || Boolean(busy)}>
            {busy === 'plan' ? 'Adding…' : unplanned.length ? 'Add these to planner' : 'All planned'} <ArrowUpRight />
          </button>
        </div>
        <div className="week-days">
          {week.map(d => (
            <article key={d.date} className="box day-card">
              <div className="day-top">
                <h3 className="day-name">{shortDay(d.date)}</h3>
                {d.forecast && <span className="day-temps">{d.forecast.high}°/{d.forecast.low}°</span>}
              </div>
              <p className="eyebrow day-cond">
                {d.forecast && `${d.forecast.label} · `}
                {d.planned ? <span className="day-planned">Planned</span> : 'Capsule pick'}
              </p>
              <div className="day-thumbs">
                {d.pieces.filter(i => categoryOf(i) !== 'outerwear').slice(0, 3).map(i => (
                  <img key={i.item_id} src={i.image_url} alt="" />
                ))}
              </div>
              <p className="day-names">{d.pieces.map(i => i.name).join(' + ') || 'Add more pieces to get picks'}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- Bottom row ---------- */}
      <section className="today-bottom">
        <article className="box">
          <div className="box-head">
            <p className="eyebrow">This month</p>
            <Link to="/analytics" className="text-link">All analytics</Link>
          </div>
          <div className="month-stats">
            <div><p className="big-num">{loggedThisMonth}</p><p className="muted">{loggedThisMonth === 1 ? 'outfit' : 'outfits'} logged</p></div>
            <div><p className="big-num">{avgCpw ? money(avgCpw) : '—'}</p><p className="muted">avg cost / wear</p></div>
            <div><p className="big-num">{neverWorn}</p><p className="muted">never worn</p></div>
          </div>
        </article>

        <article className="box">
          <div className="box-head">
            <p className="eyebrow">Recently added</p>
            <Link to="/closet" className="text-link">The Closet</Link>
          </div>
          {recent.length ? (
            <div className="recent">
              {recent.map(i => <img key={i.item_id} src={i.image_url} alt={i.name} title={i.name} />)}
            </div>
          ) : <p className="muted">Nothing in your closet yet.</p>}
        </article>

        <article className="box">
          <div className="box-head">
            <p className="eyebrow">Wishlist nudge</p>
            <Link to="/wishlist" className="text-link">Wishlist</Link>
          </div>
          {nudge ? (
            <div className="nudge">
              <img src={nudge.image_url} alt="" />
              <p>
                <strong>{nudge.name}</strong>{nudge.brand ? ` by ${nudge.brand}` : ''}
                {nudge.price != null ? ` (${dollars(nudge.price)})` : ''} pairs with{' '}
                {pairsWithCount(nudge.category, items)} pieces you own.
                {nudge.notes ? ` ${nudge.notes}` : ''}
              </p>
            </div>
          ) : <p className="muted">Nothing on your wishlist yet.</p>}
        </article>
      </section>
    </section>
  );
}
