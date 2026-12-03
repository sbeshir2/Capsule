// =====================================================================
// dbUpgrades.js - brings an older database up to date, automatically.
// ---------------------------------------------------------------------
// schema.sql has everything for a brand-new database. Databases made from
// an older schema.sql are missing a few columns/tables, so the first time
// the server starts this adds them. Each step checks first, so running it
// again does nothing. Every /api route waits for `ready` before it runs.
//
//   clothing_items.notes        - notes on a piece (the notes icon)
//   wishlist: brand, category, color, image_url, notes, price_alert,
//             moved_at          - the fuller Wishlist screen
//   planner_events              - events on the Planner calendar
//   wear_log                    - one row per piece per day it was worn
//                                 (for "Wear this" and the Analytics ranges)
// =====================================================================

const pool = require('./db');

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function addColumn(table, column, definition) {
  if (await columnExists(table, column)) return;
  await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  console.log(`Database: added ${table}.${column}`);
}

async function upgrade() {
  await addColumn('clothing_items', 'notes', 'TEXT NULL AFTER times_worn');

  await addColumn('wishlist', 'brand', 'VARCHAR(50) NULL AFTER item_name');
  await addColumn('wishlist', 'category', "VARCHAR(20) NOT NULL DEFAULT 'tops' AFTER brand");
  await addColumn('wishlist', 'color', 'VARCHAR(30) NULL AFTER category');
  await addColumn('wishlist', 'image_url', 'VARCHAR(255) NULL AFTER store_url');
  await addColumn('wishlist', 'notes', 'VARCHAR(500) NULL AFTER priority');
  await addColumn('wishlist', 'price_alert', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER notes');
  await addColumn('wishlist', 'moved_at', 'TIMESTAMP NULL AFTER price_alert');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS planner_events (
      event_id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      event_date DATE NOT NULL,
      title VARCHAR(100) NOT NULL,
      event_time TIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX (user_id, event_date),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    )`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wear_log (
      log_id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      item_id INT NOT NULL,
      worn_on DATE NOT NULL,
      UNIQUE (item_id, worn_on),
      INDEX (user_id, worn_on),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (item_id) REFERENCES clothing_items(item_id) ON DELETE CASCADE
    )`);
}

const ready = upgrade();
ready.catch(err => console.error('Database upgrade failed:', err.message));

// Express middleware: waits for the upgrade, or answers with a clear error
function waitForDatabase(req, res, next) {
  ready.then(() => next(), () =>
    res.status(500).json({ error: 'The database needs updating. Check the server log.' }));
}

module.exports = { ready, waitForDatabase };
