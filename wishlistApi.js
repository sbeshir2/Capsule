// =====================================================================
// wishlistApi.js - the Wishlist screen. Mounted at /api by server.js.
//
//   GET    /api/wishlist            -> { items, moved_count }
//   POST   /api/wishlist            -> add a piece (with a photo)
//   PUT    /api/wishlist/:id        -> change a piece (photo optional)
//   PATCH  /api/wishlist/:id/alert  -> turn the price alert on/off { on }
//   POST   /api/wishlist/:id/move   -> "Bought? Move to closet": copies it
//                                     into The Closet and returns the new piece
//   DELETE /api/wishlist/:id        -> remove it (and its photo)
// =====================================================================

const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const pool = require('./db');
const { waitForDatabase } = require('./dbUpgrades');
const { UPLOAD_DIR, CATEGORIES, savePhoto, removePhoto, findItem, safe } = require('./closetApi');

const router = express.Router();
const OWN_PATHS = ['/wishlist'];
router.use(OWN_PATHS, express.json({ limit: '8mb' }));      // photos come inside the JSON
router.use(OWN_PATHS, (req, res, next) => {
  if (req.session.user) return next();
  res.status(401).json({ error: 'Please log in.' });
});
router.use(OWN_PATHS, waitForDatabase);

const PRIORITIES = ['low', 'medium', 'high'];
const WISH_COLUMNS = `wish_id, item_name AS name, brand, category, color, store_url, image_url,
  price, priority, notes, price_alert, added_at`;

const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);

function readWishFields(body) {
  const name = text(body.name, 100);
  if (!name) return { error: 'Give the piece a name.' };

  const category = text(body.category, 20);
  if (!CATEGORIES.includes(category) || category === 'coats') return { error: 'Choose a category.' };

  let price = null;
  if (body.price !== null && body.price !== undefined && body.price !== '') {
    price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 999999.99) {
      return { error: 'Enter the price as a number, like 120 or 59.99.' };
    }
  }

  // Only real web links, so a stored link can never run code when clicked
  let storeUrl = text(body.store_url, 255) || null;
  if (storeUrl) {
    if (!/^https?:\/\//i.test(storeUrl)) storeUrl = `https://${storeUrl}`;
    try {
      const u = new URL(storeUrl);
      if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) throw new Error();
    } catch {
      return { error: 'Enter the store link like zara.com or https://www.zara.com/...' };
    }
  }

  return {
    fields: {
      name,
      category,
      brand: text(body.brand, 50) || null,
      color: text(body.color, 30) || null,
      store_url: storeUrl,
      price,
      priority: PRIORITIES.includes(body.priority) ? body.priority : 'medium',
      notes: text(body.notes, 500) || null
    }
  };
}

async function findWish(userId, wishId) {
  const [rows] = await pool.query(
    `SELECT ${WISH_COLUMNS} FROM wishlist WHERE wish_id = ? AND user_id = ? AND moved_at IS NULL`,
    [wishId, userId]);
  return rows[0] || null;
}

// Copies a saved photo to a new file for the same user, so the closet piece
// and the (hidden) wishlist row never share one file
async function copyPhoto(userId, imageUrl) {
  const match = /^\/uploads\/(u\d+-\d+-[a-f0-9]+\.(jpg|png|webp))$/.exec(String(imageUrl || ''));
  if (!match) throw new Error('This piece has no photo to copy.');
  const fileName = `u${userId}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${match[2]}`;
  await fs.copyFile(path.join(UPLOAD_DIR, match[1]), path.join(UPLOAD_DIR, fileName));
  return `/uploads/${fileName}`;
}

router.get('/wishlist', safe(async (req, res) => {
  const userId = req.session.user.id;
  const [items] = await pool.query(
    `SELECT ${WISH_COLUMNS} FROM wishlist WHERE user_id = ? AND moved_at IS NULL
     ORDER BY FIELD(priority, 'high', 'medium', 'low'), added_at DESC, wish_id DESC`, [userId]);
  const [[{ moved }]] = await pool.query(
    'SELECT COUNT(*) AS moved FROM wishlist WHERE user_id = ? AND moved_at IS NOT NULL', [userId]);
  res.json({ items, moved_count: moved });
}));

router.post('/wishlist', safe(async (req, res) => {
  const userId = req.session.user.id;
  const { fields, error } = readWishFields(req.body);
  if (error) return res.status(400).json({ error });
  if (!req.body.image) return res.status(400).json({ error: 'Add a photo of the piece.' });

  let imageUrl;
  try { imageUrl = await savePhoto(userId, req.body.image); }
  catch (err) { return res.status(400).json({ error: err.message }); }

  try {
    const [result] = await pool.query(
      `INSERT INTO wishlist (user_id, item_name, brand, category, color, store_url, image_url, price, priority, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, fields.name, fields.brand, fields.category, fields.color, fields.store_url,
       imageUrl, fields.price, fields.priority, fields.notes]);
    res.status(201).json(await findWish(userId, result.insertId));
  } catch (err) {
    await removePhoto(imageUrl);
    throw err;
  }
}));

router.put('/wishlist/:id', safe(async (req, res) => {
  const userId = req.session.user.id;
  const existing = await findWish(userId, req.params.id);
  if (!existing) return res.status(404).json({ error: 'That piece is no longer on your wishlist.' });
  const { fields, error } = readWishFields(req.body);
  if (error) return res.status(400).json({ error });

  let imageUrl = existing.image_url;
  if (req.body.image) {
    try { imageUrl = await savePhoto(userId, req.body.image); }
    catch (err) { return res.status(400).json({ error: err.message }); }
  }
  try {
    await pool.query(
      `UPDATE wishlist SET item_name = ?, brand = ?, category = ?, color = ?, store_url = ?, image_url = ?,
         price = ?, priority = ?, notes = ?
       WHERE wish_id = ? AND user_id = ?`,
      [fields.name, fields.brand, fields.category, fields.color, fields.store_url, imageUrl,
       fields.price, fields.priority, fields.notes, existing.wish_id, userId]);
  } catch (err) {
    if (imageUrl !== existing.image_url) await removePhoto(imageUrl);
    throw err;
  }
  if (imageUrl !== existing.image_url) await removePhoto(existing.image_url);
  res.json(await findWish(userId, existing.wish_id));
}));

router.patch('/wishlist/:id/alert', safe(async (req, res) => {
  const userId = req.session.user.id;
  const existing = await findWish(userId, req.params.id);
  if (!existing) return res.status(404).json({ error: 'That piece is no longer on your wishlist.' });
  await pool.query('UPDATE wishlist SET price_alert = ? WHERE wish_id = ? AND user_id = ?',
    [req.body.on ? 1 : 0, existing.wish_id, userId]);
  res.json(await findWish(userId, existing.wish_id));
}));

router.post('/wishlist/:id/move', safe(async (req, res) => {
  const userId = req.session.user.id;
  const wish = await findWish(userId, req.params.id);
  if (!wish) return res.status(404).json({ error: 'That piece is no longer on your wishlist.' });

  let imageUrl;
  try { imageUrl = await copyPhoto(userId, wish.image_url); }
  catch (err) { return res.status(400).json({ error: err.message }); }

  try {
    const [result] = await pool.query(
      `INSERT INTO clothing_items (user_id, name, category, color, brand, season, image_url, price, times_worn, notes)
       VALUES (?, ?, ?, ?, ?, 'all', ?, ?, 0, ?)`,
      [userId, wish.name, wish.category, wish.color, wish.brand, imageUrl, wish.price, wish.notes]);
    await pool.query('UPDATE wishlist SET moved_at = NOW() WHERE wish_id = ? AND user_id = ?',
      [wish.wish_id, userId]);
    res.status(201).json({ item: await findItem(userId, result.insertId) });
  } catch (err) {
    await removePhoto(imageUrl);
    throw err;
  }
}));

router.delete('/wishlist/:id', safe(async (req, res) => {
  const userId = req.session.user.id;
  const existing = await findWish(userId, req.params.id);
  if (!existing) return res.status(404).json({ error: 'That piece is no longer on your wishlist.' });
  await pool.query('DELETE FROM wishlist WHERE wish_id = ? AND user_id = ?', [existing.wish_id, userId]);
  await removePhoto(existing.image_url);
  res.json({ ok: true });
}));

module.exports = { router };
