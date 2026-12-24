
const app = require('./app');
const database = require('./config/mysql');

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // Confirm that MySQL is reachable.
    await database.query('SELECT 1');

    // Create the administrator if bootstrap details are configured.
    await database.ensureBootstrapAdmin();

    app.listen(PORT, () => {
      console.log(`Course portal running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Unable to start the portal:', error);
    process.exitCode = 1;
  }
}

startServer();
