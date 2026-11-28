import 'dotenv/config';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { seedPredefinedDoctor } from './seed/seedDoctor.js';
import { validateAIProvidersOnStartup } from './services/aiProviderService.js';

const PORT = process.env.PORT || 5000;

async function start() {
  try {
    await connectDB();
    await seedPredefinedDoctor();
  } catch (dbErr) {
    console.error(
      'Database connection unavailable — starting server in degraded mode:',
      dbErr.message
    );
  }
  await validateAIProvidersOnStartup();
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`HealthTriage backend listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
