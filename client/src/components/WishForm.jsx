// WishForm.jsx - the pop-up for "+ Add to wishlist" and "Edit" on the
// Wishlist. Same look and behavior as the closet's ItemForm (Radix Dialog +
// Motion), with the wishlist's own fields: store link, priority and notes.
// Must sit inside a Radix <Dialog.Root> (see Wishlist.jsx).
import { useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { motion } from 'motion/react';
import { addWish, updateWish } from '../api.js';
import { CATEGORIES, COLORS, colorHex } from '../closetOptions.js';
import { shrinkPhoto } from '../photo.js';
import Picker from './Picker.jsx';

const PRIORITIES = [
  { value: 'high', label: 'High priority' },
  { value: 'medium', label: 'Medium priority' },
  { value: 'low', label: 'Low priority' }
];

export default function WishForm({ wish, onSaved, onClose }) {
  const editing = Boolean(wish);
  const [name, setName] = useState(wish ? wish.name : '');
  const [brand, setBrand] = useState(wish ? wish.brand || '' : '');
  const [storeUrl, setStoreUrl] = useState(wish ? wish.store_url || '' : '');
  const [price, setPrice] = useState(wish && wish.price != null ? String(wish.price) : '');
  const [category, setCategory] = useState(wish ? wish.category : 'tops');
  const [color, setColor] = useState(wish ? wish.color || '' : '');
  const [priority, setPriority] = useState(wish ? wish.priority : 'medium');
  const [notes, setNotes] = useState(wish ? wish.notes || '' : '');
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(wish ? wish.image_url : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const firstField = useRef(null);

  async function choosePhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    setError('');
    try {
      const data = await shrinkPhoto(file);
      setPhoto(data);
      setPreview(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return setError('Give the piece a name.');
    if (!editing && !photo) return setError('Add a photo of the piece.');
    const fields = {
      name: name.trim(), brand: brand.trim(), store_url: storeUrl.trim(),
      price: price === '' ? null : Number(price), category, color, priority, notes: notes.trim()
    };
    if (photo) fields.image = photo;
    setSaving(true);
    setError('');
    try {
      onSaved(editing ? await updateWish(wish.wish_id, fields) : await addWish(fields), editing);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const colorNames = COLORS.map(c => c.name);
  if (color && !colorNames.includes(color)) colorNames.push(color);

  return (
    <Dialog.Portal forceMount>
      <Dialog.Overlay asChild forceMount>
        <motion.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}>
      <Dialog.Content asChild forceMount aria-describedby={undefined}
                      onOpenAutoFocus={e => { e.preventDefault(); firstField.current?.focus(); }}>
      <motion.form className="modal" onSubmit={submit}
                   initial={{ opacity: 0, y: 28, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                   exit={{ opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.15 } }}
                   transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
        <p className="eyebrow">{editing ? 'Edit wishlist piece' : 'New wishlist piece'}</p>
        <Dialog.Title className="modal-title">
          {editing ? wish.name : <>Add to <em>the wishlist</em></>}
        </Dialog.Title>

        <div className="form-grid">
          <label className="form-photo">
            <span className="form-label">Photo</span>
            <span className="form-photo-box">
              {preview ? <img src={preview} alt="" /> : <span className="form-photo-empty">Choose a photo</span>}
            </span>
            <input type="file" accept="image/*" onChange={choosePhoto} />
            <span className="form-photo-hint">{preview ? 'Change photo' : 'JPG or PNG'}</span>
          </label>

          <div className="form-fields">
            <label>
              <span className="form-label">Name</span>
              <input ref={firstField} type="text" value={name} maxLength={100}
                     onChange={e => setName(e.target.value)} placeholder="Woven large tote" />
            </label>
            <div className="form-row">
              <label>
                <span className="form-label">Brand</span>
                <input type="text" value={brand} maxLength={50} onChange={e => setBrand(e.target.value)} placeholder="Bottega Veneta" />
              </label>
              <label>
                <span className="form-label">Price ($)</span>
                <input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="120.00" />
              </label>
            </div>
            <label>
              <span className="form-label">Store link</span>
              <input type="text" inputMode="url" value={storeUrl} maxLength={255}
                     onChange={e => setStoreUrl(e.target.value)} placeholder="bottegaveneta.com/…" />
            </label>
            <div className="form-row">
              <Picker label="Category" className="form-pick" labelClassName="form-label"
                      value={category} onChange={setCategory}
                      options={CATEGORIES.map(c => ({ value: c.value, label: c.card }))} />
              <Picker label="Color" className="form-pick" labelClassName="form-label"
                      value={color} onChange={setColor} placeholder="Choose a color"
                      options={colorNames.map(c => ({ value: c, label: c, swatch: colorHex(c) }))} />
            </div>
            <Picker label="Priority" className="form-pick" labelClassName="form-label"
                    value={priority} onChange={setPriority} options={PRIORITIES} />
            <label>
              <span className="form-label">Why you want it</span>
              <input type="text" value={notes} maxLength={500} onChange={e => setNotes(e.target.value)}
                     placeholder="For girls’ night. Works with every outerwear piece I own." />
            </label>
          </div>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-dark" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add to wishlist'}
          </button>
        </div>
      </motion.form>
      </Dialog.Content>
        </motion.div>
      </Dialog.Overlay>
    </Dialog.Portal>
  );
}
