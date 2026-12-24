
const session = require('express-session');

class MySQLSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async get(sid, callback) {
    try {
      const [rows] = await this.pool.execute(
        'SELECT data, expires_at FROM sessions WHERE sid = ?',
        [sid]
      );

      if (!rows.length || Number(rows[0].expires_at) <= Date.now()) {
        await this.destroy(sid, () => {});
        return callback(null, null);
      }

      callback(null, JSON.parse(rows[0].data));
    } catch (error) {
      callback(error);
    }
  }

  async set(sid, sessionData, callback = () => {}) {
    try {
      const expiresAt = sessionData.cookie?.expires
        ? new Date(sessionData.cookie.expires).getTime()
        : Date.now() + (sessionData.cookie?.maxAge || 28800000);

      await this.pool.execute(
        `INSERT INTO sessions (sid, data, expires_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
         data = VALUES(data),
         expires_at = VALUES(expires_at)`,
        [sid, JSON.stringify(sessionData), expiresAt]
      );

      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  async destroy(sid, callback = () => {}) {
    try {
      await this.pool.execute(
        'DELETE FROM sessions WHERE sid = ?',
        [sid]
      );
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  async touch(sid, sessionData, callback = () => {}) {
    try {
      const expiresAt = sessionData.cookie?.expires
        ? new Date(sessionData.cookie.expires).getTime()
        : Date.now() + (sessionData.cookie?.maxAge || 28800000);

      await this.pool.execute(
        'UPDATE sessions SET expires_at = ? WHERE sid = ?',
        [expiresAt, sid]
      );

      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

module.exports = MySQLSessionStore;
