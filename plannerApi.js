// =====================================================================
// plannerApi.js - outfits, the planner calendar and the wear log.
// Mounted at /api by server.js. Every route needs a logged-in session and
// only ever reads or changes the logged-in user's own rows.
//
//   GET    /api/outfits              -> saved outfits [{ outfit_id, name, occasion, item_ids }]
//   POST   /api/outfits              -> save a new outfit { name, occasion, item_ids }
//   PUT    /api/outfits/:id          -> change an outfit
//   DELETE /api/outfits/:id          -> delete an outfit (and its planner days)
//
//   POST   /api/wear                 -> log pieces as worn on a day { date, item_ids, outfit_id? }
//   GET    /api/wears?since=DATE     -> how often each piece was worn since a day
//
//   GET    /api/planner?from=&to=    -> { events, plans } between two days
//   POST   /api/planner/events       -> add an event { date, title, time? }
//   DELETE /api/planner/events/:id   -> remove an event
//   PUT    /api/planner/plans/:date  -> plan an outfit for a day { outfit_id }
//   DELETE /api/planner/plans/:date  -> clear a day's outfit
//
// Days are sent as "YYYY-MM-DD" in the user's own time zone, so "today"
// always means the user's today, not the server's.
// =====================================================================

const express = require('express');
const pool = require('./db');
const { waitForDatabase } = require('./dbUpgrades');
const { ITEM_COLUMNS, safe } = require('./closetApi');

const router = express.Router();
// Only read JSON for this file's own addresses, so closet photo uploads
// (which are bigger) still reach closetApi.js untouched
const OWN_PATHS = ['/outfits', '/wear', '/wears', '/planner'];
router.use(OWN_PATHS, express.json({ limit: '100kb' }));

router.use(OWN_PATHS, (req, res, next) => {
  if (req.session.user) return next();
  res.status(401).json({ error: 'Please log in.' });
});
router.use(OWN_PATHS, waitForDatabase);

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

const MAX_OUTFIT_PIECES = 12;
const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);

// "2026-11-17" -> true. Also rejects impossible days like 2026-02-31.
function isDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// A list of piece ids -> the same ids, checked to all belong to this user.
// Returns null if any id is missing, repeated or someone else's.
async function ownedItemIds(userId, ids, { min = 1, max = MAX_OUTFIT_PIECES } = {}) {
  if (!Array.isArray(ids)) return null;
  const clean = [...new Set(ids.map(Number))];
  if (clean.length !== ids.length || clean.length < min || clean.length > max) return null;
  if (!clean.every(n => Number.isInteger(n) && n > 0)) return null;
  const [rows] = await pool.query(
    'SELECT item_id FROM clothing_items WHERE user_id = ? AND item_id IN (?)', [userId, clean]);
  return rows.length === clean.length ? clean : null;
}

async function ownedOutfit(userId, outfitId) {
  const [rows] = await pool.query(
    'SELECT outfit_id FROM outfits WHERE outfit_id = ? AND user_id = ?', [outfitId, userId]);
  return rows.length > 0;
}

async function loadOutfits(userId, outfitId = null) {
  const filter = outfitId ? 'AND o.outfit_id = ?' : '';
  const args = outfitId ? [userId, outfitId] : [userId];
  const [outfits] = await pool.query(
    `SELECT o.outfit_id, o.outfit_name AS name, o.occasion, o.created_at
     FROM outfits o WHERE o.user_id = ? ${filter}
     ORDER BY o.created_at DESC, o.outfit_id DESC`, args);
  const [links] = await pool.query(
    `SELECT oi.outfit_id, oi.item_id FROM outfit_items oi
     JOIN outfits o ON o.outfit_id = oi.outfit_id
     WHERE o.user_id = ? ${filter}`, args);
  return outfits.map(o => ({
    ...o,
    item_ids: links.filter(l => l.outfit_id === o.outfit_id).map(l => l.item_id)
  }));
}

function readOutfit(body) {
  const name = text(body.name, 100);
  if (!name) return { error: 'Give the outfit a name.' };
  return { fields: { name, occasion: text(body.occasion, 100) || null } };
}

// ---------------------------------------------------------------------
// Outfits
// ---------------------------------------------------------------------

router.get('/outfits', safe(async (req, res) => {
  res.json(await loadOutfits(req.session.user.id));
}));

router.post('/outfits', safe(async (req, res) => {
  const userId = req.session.user.id;
  const { fields, error } = readOutfit(req.body);
  if (error) return res.status(400).json({ error });
  const itemIds = await ownedItemIds(userId, req.body.item_ids);
  if (!itemIds) return res.status(400).json({ error: `Pick 1 to ${MAX_OUTFIT_PIECES} pieces from your closet.` });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'INSERT INTO outfits (user_id, outfit_name, occasion) VALUES (?, ?, ?)',
      [userId, fields.name, fields.occasion]);
    await conn.query('INSERT INTO outfit_items (outfit_id, item_id) VALUES ?',
      [itemIds.map(id => [result.insertId, id])]);
    await conn.commit();
    res.status(201).json((await loadOutfits(userId, result.insertId))[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

router.put('/outfits/:id', safe(async (req, res) => {
  const userId = req.session.user.id;
  const outfitId = Number(req.params.id);
  if (!(await ownedOutfit(userId, outfitId))) return res.status(404).json({ error: 'That outfit no longer exists.' });
  const { fields, error } = readOutfit(req.body);
  if (error) return res.status(400).json({ error });
  const itemIds = await ownedItemIds(userId, req.body.item_ids);
  if (!itemIds) return res.status(400).json({ error: `Pick 1 to ${MAX_OUTFIT_PIECES} pieces from your closet.` });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE outfits SET outfit_name = ?, occasion = ? WHERE outfit_id = ? AND user_id = ?',
      [fields.name, fields.occasion, outfitId, userId]);
    await conn.query('DELETE FROM outfit_items WHERE outfit_id = ?', [outfitId]);
    await conn.query('INSERT INTO outfit_items (outfit_id, item_id) VALUES ?',
      [itemIds.map(id => [outfitId, id])]);
    await conn.commit();
    res.json((await loadOutfits(userId, outfitId))[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

router.delete('/outfits/:id', safe(async (req, res) => {
  const userId = req.session.user.id;
  const [result] = await pool.query('DELETE FROM outfits WHERE outfit_id = ? AND user_id = ?',
    [Number(req.params.id), userId]);
  if (!result.affectedRows) return res.status(404).json({ error: 'That outfit no longer exists.' });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------
// Wearing pieces
// ---------------------------------------------------------------------

// Logs each piece as worn on `date`. A piece is only counted once per day,
// so tapping "Wear this" twice doesn't double the count. With outfit_id,
// that outfit is also put on the planner for that day.
router.post('/wear', safe(async (req, res) => {
  const userId = req.session.user.id;
  const date = req.body.date;
  if (!isDay(date)) return res.status(400).json({ error: 'Pick a valid day.' });
  const itemIds = await ownedItemIds(userId, req.body.item_ids);
  if (!itemIds) return res.status(400).json({ error: 'Pick the pieces you wore.' });
  const outfitId = req.body.outfit_id ? Number(req.body.outfit_id) : null;
  if (outfitId && !(await ownedOutfit(userId, outfitId))) {
    return res.status(404).json({ error: 'That outfit no longer exists.' });
  }

  let logged = 0;
  for (const id of itemIds) {
    const [r] = await pool.query(
      'INSERT IGNORE INTO wear_log (user_id, item_id, worn_on) VALUES (?, ?, ?)', [userId, id, date]);
    if (r.affectedRows) {
      logged++;
      await pool.query('UPDATE clothing_items SET times_worn = times_worn + 1 WHERE item_id = ? AND user_id = ?',
        [id, userId]);
    }
  }
  if (outfitId) {
    await pool.query(
      `INSERT INTO outfit_calendar (user_id, outfit_id, planned_date) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE outfit_id = VALUES(outfit_id)`, [userId, outfitId, date]);
  }

  const [items] = await pool.query(
    `SELECT ${ITEM_COLUMNS} FROM clothing_items WHERE user_id = ? AND item_id IN (?)`, [userId, itemIds]);
  res.json({ logged, items });
}));

router.get('/wears', safe(async (req, res) => {
  const since = req.query.since;
  if (!isDay(since)) return res.status(400).json({ error: 'Pick a valid day.' });
  const [rows] = await pool.query(
    `SELECT item_id, COUNT(*) AS wears, DATE_FORMAT(MAX(worn_on), '%Y-%m-%d') AS last_worn
     FROM wear_log WHERE user_id = ? AND worn_on >= ? GROUP BY item_id`,
    [req.session.user.id, since]);
  res.json(rows);
}));

// ---------------------------------------------------------------------
// Planner
// ---------------------------------------------------------------------

router.get('/planner', safe(async (req, res) => {
  const { from, to } = req.query;
  if (!isDay(from) || !isDay(to) || from > to) return res.status(400).json({ error: 'Pick a valid date range.' });
  const userId = req.session.user.id;
  const [events] = await pool.query(
    `SELECT event_id, DATE_FORMAT(event_date, '%Y-%m-%d') AS date, title,
            TIME_FORMAT(event_time, '%H:%i') AS time
     FROM planner_events WHERE user_id = ? AND event_date BETWEEN ? AND ?
     ORDER BY event_date, event_time IS NULL, event_time, event_id`, [userId, from, to]);
  const [plans] = await pool.query(
    `SELECT DATE_FORMAT(planned_date, '%Y-%m-%d') AS date, outfit_id
     FROM outfit_calendar WHERE user_id = ? AND planned_date BETWEEN ? AND ?
     ORDER BY planned_date`, [userId, from, to]);
  res.json({ events, plans });
}));

router.post('/planner/events', safe(async (req, res) => {
  const { date } = req.body;
  if (!isDay(date)) return res.status(400).json({ error: 'Pick a valid day.' });
  const title = text(req.body.title, 100);
  if (!title) return res.status(400).json({ error: 'Name the event.' });
  let time = req.body.time ? String(req.body.time) : null;
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return res.status(400).json({ error: 'Enter the time like 19:30.' });

  const userId = req.session.user.id;
  const [result] = await pool.query(
    'INSERT INTO planner_events (user_id, event_date, title, event_time) VALUES (?, ?, ?, ?)',
    [userId, date, title, time]);
  const [rows] = await pool.query(
    `SELECT event_id, DATE_FORMAT(event_date, '%Y-%m-%d') AS date, title, TIME_FORMAT(event_time, '%H:%i') AS time
     FROM planner_events WHERE event_id = ?`, [result.insertId]);
  res.status(201).json(rows[0]);
}));

router.delete('/planner/events/:id', safe(async (req, res) => {
  const [result] = await pool.query('DELETE FROM planner_events WHERE event_id = ? AND user_id = ?',
    [Number(req.params.id), req.session.user.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'That event no longer exists.' });
  res.json({ ok: true });
}));

router.put('/planner/plans/:date', safe(async (req, res) => {
  const { date } = req.params;
  if (!isDay(date)) return res.status(400).json({ error: 'Pick a valid day.' });
  const userId = req.session.user.id;
  const outfitId = Number(req.body.outfit_id);
  if (!(await ownedOutfit(userId, outfitId))) return res.status(404).json({ error: 'That outfit no longer exists.' });
  await pool.query(
    `INSERT INTO outfit_calendar (user_id, outfit_id, planned_date) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE outfit_id = VALUES(outfit_id)`, [userId, outfitId, date]);
  res.json({ date, outfit_id: outfitId });
}));

router.delete('/planner/plans/:date', safe(async (req, res) => {
  const { date } = req.params;
  if (!isDay(date)) return res.status(400).json({ error: 'Pick a valid day.' });
  await pool.query('DELETE FROM outfit_calendar WHERE user_id = ? AND planned_date = ?',
    [req.session.user.id, date]);
  res.json({ ok: true });
}));

module.exports = { router, isDay };
