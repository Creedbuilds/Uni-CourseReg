
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');

process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.ADMIN_NAME = 'Test Administrator';
process.env.ADMIN_EMAIL = `admin-${crypto.randomUUID()}@example.test`;
process.env.ADMIN_PASSWORD = crypto.randomBytes(24).toString('hex');

const app = require('../app');
const database = require('../config/mysql');

function readCsrf(html) {
  const match = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(match, 'Page should include a CSRF token');
  return match[1];
}

test('student and administrator can complete their portal workflows with role restrictions', async () => {
  const unique = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const studentEmail = `student-${unique}@example.test`;
  const matricNumber = `TEST/${unique}`;
  const studentPassword = crypto.randomBytes(16).toString('hex');
  const courseCode = `TST${unique.slice(0, 6).toUpperCase()}`;

  let server;
  let studentId;
  let courseId;
  let adminCourseId;
  let createdAdminId;

  const [departments] = await database.execute(
    'SELECT department_id FROM departments WHERE department_name = ? LIMIT 1',
    ['Computer Science']
  );

  assert.ok(departments.length, 'Computer Science department must exist');

  const departmentId = departments[0].department_id;

  try {
    await database.ensureBootstrapAdmin();

    const [admins] = await database.execute(
      'SELECT admin_id FROM administrators WHERE email = ?',
      [process.env.ADMIN_EMAIL]
    );
    createdAdminId = admins[0]?.admin_id;

    const [courseResult] = await database.execute(
      `INSERT INTO courses
       (course_code, course_title, credit_units, department_id, academic_level, semester)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [courseCode, 'Integration Test Course', 3, departmentId, 100, 'First']
    );
    courseId = courseResult.insertId;

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));

    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let cookie = '';

    async function request(url, options) {
      const requestOptions = Object.assign(
        { redirect: 'manual' },
        options || {}
      );

      requestOptions.headers = Object.assign(
        {},
        requestOptions.headers || {}
      );

      if (cookie) {
        requestOptions.headers.cookie = cookie;
      }

      const response = await fetch(`${baseUrl}${url}`, requestOptions);
      const setCookie = response.headers.get('set-cookie');

      if (setCookie) {
        cookie = setCookie.split(';')[0];
      }

      return response;
    }

    async function post(url, values) {
      return request(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams(values)
      });
    }

    // Check administrator route protection
    let response = await request('/admin/dashboard');
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/admin/login');

    // Student registration
    response = await request('/student/register');
    assert.equal(response.status, 200);

    let csrf = readCsrf(await response.text());

    const missingCsrf = await post('/student/register', {
      first_name: 'Invalid'
    });
    assert.equal(missingCsrf.status, 403);

    const emptySignup = await post('/student/register', {
      _csrf: csrf
    });
    assert.equal(emptySignup.status, 400);

    response = await post('/student/register', {
      _csrf: csrf,
      first_name: 'Sample',
      last_name: 'Student',
      email: studentEmail,
      phone: '08012345678',
      matric_number: matricNumber,
      gender: 'Other',
      department_id: String(departmentId),
      academic_level: '100',
      password: studentPassword,
      confirm_password: studentPassword
    });

    assert.equal(response.status, 302);
    assert.equal(
      response.headers.get('location'),
      '/student/login?registered=1'
    );

    const [students] = await database.execute(
      'SELECT student_id FROM students WHERE email = ?',
      [studentEmail]
    );

    assert.equal(students.length, 1);
    studentId = students[0].student_id;

    // Duplicate student registration
    response = await request('/student/register');
    csrf = readCsrf(await response.text());

    response = await post('/student/register', {
      _csrf: csrf,
      first_name: 'Second',
      last_name: 'Student',
      email: studentEmail,
      phone: '08012345678',
      matric_number: `DUP/${unique}`,
      gender: 'Other',
      department_id: String(departmentId),
      academic_level: '100',
      password: studentPassword,
      confirm_password: studentPassword
    });

    assert.equal(response.status, 409);

    // Student login
    response = await request('/student/login');
    csrf = readCsrf(await response.text());

    const invalidLogin = await post('/student/login', {
      _csrf: csrf,
      email: studentEmail,
      password: 'incorrect-password'
    });

    assert.equal(invalidLogin.status, 401);

    response = await request('/student/login');
    csrf = readCsrf(await response.text());

    response = await post('/student/login', {
      _csrf: csrf,
      email: studentEmail,
      password: studentPassword
    });

    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/student/dashboard');

    response = await request('/student/dashboard');
    assert.match(await response.text(), /Welcome, Sample Student/);

    const studentAdminResponse = await request('/admin/dashboard');
    assert.equal(studentAdminResponse.status, 302);
    assert.equal(studentAdminResponse.headers.get('location'), '/admin/login');

    // Course registration
    response = await request('/student/courses');
    let coursePage = await response.text();

    assert.match(coursePage, new RegExp(courseCode));
    csrf = readCsrf(coursePage);

    response = await post(`/student/courses/${courseId}/register`, {
      _csrf: csrf
    });
    assert.equal(response.status, 302);

    // Duplicate registration
    response = await post(`/student/courses/${courseId}/register`, {
      _csrf: csrf
    });
    assert.equal(response.status, 302);

    const [registrations] = await database.execute(
      `SELECT registration_id FROM registrations
       WHERE student_id = ? AND course_id = ?`,
      [studentId, courseId]
    );

    assert.equal(registrations.length, 1);

    // Check registered courses
    response = await request('/student/registered-courses');
    let registeredPage = await response.text();

    assert.match(registeredPage, /Total credit units/);
    assert.match(registeredPage, />3</);
    csrf = readCsrf(registeredPage);

    // Remove using courseId because the route expects courseId
    response = await post(
      `/student/registrations/${courseId}/remove`,
      { _csrf: csrf }
    );

    assert.equal(response.status, 302);

    response = await request('/student/registered-courses');
    registeredPage = await response.text();

    assert.match(registeredPage, /No courses registered yet/);

    // Register again and check summary
    response = await request('/student/courses');
    csrf = readCsrf(await response.text());

    response = await post(`/student/courses/${courseId}/register`, {
      _csrf: csrf
    });
    assert.equal(response.status, 302);

    response = await request('/student/summary');
    assert.match(await response.text(), /data-print/);

    // Student logout
    response = await request('/student/dashboard');
    csrf = readCsrf(await response.text());

    response = await post('/logout', { _csrf: csrf });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');

    // Administrator login
    response = await request('/admin/login');
    const adminPage = await response.text();

    assert.match(adminPage, /Administrator sign in/);
    csrf = readCsrf(adminPage);

    const invalidAdminLogin = await post('/admin/login', {
      _csrf: csrf,
      email: process.env.ADMIN_EMAIL,
      password: 'not-the-admin-password'
    });

    assert.equal(invalidAdminLogin.status, 401);

    response = await request('/admin/login');
    csrf = readCsrf(await response.text());

    response = await post('/admin/login', {
      _csrf: csrf,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD
    });

    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/admin/dashboard');

    response = await request('/admin/dashboard');
    assert.match(await response.text(), /Portal overview/);

    response = await request('/admin/students');
    assert.match(await response.text(), /Sample Student/);

    response = await request('/admin/registrations');
    assert.match(await response.text(), new RegExp(courseCode));

    // Admin course management
    response = await request('/admin/courses');
    csrf = readCsrf(await response.text());

    const adminCourseCode = `ADM${unique.slice(0, 6).toUpperCase()}`;

    response = await post('/admin/courses', {
      _csrf: csrf,
      course_code: adminCourseCode,
      course_title: 'Admin Test Course',
      credit_units: '2',
      department_id: String(departmentId),
      academic_level: '100',
      semester: 'First'
    });

    assert.equal(response.status, 302);

    const [createdCourses] = await database.execute(
      'SELECT course_id FROM courses WHERE course_code = ?',
      [adminCourseCode]
    );

    assert.equal(createdCourses.length, 1);
    adminCourseId = createdCourses[0].course_id;

    response = await request('/admin/courses');
    let adminCourses = await response.text();

    assert.match(adminCourses, new RegExp(adminCourseCode));
    assert.match(adminCourses, /Admin Test Course/);
    csrf = readCsrf(adminCourses);

    response = await post(`/admin/courses/${adminCourseId}/edit`, {
      _csrf: csrf,
      course_code: adminCourseCode,
      course_title: 'Updated Admin Test Course',
      credit_units: '3',
      department_id: String(departmentId),
      academic_level: '100',
      semester: 'Second'
    });

    assert.equal(response.status, 302);

    response = await request('/admin/courses');
    adminCourses = await response.text();

    assert.match(adminCourses, /Updated Admin Test Course/);
    csrf = readCsrf(adminCourses);

    response = await post(`/admin/courses/${adminCourseId}/delete`, {
      _csrf: csrf
    });

    assert.equal(response.status, 302);

    response = await request('/admin/courses');
    assert.doesNotMatch(await response.text(), new RegExp(adminCourseCode));
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }

    // Remove only records created by this test
    if (studentId) {
      await database.execute(
        'DELETE FROM registrations WHERE student_id = ?',
        [studentId]
      );

      await database.execute(
        'DELETE FROM students WHERE student_id = ?',
        [studentId]
      );
    }

    if (adminCourseId) {
      await database.execute(
        'DELETE FROM registrations WHERE course_id = ?',
        [adminCourseId]
      );

      await database.execute(
        'DELETE FROM courses WHERE course_id = ?',
        [adminCourseId]
      );
    }

    if (courseId) {
      await database.execute(
        'DELETE FROM registrations WHERE course_id = ?',
        [courseId]
      );

      await database.execute(
        'DELETE FROM courses WHERE course_id = ?',
        [courseId]
      );
    }

    if (createdAdminId) {
      await database.execute(
        'DELETE FROM administrators WHERE admin_id = ?',
        [createdAdminId]
      );
    }
  }
});
