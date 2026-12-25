
const express = require('express');
const bcrypt = require('bcrypt');
const database = require('../config/mysql');
const { establishSession } = require('../middleware/auth');

const router = express.Router();

const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const levels = [100, 200, 300, 400, 500, 600];
const genders = ['Male', 'Female', 'Other'];

async function renderRegistration(res, values, error, status = 200) {
  const [departments] = await database.execute(
    'SELECT department_id, department_name FROM departments ORDER BY department_name'
  );

  return res.status(status).render('auth/student-register', {
    pageTitle: 'Create student account',
    values,
    departments,
    error
  });
}

async function getAdminCount() {
  const [rows] = await database.execute(
    'SELECT COUNT(*) AS count FROM administrators'
  );

  return rows[0].count;
}

// Student registration
router.get('/student/register', async (req, res, next) => {
  try {
    await renderRegistration(res, {}, null);
  } catch (error) {
    next(error);
  }
});

router.post('/student/register', async (req, res, next) => {
  const values = {
    firstName: String(req.body.first_name || '').trim(),
    lastName: String(req.body.last_name || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
    phone: String(req.body.phone || '').trim(),
    matricNumber: String(req.body.matric_number || '').trim().toUpperCase(),
    gender: String(req.body.gender || ''),
    departmentId: Number(req.body.department_id),
    academicLevel: Number(req.body.academic_level)
  };

  const password = String(req.body.password || '');
  const confirmation = String(req.body.confirm_password || '');

  try {
    const [departments] = await database.execute(
      'SELECT department_id FROM departments WHERE department_id = ?',
      [values.departmentId]
    );

    const invalid =
      !values.firstName ||
      values.firstName.length > 60 ||
      !values.lastName ||
      values.lastName.length > 60 ||
      !validEmail.test(values.email) ||
      values.email.length > 120 ||
      values.phone.length > 20 ||
      !values.matricNumber ||
      values.matricNumber.length > 30 ||
      !genders.includes(values.gender) ||
      !departments.length ||
      !levels.includes(values.academicLevel);

    if (invalid) {
      await renderRegistration(
        res,
        values,
        'Complete every field with valid information.',
        400
      );
      return;
    }

    if (
      password.length < 8 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      await renderRegistration(
        res,
        values,
        'Choose a password between 8 and 72 characters.',
        400
      );
      return;
    }

    if (password !== confirmation) {
      await renderRegistration(
        res,
        values,
        'The passwords do not match.',
        400
      );
      return;
    }

    // Check for existing email or matriculation number
    const [duplicates] = await database.execute(
      `SELECT student_id, email, matric_number
       FROM students
       WHERE LOWER(TRIM(email)) = ?
          OR UPPER(TRIM(matric_number)) = ?`,
      [values.email, values.matricNumber]
    );

    if (duplicates.length) {
      console.log('Registration duplicate detected:', duplicates);

      await renderRegistration(
        res,
        values,
        'That email or matriculation number is already registered.',
        409
      );
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await database.execute(
      `INSERT INTO students
       (first_name, last_name, email, phone, matric_number,
        gender, password_hash, department_id, academic_level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        values.firstName,
        values.lastName,
        values.email,
        values.phone || null,
        values.matricNumber,
        values.gender,
        passwordHash,
        values.departmentId,
        values.academicLevel
      ]
    );

    res.redirect('/student/login?registered=1');
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      console.log('Database duplicate entry error:', {
        code: error.code,
        message: error.message
      });

      await renderRegistration(
        res,
        values,
        'That email or matriculation number is already registered.',
        409
      );
      return;
    }

    next(error);
  }
});

// Student login
router.get('/student/login', (req, res) => {
  res.render('auth/student-login', {
    pageTitle: 'Student sign in',
    registered: req.query.registered === '1',
    error: null,
    email: ''
  });
});

router.post('/student/login', async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  try {
    const [rows] = await database.execute(
      `SELECT student_id AS id,
              CONCAT(first_name, ' ', last_name) AS full_name,
              email, password_hash
       FROM students WHERE email = ?`,
      [email]
    );

    const student = rows[0];

    if (!student || !(await bcrypt.compare(password, student.password_hash))) {
      res.status(401).render('auth/student-login', {
        pageTitle: 'Student sign in',
        registered: false,
        error: 'Email or password is incorrect.',
        email
      });
      return;
    }

    establishSession(req, {
      id: student.id,
      name: student.full_name,
      email: student.email,
      role: 'student'
    }, res, next, '/student/dashboard');
  } catch (error) {
    next(error);
  }
});

// Administrator login
router.get('/admin/login', async (req, res, next) => {
  try {
    const adminCount = await getAdminCount();

    res.render('auth/admin-login', {
      pageTitle: 'Administrator sign in',
      error: null,
      email: '',
      adminConfigured: adminCount > 0
    });
  } catch (error) {
    next(error);
  }
});

router.post('/admin/login', async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  try {
    const [rows] = await database.execute(
      `SELECT admin_id AS id, full_name, email, password_hash
       FROM administrators WHERE email = ?`,
      [email]
    );

    const admin = rows[0];

    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
      const adminCount = await getAdminCount();

      res.status(401).render('auth/admin-login', {
        pageTitle: 'Administrator sign in',
        error: 'Email or password is incorrect.',
        email,
        adminConfigured: adminCount > 0
      });
      return;
    }

    establishSession(req, {
      id: admin.id,
      name: admin.full_name,
      email: admin.email,
      role: 'admin'
    }, res, next, '/admin/dashboard');
  } catch (error) {
    next(error);
  }
});

// Logout
router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }

    res.clearCookie('connect.sid');
    res.redirect('/');
  });
});

module.exports = router;
