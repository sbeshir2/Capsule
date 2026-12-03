// Wishlist.jsx - "The Wishlist" (Figma: Wishlist).
// Pieces the user is thinking about buying. Each one is checked against
// the closet: how many pieces it pairs with, its cost per wear at 30 wears
// compared with the closet average, and whether it adds a new color.
// "Bought? Move to closet" copies it into The Closet.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, ToggleGroup } from 'radix-ui';
import { AnimatePresence, motion } from 'motion/react';
import { getItems, getWishlist, setPriceAlert, moveWishToCloset, deleteWish } from '../api.js';
import { closetCostPerWear, dollars, isNeutral, money, pairsWithCount } from '../closetOptions.js';
import { useNotify } from '../notify.jsx';
import WishForm from '../components/WishForm.jsx';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'high', label: 'High priority' },
  { value: 'under100', label: 'Under $100' }
];
const WEARS_TARGET = 30;

const TabInk = () => (
  <motion.span layoutId="wishlist-tab-ink" className="tab-ink"
               transition={{ type: 'spring', stiffness: 520, damping: 42 }} />
);

// "https://www.bottegaveneta.com/en-us/..." -> "bottegaveneta.com"
function storeName(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return ''; }
}

export default function Wishlist() {
  const notify = useNotify();
  const [wishes, setWishes] = useState([]);
  const [movedCount, setMovedCount] = useState(0);
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');
  const [formFor, setFormFor] = useState(null);   // null | 'new' | wish
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getWishlist(), getItems()])
      .then(([w, i]) => { setWishes(w.items); setMovedCount(w.moved_count); setItems(i); })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const avgCpw = closetCostPerWear(items);
  const closetColors = useMemo(() => new Set(items.map(i => String(i.color || '').toLowerCase())), [items]);

  const shown = wishes.filter(w =>
    filter === 'all' || (filter === 'high' && w.priority === 'high') ||
    (filter === 'under100' && w.price != null && Number(w.price) < 100));

  const total = wishes.reduce((s, w) => s + (Number(w.price) || 0), 0);
  const alertsOn = wishes.filter(w => w.price_alert).length;

  function handleSaved(saved, wasEditing) {
    setWishes(list => wasEditing ? list.map(w => (w.wish_id === saved.wish_id ? saved : w)) : [saved, ...list]);
    setFormFor(null);
    notify(wasEditing ? `Saved changes to “${saved.name}”` : `Added “${saved.name}” to your wishlist`);
  }

  async function toggleAlert(wish) {
    setError('');
    try {
      const saved = await setPriceAlert(wish.wish_id, !wish.price_alert);
      setWishes(list => list.map(w => (w.wish_id === saved.wish_id ? saved : w)));
      notify(saved.price_alert ? `Price alert on for “${wish.name}”` : `Price alert off for “${wish.name}”`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function move(wish) {
    setError('');
    try {
      const { item } = await moveWishToCloset(wish.wish_id);
      setWishes(list => list.filter(w => w.wish_id !== wish.wish_id));
      setMovedCount(n => n + 1);
      setItems(list => [item, ...list]);
      notify(`Moved “${wish.name}” to your closet`);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  async function remove(wish) {
    setError('');
    try {
      await deleteWish(wish.wish_id);
      setWishes(list => list.filter(w => w.wish_id !== wish.wish_id));
      notify(`Removed “${wish.name}” from your wishlist`);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  return (
    <section className="wishlist">
      <header className="page-head">
        <div>
          <h1 className="page-title">The <em>Wishlist</em></h1>
          <p className="page-sub">Pieces you’re considering. Capsule checks each one against what you already own before it joins The Closet.</p>
          <ToggleGroup.Root type="single" className="tabs wish-tabs" aria-label="Show" value={filter}
                            onValueChange={v => { if (v) setFilter(v); }}>
            {FILTERS.map(f => (
              <ToggleGroup.Item key={f.value} value={f.value} className="tab">
                {filter === f.value && <TabInk />}
                <span className="tab-text">{f.label}</span>
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
        </div>
        <button type="button" className="btn btn-dark btn-add" onClick={() => setFormFor('new')}>+ Add to wishlist</button>
      </header>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="wish-grid">
        <div className="wish-list">
          {loading ? <p className="muted">Loading your wishlist…</p>
            : !wishes.length ? (
              <div className="closet-empty">
                <h2>Your wishlist is empty</h2>
                <p>Add a piece you’re thinking about, and Capsule will check it against your closet.</p>
                <button type="button" className="btn btn-dark" onClick={() => setFormFor('new')}>+ Add to wishlist</button>
              </div>
            ) : !shown.length ? <p className="muted">Nothing on your wishlist fits this filter.</p>
            : (
              <AnimatePresence mode="popLayout">
                {shown.map(w => (
                  <WishCard key={w.wish_id} wish={w}
                            pairs={pairsWithCount(w.category, items)}
                            avgCpw={avgCpw}
                            newColor={w.color && !closetColors.has(w.color.toLowerCase()) && !isNeutral(w.color)}
                            onEdit={setFormFor} onAlert={toggleAlert} onMove={move} onRemove={remove} />
                ))}
              </AnimatePresence>
            )}
        </div>

        <aside className="wish-side">
          <section className="box">
            <p className="eyebrow summary-label">Summary</p>
            <dl className="summary">
              <div><dt>Pieces</dt><dd>{wishes.length}</dd></div>
              <div><dt>Total if you bought all</dt><dd>{dollars(total)}</dd></div>
              <div><dt>Price alerts on</dt><dd>{alertsOn}</dd></div>
              <div><dt>Moved to closet</dt><dd>{movedCount}</dd></div>
            </dl>
          </section>

          <section className="box">
            <h2 className="box-title"><em>Before you purchase, Capsule checks</em></h2>
            <ol className="checks">
              <li><span>01</span>Does it pair with 3 or more pieces you already own?</li>
              <li><span>02</span>Does it fill a gap, like a category or color your closet is missing?</li>
              <li><span>03</span>Does it fit the style you picked in the quiz?</li>
              <li><span>04</span>Will its cost per wear land under your {avgCpw ? money(avgCpw) : 'closet'} average?</li>
            </ol>
            <Link to="/analytics" className="text-link">See closet gaps in Analytics →</Link>
          </section>
        </aside>
      </div>

      <Dialog.Root open={formFor !== null} onOpenChange={open => { if (!open) setFormFor(null); }}>
        <AnimatePresence>
          {formFor && (
            <WishForm key={formFor === 'new' ? 'new' : formFor.wish_id}
                      wish={formFor === 'new' ? null : formFor}
                      onSaved={handleSaved} onClose={() => setFormFor(null)} />
          )}
        </AnimatePresence>
      </Dialog.Root>
    </section>
  );
}

function WishCard({ wish, pairs, avgCpw, newColor, onEdit, onAlert, onMove, onRemove, ref }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState('');
  const price = wish.price != null ? Number(wish.price) : null;
  const perWear = price != null ? price / WEARS_TARGET : null;
  const store = wish.store_url ? storeName(wish.store_url) : '';

  async function act(kind, fn) {
    setBusy(kind);
    try { await fn(); }
    catch { setBusy(''); setConfirming(false); }
  }

  return (
    <motion.article ref={ref} layout className="box wish"
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}>
      <div className="wish-photo"><img src={wish.image_url} alt="" /></div>

      <div className="wish-body">
        <div className="wish-top">
          <div>
            <h2 className="wish-name">{wish.name}</h2>
            <p className="wish-meta">
              {wish.brand}{wish.brand && store ? ' · ' : ''}
              {store && <a href={wish.store_url} target="_blank" rel="noopener noreferrer">{store}</a>}
            </p>
          </div>
          <div className="wish-price">
            <p>{price != null ? dollars(price) : '—'}</p>
            <span className={`priority priority-${wish.priority}`}>{wish.priority} priority</span>
          </div>
        </div>

        <ul className="chips">
          <li className="chip">Pairs with <strong>{pairs} pieces</strong> you own</li>
          {perWear != null && <li className="chip">Est. <strong>{money(perWear)}/wear</strong> at {WEARS_TARGET} wears</li>}
          {newColor ? <li className="chip chip-strong">Adds an accent color</li>
            : perWear != null && avgCpw ? (
              <li className="chip chip-strong">{perWear > avgCpw ? 'Over' : 'Under'} your {money(avgCpw)} average</li>
            ) : null}
        </ul>

        {wish.notes && <p className="wish-notes">{wish.notes}</p>}

        {confirming ? (
          <div className="wish-actions">
            <span className="muted">Remove from your wishlist?</span>
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={Boolean(busy)}>Keep</button>
            <button type="button" className="btn btn-dark" onClick={() => act('remove', () => onRemove(wish))} disabled={Boolean(busy)}>
              {busy === 'remove' ? 'Removing…' : 'Yes, remove'}
            </button>
          </div>
        ) : (
          <div className="wish-actions">
            <button type="button" className="btn btn-dark" onClick={() => act('move', () => onMove(wish))} disabled={Boolean(busy)}>
              {busy === 'move' ? 'Moving…' : 'Bought? Move to closet'}
            </button>
            <button type="button" className={wish.price_alert ? 'btn btn-on' : 'btn'} aria-pressed={Boolean(wish.price_alert)}
                    onClick={() => onAlert(wish)} disabled={Boolean(busy)}>
              {wish.price_alert ? 'Price alert on' : 'Price alert off'}
            </button>
            <button type="button" className="btn" onClick={() => onEdit(wish)} disabled={Boolean(busy)}>Edit</button>
            <button type="button" className="btn btn-faint" onClick={() => setConfirming(true)} disabled={Boolean(busy)}>Remove</button>
          </div>
        )}
      </div>
    </motion.article>
  );
}
