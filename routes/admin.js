
const express = require('express');
const database = require('../config/mysql');
const { requireAdmin, setFlash } = require('../middleware/auth');

const router = express.Router();

const levels = [100, 200, 300, 400, 500, 600];
const semesters = ['First', 'Second'];

router.use(requireAdmin);

// Read and validate course details
function readCourse(body) {
  const course = {
    courseCode: String(body.course_code || '').trim().toUpperCase(),
    title: String(body.title || '').trim(),
    creditUnits: Number(body.credit_units),
    departmentId: Number(body.department_id),
    academicLevel: Number(body.academic_level),
    semester: String(body.semester || '')
  };

  const valid =
    /^[A-Z0-9]{2,12}$/.test(course.courseCode) &&
    course.title.length > 0 &&
    course.title.length <= 150 &&
    Number.isInteger(course.creditUnits) &&
    course.creditUnits > 0 &&
    course.creditUnits <= 30 &&
    Number.isInteger(course.departmentId) &&
    course.departmentId > 0 &&
    levels.includes(course.academicLevel) &&
    semesters.includes(course.semester);

  return { course, valid };
}

// Load course management page
async function renderCourses(res, error, status = 200) {
  const [courses] = await database.execute(`
    SELECT
      c.course_id AS id,
      c.course_code,
      c.course_title AS title,
      c.credit_units,
      c.department_id,
      d.department_name AS department,
      c.academic_level,
      c.semester,
      COUNT(r.registration_id) AS registration_count
    FROM courses c
    JOIN departments d ON d.department_id = c.department_id
    LEFT JOIN registrations r ON r.course_id = c.course_id
    GROUP BY c.course_id
    ORDER BY c.academic_level, c.course_code
  `);

  const [departments] = await database.execute(`
    SELECT department_id, department_name
    FROM departments
    ORDER BY department_name
  `);

  res.status(status).render('admin/courses', {
    pageTitle: 'Course management',
    courses,
    departments,
    error
  });
}

// Admin dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const [studentRows] = await database.execute(
      'SELECT COUNT(*) AS count FROM students'
    );

    const [courseRows] = await database.execute(
      'SELECT COUNT(*) AS count FROM courses'
    );

    const [registrationRows] = await database.execute(
      'SELECT COUNT(*) AS count FROM registrations'
    );

    const counts = {
      students: studentRows[0].count,
      courses: courseRows[0].count,
      registrations: registrationRows[0].count
    };

    const [recentRegistrations] = await database.execute(`
      SELECT
        CONCAT(s.first_name, ' ', s.last_name) AS full_name,
        s.matric_number,
        c.course_code,
        c.course_title AS title,
        r.registration_date AS registered_at
      FROM registrations r
      JOIN students s ON s.student_id = r.student_id
      JOIN courses c ON c.course_id = r.course_id
      ORDER BY r.registration_date DESC, r.registration_id DESC
      LIMIT 6
    `);

    res.render('admin/dashboard', {
      pageTitle: 'Admin dashboard',
      counts,
      recentRegistrations
    });
  } catch (error) {
    next(error);
  }
});

// View courses
router.get('/courses', async (req, res, next) => {
  try {
    await renderCourses(res, null);
  } catch (error) {
    next(error);
  }
});

// Add course
router.post('/courses', async (req, res, next) => {
  const { course, valid } = readCourse(req.body);

  if (!valid) {
    try {
      await renderCourses(
        res,
        'Enter valid course details, including department, level and semester.',
        400
      );
    } catch (error) {
      next(error);
    }
    return;
  }

  try {
    await database.execute(`
      INSERT INTO courses
        (course_code, course_title, credit_units, department_id, academic_level, semester)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      course.courseCode,
      course.title,
      course.creditUnits,
      course.departmentId,
      course.academicLevel,
      course.semester
    ]);

    setFlash(req, 'success', 'Course added to the catalogue.');
    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      try {
        await renderCourses(res, 'That course code is already in use.', 409);
      } catch (renderError) {
        next(renderError);
      }
      return;
    }

    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      try {
        await renderCourses(res, 'Please select a valid department.', 400);
      } catch (renderError) {
        next(renderError);
      }
      return;
    }

    next(error);
  }
});

// Edit course
router.post('/courses/:courseId/edit', async (req, res, next) => {
  const courseId = Number(req.params.courseId);
  const { course, valid } = readCourse(req.body);

  if (!Number.isSafeInteger(courseId) || courseId < 1 || !valid) {
    try {
      await renderCourses(res, 'Enter valid course details before saving.', 400);
    } catch (error) {
      next(error);
    }
    return;
  }

  try {
    const [result] = await database.execute(`
      UPDATE courses
      SET course_code = ?,
          course_title = ?,
          credit_units = ?,
          department_id = ?,
          academic_level = ?,
          semester = ?
      WHERE course_id = ?
    `, [
      course.courseCode,
      course.title,
      course.creditUnits,
      course.departmentId,
      course.academicLevel,
      course.semester,
      courseId
    ]);

    if (!result.affectedRows) {
      setFlash(req, 'error', 'That course could not be found.');
    } else {
      setFlash(req, 'success', 'Course details updated.');
    }

    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      try {
        await renderCourses(res, 'That course code is already in use.', 409);
      } catch (renderError) {
        next(renderError);
      }
      return;
    }

    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      try {
        await renderCourses(res, 'Please select a valid department.', 400);
      } catch (renderError) {
        next(renderError);
      }
      return;
    }

    next(error);
  }
});

// Delete course and associated registrations
router.post('/courses/:courseId/delete', async (req, res, next) => {
  const courseId = Number(req.params.courseId);

  if (!Number.isSafeInteger(courseId) || courseId < 1) {
    setFlash(req, 'error', 'That course could not be found.');
    return res.redirect('/admin/courses');
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await database.getConnection();

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.execute(
      'DELETE FROM registrations WHERE course_id = ?',
      [courseId]
    );

    const [result] = await connection.execute(
      'DELETE FROM courses WHERE course_id = ?',
      [courseId]
    );

    await connection.commit();
    transactionStarted = false;

    setFlash(
      req,
      result.affectedRows ? 'success' : 'error',
      result.affectedRows
        ? 'Course deleted, including its registration records.'
        : 'That course could not be found.'
    );

    res.redirect('/admin/courses');
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Course deletion rollback failed:', rollbackError);
      }
    }

    next(error);
  } finally {
    connection?.release();
  }
});

// View students
router.get('/students', async (req, res, next) => {
  try {
    const [students] = await database.execute(`
      SELECT
        s.student_id AS id,
        CONCAT(s.first_name, ' ', s.last_name) AS full_name,
        s.email,
        s.matric_number,
        d.department_name AS department,
        s.academic_level,
        COUNT(r.registration_id) AS course_count,
        COALESCE(SUM(c.credit_units), 0) AS total_credits
      FROM students s
      JOIN departments d ON d.department_id = s.department_id
      LEFT JOIN registrations r ON r.student_id = s.student_id
      LEFT JOIN courses c ON c.course_id = r.course_id
      GROUP BY s.student_id
      ORDER BY s.first_name, s.last_name
    `);

    res.render('admin/students', {
      pageTitle: 'Student management',
      students
    });
  } catch (error) {
    next(error);
  }
});

// Delete student and associated registrations
router.post('/students/:studentId/delete', async (req, res, next) => {
  const studentId = Number(req.params.studentId);

  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    setFlash(req, 'error', 'That student account could not be found.');
    return res.redirect('/admin/students');
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await database.getConnection();

    await connection.beginTransaction();
    transactionStarted = true;

    await connection.execute(
      'DELETE FROM registrations WHERE student_id = ?',
      [studentId]
    );

    const [result] = await connection.execute(
      'DELETE FROM students WHERE student_id = ?',
      [studentId]
    );

    await connection.commit();
    transactionStarted = false;

    setFlash(
      req,
      result.affectedRows ? 'success' : 'error',
      result.affectedRows
        ? 'Student account and associated registrations deleted.'
        : 'That student account could not be found.'
    );

    res.redirect('/admin/students');
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Student deletion rollback failed:', rollbackError);
      }
    }

    next(error);
  } finally {
    connection?.release();
  }
});

// View registration records
router.get('/registrations', async (req, res, next) => {
  try {
    const [registrations] = await database.execute(`
      SELECT
        CONCAT(s.first_name, ' ', s.last_name) AS full_name,
        s.email,
        s.matric_number,
        c.course_code,
        c.course_title AS title,
        c.credit_units,
        r.academic_session,
        r.semester,
        r.registration_date AS registered_at
      FROM registrations r
      JOIN students s ON s.student_id = r.student_id
      JOIN courses c ON c.course_id = r.course_id
      ORDER BY r.registration_date DESC, s.first_name, c.course_code
    `);

    res.render('admin/registrations', {
      pageTitle: 'Registration records',
      registrations
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
