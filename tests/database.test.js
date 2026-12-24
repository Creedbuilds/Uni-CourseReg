
const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');

const database = require('../config/mysql');
const MySQLSessionStore = require('../config/mysql-session-store');

const store = new MySQLSessionStore(database);

function getSession(sid) {
  return new Promise((resolve, reject) => {
    store.get(sid, (error, value) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

function setSession(sid, value) {
  return new Promise((resolve, reject) => {
    store.set(sid, value, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function destroySession(sid) {
  return new Promise((resolve, reject) => {
    store.destroy(sid, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

test('MySQL session data can be saved, retrieved and destroyed', async () => {
  const sid = `test-${crypto.randomUUID()}`;

  const originalSession = {
    cookie: {
      expires: new Date(Date.now() + 60_000).toISOString(),
      maxAge: 60_000
    },
    studentId: 7
  };

  try {
    await setSession(sid, originalSession);

    assert.deepEqual(await getSession(sid), originalSession);

    await destroySession(sid);

    assert.equal(await getSession(sid), null);
  } finally {
    await destroySession(sid);
  }
});

test('student and course registration records persist in MySQL', async () => {
  const connection = await database.getConnection();
  const unique = crypto.randomUUID().replaceAll('-', '').slice(0, 12);

  let studentId;
  let courseId;

  try {
    await connection.beginTransaction();

    const [departments] = await connection.execute(
      'SELECT department_id FROM departments LIMIT 1'
    );

    assert.ok(departments.length > 0, 'A department must exist before testing.');

    const departmentId = departments[0].department_id;

    const [student] = await connection.execute(
      `INSERT INTO students
       (first_name, last_name, email, matric_number, gender,
        password_hash, department_id, academic_level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'Persistent',
        'Student',
        `test-${unique}@example.com`,
        `TEST-${unique}`,
        'Other',
        'test-password-hash',
        departmentId,
        100
      ]
    );

    studentId = student.insertId;

    const [course] = await connection.execute(
      `INSERT INTO courses
       (course_code, course_title, credit_units, department_id,
        academic_level, semester)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        `T${unique}`,
        'Persistent Test Course',
        3,
        departmentId,
        100,
        'First'
      ]
    );

    courseId = course.insertId;

    await connection.execute(
      `INSERT INTO registrations
       (student_id, course_id, academic_session, semester)
       VALUES (?, ?, ?, ?)`,
      [studentId, courseId, '2099/2100', 'First']
    );

    await connection.commit();

    const [students] = await database.execute(
      'SELECT student_id FROM students WHERE student_id = ?',
      [studentId]
    );

    const [registrations] = await database.execute(
      'SELECT registration_id FROM registrations WHERE student_id = ? AND course_id = ?',
      [studentId, courseId]
    );

    assert.equal(students.length, 1);
    assert.equal(registrations.length, 1);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    if (studentId) {
      await connection.execute(
        'DELETE FROM registrations WHERE student_id = ?',
        [studentId]
      );
      await connection.execute(
        'DELETE FROM students WHERE student_id = ?',
        [studentId]
      );
    }

    if (courseId) {
      await connection.execute(
        'DELETE FROM courses WHERE course_id = ?',
        [courseId]
      );
    }

    connection.release();
  }
});

test('expired MySQL sessions are not returned', async () => {
  const sid = `expired-${crypto.randomUUID()}`;

  try {
    await setSession(sid, {
      cookie: {
        expires: new Date(Date.now() - 1000).toISOString()
      }
    });

    assert.equal(await getSession(sid), null);
  } finally {
    await destroySession(sid);
  }
});

test('MySQL rejects duplicate course registrations', async () => {
  const connection = await database.getConnection();
  const unique = crypto.randomUUID().replaceAll('-', '').slice(0, 12);

  let studentId;
  let courseId;

  try {
    await connection.beginTransaction();

    const [departments] = await connection.execute(
      'SELECT department_id FROM departments LIMIT 1'
    );

    assert.ok(departments.length > 0, 'A department must exist before testing.');

    const departmentId = departments[0].department_id;

    const [student] = await connection.execute(
      `INSERT INTO students
       (first_name, last_name, email, matric_number, gender,
        password_hash, department_id, academic_level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'Duplicate',
        'Test',
        `duplicate-${unique}@example.com`,
        `DUP-${unique}`,
        'Other',
        'test-password-hash',
        departmentId,
        100
      ]
    );

    studentId = student.insertId;

    const [course] = await connection.execute(
      `INSERT INTO courses
       (course_code, course_title, credit_units, department_id,
        academic_level, semester)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        `D${unique}`,
        'Duplicate Test Course',
        2,
        departmentId,
        100,
        'First'
      ]
    );

    courseId = course.insertId;

    const register = () => connection.execute(
      `INSERT INTO registrations
       (student_id, course_id, academic_session, semester)
       VALUES (?, ?, ?, ?)`,
      [studentId, courseId, '2099/2100', 'First']
    );

    await register();

    await assert.rejects(
      register(),
      (error) => error.code === 'ER_DUP_ENTRY'
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    if (studentId) {
      await connection.execute(
        'DELETE FROM registrations WHERE student_id = ?',
        [studentId]
      );
      await connection.execute(
        'DELETE FROM students WHERE student_id = ?',
        [studentId]
      );
    }

    if (courseId) {
      await connection.execute(
        'DELETE FROM courses WHERE course_id = ?',
        [courseId]
      );
    }

    connection.release();
  }
});
