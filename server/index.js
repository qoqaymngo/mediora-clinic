import express from 'express';
import session from 'express-session';
import pgSession from 'connect-pg-simple';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { fail, identity, pool, sendErrors, zone } from './core.js';
import { catalog } from './public.js';
import { patient } from './patient.js';
import { admin, doctor } from './staff.js';

const port = Number(process.env.PORT || 3000);
const secret = process.env.SESSION_SECRET;
const production = process.env.NODE_ENV === 'production';
if (!secret || secret.length < 32 || secret.startsWith('replace_with_')) {
  throw new Error('Задайте случайный SESSION_SECRET длиной от 32 символов в .env.');
}
new Intl.DateTimeFormat('ru', { timeZone: zone });
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const app = express();
if (production && process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(helmet({
  strictTransportSecurity: production ? undefined : false,
  contentSecurityPolicy: { directives: {
    frameSrc: ["'self'", 'https://www.openstreetmap.org'],
    imgSrc: ["'self'", 'https:', 'data:'],
    upgradeInsecureRequests: production ? [] : null
  } }
}));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('Origin');
    if ((origin && origin !== req.protocol + '://' + req.get('Host')) || req.get('Sec-Fetch-Site') === 'cross-site') {
      fail(403, 'Запрос с этого сайта запрещён.');
    }
  }
  next();
}, express.json({ limit: '32kb' }), session({
  store: new (pgSession(session))({ pool, tableName: 'user_sessions' }),
  name: 'mediora.sid', secret, saveUninitialized: false, resave: false,
  cookie: { httpOnly: true, sameSite: 'strict', secure: production, maxAge: 7 * 24 * 60 * 60 * 1000 }
}), async (req, res, next) => {
  if (req.session.userId) {
    req.user = (await pool.query('SELECT ' + identity + ' FROM users WHERE id=$1', [req.session.userId])).rows[0];
  }
  next();
});
app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1 FROM user_sessions LIMIT 1');
  res.json({ status: 'ok' });
});
app.use('/api/doctor', doctor);
app.use('/api/admin', admin);
app.use('/api', catalog, patient);
app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
app.use(express.static(publicDir, { index: false }));
app.get(/^(?!\/assets\/).*/, (req, res) => res.sendFile('index.html', { root: publicDir }));
app.use(sendErrors);

try {
  await pool.query('SELECT 1 FROM clinic_content LIMIT 1');
  app.listen(port, process.env.HOST || '127.0.0.1', () => console.log('Медиора: http://127.0.0.1:' + port));
} catch (error) {
  console.error('Проверьте настройки PostgreSQL и выполните db/schema.sql.', error.message);
  await pool.end();
  process.exitCode = 1;
}

