import 'express-async-errors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { runMigrations } from './migrate.js';
import authRoutes from './routes/auth.js';
import dataRoutes from './routes/data.js';
import bankingOpsRoutes from './routes/banking-ops.js';
import adminUsersRoutes from './routes/admin-users.js';
import mailRoutes from './routes/mail.js';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection', reason);
});

const app = express();
app.use(cors());
app.use(express.json());

app.get('/healthz', async (_req, res) => {
  try {
    await pool.query('select 1');
    res.json({ ok: true });
  } catch (err) {
    console.error('Health check failed', err);
    res.status(503).json({ ok: false });
  }
});

app.use('/api', authRoutes);
app.use('/api', dataRoutes);
app.use('/api', bankingOpsRoutes);
app.use('/api', adminUsersRoutes);
app.use('/api', mailRoutes);

const __dirname2 = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname2, '../client');
app.use(express.static(clientDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path === '/healthz') return next();
  res.sendFile(path.join(clientDir, 'index.html'));
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error', err);
  res.status(500).json({ error: 'Internal server error' });
});

const port = Number(process.env.PORT) || 8080;

runMigrations()
  .catch((err) => {
    console.error('Migration failed — continuing anyway', err);
  })
  .finally(() => {
    app.listen(port, () => {
      console.log(`Wexfordfin API listening on port ${port}`);
    });
  });
