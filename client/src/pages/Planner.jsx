// Planner.jsx - "The Planner" (Figma: The Planner/Calendar).
//   - Four numbers for the month (worn, planned ahead, repeated, events
//     still needing an outfit)
//   - A month calendar: events, the planned outfit, and the weather for the
//     next 10 days. Click a day to open it on the right.
//   - The day panel: weather advice, events (add/remove) and the planned
//     outfit (choose, swap, remove, log as worn, or build a new one).
// /app/planner?day=2026-11-18 opens on that day.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Popover } from 'radix-ui';
import { getItems, getOutfits, getPlanner, addEvent, deleteEvent, planOutfit, clearPlan, wearPieces } from '../api.js';
import { categoryOf } from '../closetOptions.js';
import { longDay, monthEnd, monthGrid, monthLabel, monthStart, parseDay, shortDay, timeLabel, today as todayStr } from '../dates.js';
import { useWeather, weatherAdvice } from '../weather.js';
import { useNotify } from '../notify.jsx';
import Picker from '../components/Picker.jsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tues', 'Wed', 'Thu', 'Fri', 'Sat'];
const SLOT_ORDER = ['outerwear', 'tops', 'dress', 'bottoms', 'shoes', 'accessories'];
const bySlot = list => [...list].sort((a, b) => SLOT_ORDER.indexOf(categoryOf(a)) - SLOT_ORDER.indexOf(categoryOf(b)));
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const Chevron = ({ dir }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);

export default function Planner() {
  const navigate = useNavigate();
  const notify = useNotify();
  const weather = useWeather();
  const today = todayStr();
  const [params] = useSearchParams();
  const startDay = isDay(params.get('day')) ? params.get('day') : today;

  const [view, setView] = useState(() => { const d = parseDay(startDay); return { year: d.getFullYear(), month: d.getMonth() }; });
  const [selected, setSelected] = useState(startDay);
  const [items, setItems] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [data, setData] = useState({ events: [], plans: [] });
  const [error, setError] = useState('');

  const from = monthStart(view.year, view.month);
  const to = monthEnd(view.year, view.month);

  useEffect(() => {
    Promise.all([getItems(), getOutfits()])
      .then(([i, o]) => { setItems(i); setOutfits(o); })
      .catch(err => setError(err.message));
  }, []);

  function reload() {
    return getPlanner(from, to).then(setData).catch(err => setError(err.message));
  }
  useEffect(() => { reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [from, to]);

  function changeMonth(step) {
    setView(v => {
      const d = new Date(v.year, v.month + step, 1);
      const next = { year: d.getFullYear(), month: d.getMonth() };
      const todayDate = parseDay(today);
      // Select today in the current month, otherwise the 1st
      setSelected(todayDate.getFullYear() === next.year && todayDate.getMonth() === next.month
        ? today : monthStart(next.year, next.month));
      return next;
    });
  }

  const itemById = useMemo(() => new Map(items.map(i => [i.item_id, i])), [items]);
  const outfitById = useMemo(() => new Map(outfits.map(o => [o.outfit_id, o])), [outfits]);
  const eventsOn = date => data.events.filter(e => e.date === date);
  const planOn = date => {
    const plan = data.plans.find(p => p.date === date);
    return plan ? outfitById.get(plan.outfit_id) || null : null;
  };
  const piecesOf = outfit => (outfit ? bySlot(outfit.item_ids.map(id => itemById.get(id)).filter(Boolean)) : []);
  const forecastFor = date => (weather.data ? weather.data.days[date] : null);

  // The four numbers at the top
  const stats = useMemo(() => {
    const worn = data.plans.filter(p => p.date <= today).length;
    const ahead = data.plans.filter(p => p.date > today).length;
    const uses = {};
    data.plans.forEach(p => { uses[p.outfit_id] = (uses[p.outfit_id] || 0) + 1; });
    const repeated = Object.values(uses).filter(n => n > 1).length;
    const planned = new Set(data.plans.map(p => p.date));
    const needOutfit = data.events.filter(e => e.date >= today && !planned.has(e.date)).length;
    return { worn, ahead, repeated, needOutfit };
  }, [data, today]);

  const weeks = monthGrid(view.year, view.month);

  return (
    <section className="planner">
      <header className="page-head">
        <div>
          <h1 className="page-title">The <em>Planner</em></h1>
          <p className="page-sub">Schedule outfits for real days and events. Pick a day to plan it.</p>
        </div>
        <div className="month-nav">
          <button type="button" className="icon-btn" onClick={() => changeMonth(-1)} aria-label="Previous month"><Chevron dir="left" /></button>
          <h2 className="month-title">{monthLabel(view.year, view.month)}</h2>
          <button type="button" className="icon-btn" onClick={() => changeMonth(1)} aria-label="Next month"><Chevron dir="right" /></button>
        </div>
      </header>

      <div className="stat-row">
        <div className="stat"><p className="stat-num">{stats.worn}</p><p className="stat-label">outfits worn so far this month</p></div>
        <div className="stat"><p className="stat-num">{stats.ahead}</p><p className="stat-label">days planned ahead</p></div>
        <div className="stat"><p className="stat-num">{stats.repeated}</p><p className="stat-label">outfits repeated this month</p></div>
        <div className="stat stat-dark"><p className="stat-num">{stats.needOutfit}</p><p className="stat-label">upcoming events with no outfit</p></div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="planner-grid">
        <div className="calendar-wrap">
          <div className="calendar" role="grid" aria-label={monthLabel(view.year, view.month)}>
            <div className="cal-row cal-weekdays" role="row">
              {WEEKDAYS.map(w => <span key={w} role="columnheader">{w}</span>)}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} className="cal-row" role="row">
                {week.map((date, di) => {
                  if (!date) return <span key={di} className="cal-cell is-blank" role="gridcell" />;
                  const events = eventsOn(date);
                  const outfit = planOn(date);
                  const pieces = piecesOf(outfit);
                  const forecast = forecastFor(date);
                  const cls = ['cal-cell', date === selected && 'is-selected', date < today && 'is-past'].filter(Boolean).join(' ');
                  return (
                    <button key={date} type="button" className={cls} role="gridcell" aria-selected={date === selected}
                            aria-label={`${longDay(date)}${events.length ? `, ${events.length} events` : ''}${outfit ? `, outfit: ${outfit.name}` : ''}`}
                            onClick={() => setSelected(date)}>
                      <span className="cal-top">
                        <span className={date === today ? 'cal-num is-today' : 'cal-num'}>{parseDay(date).getDate()}</span>
                        {forecast && <span className="cal-weather">{forecast.high}° {forecast.label.toLowerCase()}</span>}
                      </span>
                      {events.slice(0, 2).map(e => (
                        <span key={e.event_id} className="cal-event">{e.title}{e.time ? ` ${timeLabel(e.time)}` : ''}</span>
                      ))}
                      {events.length > 2 && <span className="cal-more">+{events.length - 2} more</span>}
                      {outfit ? (
                        <span className="cal-outfit">
                          {pieces[0] && <img src={(pieces.find(p => categoryOf(p) !== 'shoes') || pieces[0]).image_url} alt="" />}
                          <span className="cal-outfit-name">{outfit.name}</span>
                        </span>
                      ) : events.length && date >= today ? (
                        <span className="cal-needs">Needs outfit</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="cal-legend">
            <span><i className="legend-dot" /> Today</span>
            <span><i className="legend-event">Event</i> From your calendar</span>
            <span><i className="legend-outfit" /> Planned or worn outfit</span>
            <span className="muted">{weather.status === 'ready' ? 'Weather shows 10 days out' : (
              <button type="button" className="text-link" onClick={weather.enable}>Show the weather on the calendar</button>
            )}</span>
          </div>
        </div>

        <DayPanel
          key={selected}
          date={selected} today={today}
          events={eventsOn(selected)}
          outfit={planOn(selected)} pieces={piecesOf(planOn(selected))}
          outfits={outfits} itemById={itemById}
          forecast={forecastFor(selected)}
          onChanged={reload}
          onError={setError}
          onItems={updated => setItems(list => list.map(i => updated.find(u => u.item_id === i.item_id) || i))}
          notify={notify}
          navigate={navigate}
        />
      </div>
    </section>
  );
}

function DayPanel({ date, today, events, outfit, pieces, outfits, itemById, forecast, onChanged, onError, onItems, notify, navigate }) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);

  async function run(action, message) {
    setBusy(true);
    onError('');
    try {
      await action();
      await onChanged();
      if (message) notify(message);
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function add(e) {
    e.preventDefault();
    if (!title.trim()) return;
    run(async () => {
      await addEvent({ date, title: title.trim(), time: time || undefined });
      setTitle(''); setTime('');
    }, `Added “${title.trim()}” to ${shortDay(date)}`);
  }

  const choose = id => run(() => planOutfit(date, Number(id)), `Planned “${outfits.find(o => o.outfit_id === Number(id)).name}” for ${shortDay(date)}`);

  return (
    <aside className="box day-panel" aria-live="polite">
      <p className="eyebrow">{date === today ? 'Today' : date < today ? 'Past day' : 'Planning'}</p>
      <h2 className="day-title">{longDay(date)}</h2>

      {forecast && (
        <div className="advice">
          <p className="advice-head">{forecast.high}°F · {forecast.label}</p>
          <p>{weatherAdvice(forecast)}</p>
        </div>
      )}

      <p className="eyebrow panel-label">Events</p>
      {events.length ? (
        <ul className="event-list">
          {events.map(e => (
            <li key={e.event_id}>
              <span className="event-title">{e.title}{e.time && <span className="event-time"> {timeLabel(e.time)}</span>}</span>
              <button type="button" className="circle-btn" disabled={busy}
                      onClick={() => run(() => deleteEvent(e.event_id), `Removed “${e.title}”`)}
                      aria-label={`Remove ${e.title}`} title="Remove event">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                     strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">No events on this day.</p>}

      <form className="event-add" onSubmit={add}>
        <input type="text" value={title} maxLength={100} placeholder="Add an event" aria-label="Event name"
               onChange={e => setTitle(e.target.value)} />
        <input type="time" value={time} aria-label="Event time (optional)" onChange={e => setTime(e.target.value)} />
        <button type="submit" className="btn" disabled={busy || !title.trim()}>Add</button>
      </form>

      <p className="eyebrow panel-label">Planned outfit</p>
      {outfit ? (
        <div className="planned">
          <div className="planned-photos">
            {pieces.slice(0, 4).map(i => <img key={i.item_id} src={i.image_url} alt={i.name} title={i.name} />)}
          </div>
          <p className="planned-name">{outfit.name}</p>
          <div className="planned-actions">
            <Popover.Root open={swapOpen} onOpenChange={setSwapOpen}>
              <Popover.Trigger className="btn" disabled={busy || outfits.length < 2}>Swap</Popover.Trigger>
              <Popover.Portal>
                <Popover.Content className="note-pop swap-pop" side="top" align="start" sideOffset={8} collisionPadding={12}>
                  <p className="note-eyebrow">Swap for</p>
                  <ul className="swap-list">
                    {outfits.filter(o => o.outfit_id !== outfit.outfit_id).map(o => (
                      <li key={o.outfit_id}>
                        <button type="button" onClick={() => { setSwapOpen(false); choose(o.outfit_id); }}>
                          <span className="swap-thumbs">
                            {o.item_ids.slice(0, 3).map(id => itemById.get(id)).filter(Boolean)
                              .map(i => <img key={i.item_id} src={i.image_url} alt="" />)}
                          </span>
                          <span className="swap-name">{o.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Popover.Arrow className="note-arrow" width={14} height={7} />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
            <button type="button" className="btn btn-faint" disabled={busy}
                    onClick={() => run(() => clearPlan(date), `Cleared ${shortDay(date)}`)}>Remove</button>
          </div>
          {date <= today && (
            <button type="button" className="text-link planned-worn" disabled={busy}
                    onClick={() => run(async () => {
                      const result = await wearPieces(date, outfit.item_ids, outfit.outfit_id);
                      onItems(result.items);
                    }, `Logged “${outfit.name}” as worn`)}>
              Log it as worn
            </button>
          )}
        </div>
      ) : (
        <div className="planned-empty">
          <p className="muted">No outfit planned yet.</p>
          {outfits.length > 0 && (
            <Picker label="Choose a saved outfit" className="form-pick" labelClassName="form-label"
                    value="" onChange={choose} placeholder="Pick one…"
                    options={outfits.map(o => ({ value: String(o.outfit_id), label: o.name }))} />
          )}
          <button type="button" className="btn btn-dark" onClick={() => navigate(`/builder?for=${date}`)}>
            Build a new outfit
          </button>
        </div>
      )}
    </aside>
  );
}
