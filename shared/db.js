const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

/**
 * Open (or create) an isolated SQLite database for an experiment with WAL and FK enabled.
 */
function openDatabase(dbFilePath) {
  const resolved = dbFilePath === ':memory:' ? ':memory:' : path.resolve(dbFilePath);
  const db = new DatabaseSync(resolved);
  if (resolved !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

/**
 * Run a handler safely with Express JSON error handling.
 */
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error(err);
      res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
    });
  };
}

module.exports = {
  openDatabase,
  asyncHandler,
};
