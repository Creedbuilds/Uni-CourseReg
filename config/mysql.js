
require('dotenv').config();

const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const fs = require('node:fs');
const path = require('node:path');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'course_portal',

  ssl: {
    ca: fs.readFileSync(
      path.join(__dirname, '..', 'ca.pem'),
      'utf8'
    )
  },

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

async function ensureBootstrapAdmin() {
  const name = process.env.ADMIN_NAME;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  const supplied = [name, email, password].filter(Boolean).length;

  if (supplied === 0) return;

  if (supplied !== 3) {
    throw new Error(
      'Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD together.'
    );
  }

  if (
    password.length < 12 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error(
      'Admin requires a valid email and password of at least 12 characters.'
    );
  }

  const [admins] = await pool.execute(
    'SELECT admin_id FROM administrators WHERE email = ?',
    [email.trim().toLowerCase()]
  );

  if (admins.length === 0) {
    const passwordHash = await bcrypt.hash(password, 12);

    await pool.execute(
      `INSERT INTO administrators
       (full_name, email, password_hash)
       VALUES (?, ?, ?)`,
      [name.trim(), email.trim().toLowerCase(), passwordHash]
    );
  }
}

module.exports = pool;
module.exports.ensureBootstrapAdmin = ensureBootstrapAdmin;
