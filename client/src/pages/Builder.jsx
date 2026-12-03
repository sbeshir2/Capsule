// Builder.jsx - "Outfit Builder" (there's no Figma frame for it, so it uses
// the same boxes, tabs and type as the other screens).
//
//   Left:  the closet, filtered by category; click pieces to add/remove them
//   Right: the outfit being built: name, occasion, Save
//   Below: saved outfits, each with Edit, Wear today, Plan and Delete
//
// Other screens open it with a few things already chosen:
//   /app/builder?items=4,9,12   start with these pieces (Today, Analytics)
//   /app/builder?edit=7         edit saved outfit 7
//   /app/builder?for=2026-11-20 plan the saved outfit for that day (Planner)
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Popover, ToggleGroup } from 'radix-ui';
import { AnimatePresence, motion } from 'motion/react';
import { getItems, getOutfits, addOutfit, updateOutfit, deleteOutfit, planOutfit, wearPieces } from '../api.js';
import { CATEGORIES, categoryOf, categoryLabel } from '../closetOptions.js';
import { addDays, longDay, shortDay, today as todayStr } from '../dates.js';
import { useNotify } from '../notify.jsx';
import Picker from '../components/Picker.jsx';

export const OCCASIONS = ['Everyday', 'Work', 'Weekend', 'Date night', 'Going out', 'Travel', 'Event', 'Workout'];
const SLOT_ORDER = ['outerwear', 'tops', 'dress', 'bottoms', 'shoes', 'accessories'];
const bySlot = list => [...list].sort((a, b) => SLOT_ORDER.indexOf(categoryOf(a)) - SLOT_ORDER.indexOf(categoryOf(b)));
const MAX_PIECES = 12;

const TabInk = () => (
  <motion.span layoutId="builder-tab-ink" className="tab-ink"
               transition={{ type: 'spring', stiffness: 520, damping: 42 }} />
);
const Tick = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
const Cross = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
       strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
);

export default function Builder() {
  const navigate = useNavigate();
  const notify = useNotify();
  const [params, setParams] = useSearchParams();
  const today = todayStr();
  const planFor = params.get('for');

  const [items, setItems] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');

  // The outfit being built
  const [chosen, setChosen] = useState([]);           // item ids, in the order picked
  const [name, setName] = useState('');
  const [occasion, setOccasion] = useState('');
  const [editing, setEditing] = useState(null);       // the saved outfit being edited
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([getItems(), getOutfits()])
      .then(([itemList, outfitList]) => {
        setItems(itemList);
        setOutfits(outfitList);
        const ids = new Set(itemList.map(i => i.item_id));
        const editId = Number(params.get('edit'));
        const toEdit = editId && outfitList.find(o => o.outfit_id === editId);
        if (toEdit) startEdit(toEdit);
        else if (params.get('items')) {
          setChosen(params.get('items').split(',').map(Number).filter(id => ids.has(id)).slice(0, MAX_PIECES));
        }
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itemById = useMemo(() => new Map(items.map(i => [i.item_id, i])), [items]);
  const chosenItems = bySlot(chosen.map(id => itemById.get(id)).filter(Boolean));

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i =>
      (category === 'all' || categoryOf(i) === category) &&
      (!q || i.name.toLowerCase().includes(q) || (i.brand || '').toLowerCase().includes(q)));
  }, [items, category, search]);

  function toggle(id) {
    setChosen(list => list.includes(id) ? list.filter(x => x !== id)
      : list.length >= MAX_PIECES ? list : [...list, id]);
  }

  function startEdit(outfit) {
    setEditing(outfit);
    setChosen(outfit.item_ids);
    setName(outfit.name);
    setOccasion(outfit.occasion || '');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function reset() {
    setEditing(null);
    setChosen([]);
    setName('');
    setOccasion('');
    setError('');
    if (params.toString()) setParams({}, { replace: true });
  }

  async function save(e) {
    e.preventDefault();
    if (!chosen.length) return setError('Pick at least one piece.');
    if (!name.trim()) return setError('Give the outfit a name.');
    setSaving(true);
    setError('');
    const fields = { name: name.trim(), occasion, item_ids: chosen };
    try {
      if (editing) {
        const saved = await updateOutfit(editing.outfit_id, fields);
        setOutfits(list => list.map(o => (o.outfit_id === saved.outfit_id ? saved : o)));
        notify(`Saved changes to “${saved.name}”`);
        reset();
      } else {
        const saved = await addOutfit(fields);
        setOutfits(list => [saved, ...list]);
        if (planFor) {
          await planOutfit(planFor, saved.outfit_id);
          notify(`Saved “${saved.name}” and planned it for ${shortDay(planFor)}`);
          navigate(`/planner?day=${planFor}`);
          return;
        }
        notify(`Saved “${saved.name}”`);
        reset();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function wearToday(outfit) {
    try {
      const result = await wearPieces(today, outfit.item_ids, outfit.outfit_id);
      setItems(list => list.map(i => result.items.find(u => u.item_id === i.item_id) || i));
      notify(`Wearing “${outfit.name}” today. It’s on your planner.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function planOn(outfit, date) {
    try {
      await planOutfit(date, outfit.outfit_id);
      notify(`Planned “${outfit.name}” for ${shortDay(date)}`);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  async function remove(outfit) {
    try {
      await deleteOutfit(outfit.outfit_id);
      setOutfits(list => list.filter(o => o.outfit_id !== outfit.outfit_id));
      if (editing && editing.outfit_id === outfit.outfit_id) reset();
      notify(`Deleted “${outfit.name}”`);
    } catch (err) {
      setError(err.message);
    }
  }

  const countIn = value => items.filter(i => categoryOf(i) === value).length;

  return (
    <section className="builder">
      <header className="page-head">
        <div>
          <p className="eyebrow">{outfits.length} saved {outfits.length === 1 ? 'outfit' : 'outfits'}</p>
          <h1 className="page-title">Outfit <em>Builder</em></h1>
          <p className="page-sub">Put pieces from your closet together, then save the outfit to wear or plan it.</p>
        </div>
      </header>

      {planFor && !editing && (
        <p className="banner">Building an outfit for <strong>{longDay(planFor)}</strong>. Saving it puts it on your planner.</p>
      )}

      <div className="builder-grid">
        {/* ---------- The closet ---------- */}
        <section className="box builder-closet">
          <div className="builder-tools">
            <label className="filter builder-search">
              <span className="filter-label">Search your closet</span>
              <input type="search" value={search} placeholder="Name or brand" onChange={e => setSearch(e.target.value)} />
            </label>
          </div>
          <ToggleGroup.Root type="single" className="tabs" aria-label="Category" value={category}
                            onValueChange={v => { if (v) setCategory(v); }}>
            <ToggleGroup.Item value="all" className="tab">
              {category === 'all' && <TabInk />}
              <span className="tab-text">All <span className="tab-count">{items.length}</span></span>
            </ToggleGroup.Item>
            {CATEGORIES.map(c => (
              <ToggleGroup.Item key={c.value} value={c.value} className="tab">
                {category === c.value && <TabInk />}
                <span className="tab-text">{c.label} <span className="tab-count">{countIn(c.value)}</span></span>
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>

          {loading ? <p className="muted">Loading your closet…</p>
            : !items.length ? <p className="muted">Your closet is empty. Add pieces in The Closet first.</p>
            : !shown.length ? <p className="muted">Nothing here matches.</p>
            : (
              <div className="tile-grid">
                {shown.map(i => {
                  const on = chosen.includes(i.item_id);
                  return (
                    <button key={i.item_id} type="button" className={on ? 'tile is-on' : 'tile'}
                            aria-pressed={on} onClick={() => toggle(i.item_id)}>
                      <span className="tile-photo">
                        <img src={i.image_url} alt="" loading="lazy" />
                        <span className="tile-check" aria-hidden="true">{on && <Tick />}</span>
                      </span>
                      <span className="tile-name">{i.name}</span>
                      <span className="tile-cat">{categoryLabel(i)}</span>
                    </button>
                  );
                })}
              </div>
            )}
        </section>

        {/* ---------- The outfit being built ---------- */}
        <form className="box builder-panel" onSubmit={save}>
          <p className="eyebrow">{editing ? 'Editing outfit' : 'Your outfit'}</p>
          <h2 className="box-title">{editing ? <em>{editing.name}</em> : <>New <em>outfit</em></>}</h2>

          {chosenItems.length ? (
            <ul className="chosen">
              <AnimatePresence initial={false}>
                {chosenItems.map(i => (
                  <motion.li key={i.item_id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
                             exit={{ opacity: 0, x: 12, transition: { duration: 0.12 } }}>
                    <img src={i.image_url} alt="" />
                    <span className="chosen-text">
                      <span className="chosen-name">{i.name}</span>
                      <span className="chosen-cat">{categoryLabel(i)}</span>
                    </span>
                    <button type="button" className="icon-btn" onClick={() => toggle(i.item_id)}
                            aria-label={`Take ${i.name} out of the outfit`}><Cross /></button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <p className="chosen-empty">Tap pieces from your closet to add them here.</p>
          )}

          <div className="form-fields builder-fields">
            <label>
              <span className="form-label">Name</span>
              <input type="text" value={name} maxLength={100} placeholder="Office, rainy day…"
                     onChange={e => setName(e.target.value)} />
            </label>
            <Picker label="Occasion" className="form-pick" labelClassName="form-label"
                    value={occasion} onChange={setOccasion} placeholder="Choose an occasion"
                    options={OCCASIONS.map(o => ({ value: o, label: o }))} />
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="builder-actions">
            <button type="button" className="btn" onClick={reset} disabled={saving}>
              {editing ? 'Cancel' : 'Clear'}
            </button>
            <button type="submit" className="btn btn-dark" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : planFor ? 'Save & plan it' : 'Save outfit'}
            </button>
          </div>
        </form>
      </div>

      {/* ---------- Saved outfits ---------- */}
      <section className="saved">
        <h2 className="section-title">Saved <em>outfits</em></h2>
        {!loading && !outfits.length && (
          <p className="muted">No saved outfits yet. Build one above and it will show up here.</p>
        )}
        <div className="outfit-grid">
          <AnimatePresence mode="popLayout">
            {outfits.map(o => (
              <OutfitCard key={o.outfit_id} outfit={o} pieces={bySlot(o.item_ids.map(id => itemById.get(id)).filter(Boolean))}
                          onEdit={startEdit} onWear={wearToday} onPlan={planOn} onDelete={remove}
                          defaultDay={addDays(today, 1)} />
            ))}
          </AnimatePresence>
        </div>
      </section>
    </section>
  );
}

function OutfitCard({ outfit, pieces, onEdit, onWear, onPlan, onDelete, defaultDay, ref }) {
  const [confirming, setConfirming] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [day, setDay] = useState(defaultDay);
  const [busy, setBusy] = useState(false);

  async function plan(e) {
    e.preventDefault();
    if (!day) return;
    setBusy(true);
    try { await onPlan(outfit, day); setPlanOpen(false); }
    catch { /* message shown on the page */ }
    finally { setBusy(false); }
  }

  return (
    <motion.article ref={ref} layout className="box outfit-card"
                    initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}>
      <div className={`mosaic mosaic-${Math.min(pieces.length, 4)}`}>
        {pieces.slice(0, 4).map(i => <img key={i.item_id} src={i.image_url} alt="" loading="lazy" />)}
      </div>
      <h3 className="outfit-name">{outfit.name}</h3>
      <p className="outfit-meta">
        {[outfit.occasion, `${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'}`].filter(Boolean).join(' · ')}
      </p>

      {confirming ? (
        <div className="outfit-actions">
          <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep</button>
          <button type="button" className="btn btn-dark" onClick={() => onDelete(outfit)}>Yes, delete</button>
        </div>
      ) : (
        <div className="outfit-actions">
          <button type="button" className="btn" onClick={() => onWear(outfit)}>Wear today</button>
          <Popover.Root open={planOpen} onOpenChange={setPlanOpen}>
            <Popover.Trigger className="btn">Plan</Popover.Trigger>
            <Popover.Portal>
              <Popover.Content className="note-pop plan-pop" side="top" align="center" sideOffset={8} collisionPadding={12}>
                <form onSubmit={plan}>
                  <p className="note-eyebrow">Plan “{outfit.name}”</p>
                  <label className="plan-day">
                    <span className="form-label">Day</span>
                    <input type="date" value={day} min={todayStr()} onChange={e => setDay(e.target.value)} required />
                  </label>
                  <p className="muted plan-hint">If that day already has an outfit, this one replaces it.</p>
                  <div className="note-foot">
                    <Popover.Close className="btn" type="button">Cancel</Popover.Close>
                    <button type="submit" className="btn btn-dark" disabled={busy}>{busy ? 'Planning…' : 'Plan it'}</button>
                  </div>
                </form>
                <Popover.Arrow className="note-arrow" width={14} height={7} />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
          <button type="button" className="btn" onClick={() => onEdit(outfit)}>Edit</button>
          <button type="button" className="btn btn-faint" onClick={() => setConfirming(true)}
                  aria-label={`Delete ${outfit.name}`}>Delete</button>
        </div>
      )}
    </motion.article>
  );
}
