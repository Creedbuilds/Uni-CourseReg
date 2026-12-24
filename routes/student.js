
const express = require('express');
const database = require('../config/mysql');
const { requireStudent, setFlash } = require('../middleware/auth');

const router = express.Router();

router.use(requireStudent);

const CURRENT_SESSION = process.env.CURRENT_ACADEMIC_SESSION || '2026/2027';

async function getRegistrationSummary(studentId) {
  const [rows] = await database.execute(`
    SELECT
      COUNT(*) AS course_count,
      COALESCE(SUM(c.credit_units), 0) AS total_credits
    FROM registrations r
    JOIN courses c ON c.course_id = r.course_id
    WHERE r.student_id = ?
      AND r.academic_session = ?
  `, [studentId, CURRENT_SESSION]);

  return rows[0];
}

// Student dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const studentId = req.session.user.id;

    const summary = await getRegistrationSummary(studentId);

    const [recentCourses] = await database.execute(`
      SELECT
        c.course_code,
        c.course_title AS title,
        c.credit_units
      FROM registrations r
      JOIN courses c ON c.course_id = r.course_id
      WHERE r.student_id = ?
        AND r.academic_session = ?
      ORDER BY r.registration_date DESC, c.course_code
      LIMIT 4
    `, [studentId, CURRENT_SESSION]);

    res.render('student/dashboard', {
      pageTitle: 'Student dashboard',
      summary,
      recentCourses
    });
  } catch (error) {
    next(error);
  }
});

// Available courses
router.get('/courses', async (req, res, next) => {
  try {
    const studentId = req.session.user.id;

    const [students] = await database.execute(
      'SELECT academic_level FROM students WHERE student_id = ?',
      [studentId]
    );
    if (!students.length) {
  return res.redirect('/student/login');
}

    const [courses] = await database.execute(`
      SELECT
        c.course_id AS id,
        c.course_code,
        c.course_title AS title,
        c.credit_units,
        d.department_name AS department,
        c.academic_level,
        c.semester,
        EXISTS (
          SELECT 1
          FROM registrations r
          WHERE r.student_id = ?
            AND r.course_id = c.course_id
            AND r.academic_session = ?
        ) AS is_registered
      FROM courses c
      JOIN departments d ON d.department_id = c.department_id
      WHERE c.academic_level = ?
      ORDER BY c.course_code
    `, [studentId, CURRENT_SESSION, students[0].academic_level]);

    res.render('student/courses', {
      pageTitle: 'Available courses',
      courses
    });
  } catch (error) {
    next(error);
  }
});

// Register for a course
router.post('/courses/:courseId/register', async (req, res, next) => {
  const courseId = Number(req.params.courseId);
  const studentId = req.session.user.id;

  if (!Number.isSafeInteger(courseId) || courseId < 1) {
    setFlash(req, 'error', 'That course could not be found.');
    return res.redirect('/student/courses');
  }

  try {
    const [students] = await database.execute(
      'SELECT academic_level FROM students WHERE student_id = ?',
      [studentId]
    );

    const [courses] = await database.execute(`
      SELECT course_id, semester
      FROM courses
      WHERE course_id = ? AND academic_level = ?
    `, [courseId, students[0]?.academic_level]);

    if (!courses.length) {
      setFlash(req, 'error', 'That course is not available for your academic level.');
      return res.redirect('/student/courses');
    }

    const course = courses[0];

    try {
      await database.execute(`
        INSERT INTO registrations
          (student_id, course_id, academic_session, semester)
        VALUES (?, ?, ?, ?)
      `, [
        studentId,
        courseId,
        CURRENT_SESSION,
        course.semester
      ]);

      setFlash(req, 'success', 'Course added to your registration.');
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        setFlash(req, 'error', 'You have already registered for that course.');
        return res.redirect('/student/courses');
      }

      throw error;
    }

    res.redirect('/student/courses');
  } catch (error) {
    next(error);
  }
});

// Registered courses
router.get('/registered-courses', async (req, res, next) => {
  try {
    const studentId = req.session.user.id;

    const [courses] = await database.execute(`
      SELECT
        c.course_id AS id,
        c.course_code,
        c.course_title AS title,
        c.credit_units,
        d.department_name AS department,
        c.semester,
        r.registration_date AS registered_at
      FROM registrations r
      JOIN courses c ON c.course_id = r.course_id
      JOIN departments d ON d.department_id = c.department_id
      WHERE r.student_id = ?
        AND r.academic_session = ?
      ORDER BY c.course_code
    `, [studentId, CURRENT_SESSION]);

    const summary = await getRegistrationSummary(studentId);

    res.render('student/registered-courses', {
      pageTitle: 'Registered courses',
      courses,
      summary
    });
  } catch (error) {
    next(error);
  }
});

// Remove a registered course
router.post('/registrations/:courseId/remove', async (req, res, next) => {
  const courseId = Number(req.params.courseId);

  if (!Number.isSafeInteger(courseId) || courseId < 1) {
    setFlash(req, 'error', 'That course was not found.');
    return res.redirect('/student/registered-courses');
  }

  try {
    const [result] = await database.execute(`
      DELETE FROM registrations
      WHERE student_id = ?
        AND course_id = ?
        AND academic_session = ?
    `, [
      req.session.user.id,
      courseId,
      CURRENT_SESSION
    ]);

    setFlash(req, result.affectedRows ? 'success' : 'error',
      result.affectedRows
        ? 'Course removed from your registration.'
        : 'That course was not in your registration.'
    );

    res.redirect('/student/registered-courses');
  } catch (error) {
    next(error);
  }
});

// Registration summary
router.get('/summary', async (req, res, next) => {
  try {
    const studentId = req.session.user.id;

    const [students] = await database.execute(`
      SELECT
        CONCAT(s.first_name, ' ', s.last_name) AS full_name,
        s.email,
        s.matric_number,
        d.department_name AS department,
        s.academic_level
      FROM students s
      JOIN departments d ON d.department_id = s.department_id
      WHERE s.student_id = ?
    `, [studentId]);

    const [courses] = await database.execute(`
      SELECT
        c.course_code,
        c.course_title AS title,
        c.credit_units,
        d.department_name AS department,
        c.semester
      FROM registrations r
      JOIN courses c ON c.course_id = r.course_id
      JOIN departments d ON d.department_id = c.department_id
      WHERE r.student_id = ?
        AND r.academic_session = ?
      ORDER BY c.course_code
    `, [studentId, CURRENT_SESSION]);

    const summary = await getRegistrationSummary(studentId);

    res.render('student/summary', {
      pageTitle: 'Registration summary',
      student: students[0],
      courses,
      summary
    });
  } catch (error) {
    next(error);
  }
});

// Student profile
router.get('/profile', async (req, res, next) => {
  try {
    const [students] = await database.execute(`
      SELECT
        CONCAT(s.first_name, ' ', s.last_name) AS full_name,
        s.email,
        s.phone,
        s.matric_number,
        s.gender,
        d.department_name AS department,
        s.academic_level,
        s.created_at
      FROM students s
      JOIN departments d ON d.department_id = s.department_id
      WHERE s.student_id = ?
    `, [req.session.user.id]);

    res.render('student/profile', {
      pageTitle: 'My profile',
      student: students[0]
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
