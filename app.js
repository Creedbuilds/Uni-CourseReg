
const express = require('express');
const path = require('node:path');
const session = require('express-session');

const database = require('./config/mysql');
const MySQLSessionStore = require('./config/mysql-session-store');

const {
  csrfProtection,
  attachViewLocals
} = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const adminRoutes = require('./routes/admin');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({
  extended: false,
  limit: '20kb'
}));

app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  name: 'connect.sid',
  secret: process.env.SESSION_SECRET,
  store: new MySQLSessionStore(database),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

app.use(csrfProtection);
app.use(attachViewLocals);

// Homepage
app.get('/', async (req, res, next) => {
  try {
    const [rows] = await database.execute(
      'SELECT COUNT(*) AS count FROM courses'
    );

    res.render('index', {
      pageTitle: 'Welcome',
      courseCount: rows[0].count
    });
  } catch (error) {
    next(error);
  }
});

// Application routes
app.use('/', authRoutes);
app.use('/student', studentRoutes);
app.use('/admin', adminRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).render('error', {
    status: 404,
    pageTitle: 'Page not found',
    message: 'The page you are looking for does not exist.'
  });
});

// Error handler
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(500).render('error', {
    status: 500,
    pageTitle: 'Something went wrong',
    message: 'An unexpected error occurred. Please try again.'
  });
});

module.exports = app;
