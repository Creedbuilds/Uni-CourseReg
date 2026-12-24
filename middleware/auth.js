const crypto = require('node:crypto');

function setFlash(req, type, text) {
  req.session.flashMessage = { type, text };
}

function establishSession(req, user, res, next, redirectTo) {
  req.session.regenerate((error) => {
    if (error) {
      next(error);
      return;
    }

    req.session.user = user;

    req.session.save((saveError) => {
      if (saveError) {
        next(saveError);
        return;
      }

      res.redirect(redirectTo);
    });
  });
}

function requireStudent(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'student') {
    return res.redirect('/student/login');
  }

  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') {
    return res.redirect('/admin/login');
  }

  next();
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const submitted = String(req.body?._csrf || '');
  const expected = String(req.session.csrfToken || '');

  if (
    !submitted ||
    submitted.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(expected))
  ) {
    return res.status(403).send('Invalid or missing security token.');
  }

  next();
}

function attachViewLocals(req, res, next) {
  res.locals.currentUser = req.session.user || null;
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.flashMessage = req.session.flashMessage || null;

  delete req.session.flashMessage;

  next();
}

module.exports = {
  setFlash,
  establishSession,
  requireStudent,
  requireAdmin,
  csrfProtection,
  attachViewLocals
};
