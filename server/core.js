import 'dotenv/config';
import pg from 'pg';
import { z } from 'zod';

export const zone = process.env.CLINIC_TIME_ZONE || 'Asia/Qyzylorda';
export const pool = new pg.Pool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  connectionTimeoutMillis: 5000
});
pool.on('error', (error) => console.error('PostgreSQL:', error.message));
export const date = z.iso.date();
export const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Укажите время в формате ЧЧ:ММ.');
export const id = z.coerce.number().int().min(1).max(2147483647);
export const text = (limit = 1000) => z.string().trim().max(limit);
export const name = text(120).min(2);
export const email = z.string().trim().max(254).toLowerCase().pipe(z.email());
export const phone = z.string().trim().max(32).transform(value => value.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{7,15}$/, 'Введите корректный телефон.'));
export const password = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Пароль должен занимать не более 72 байт.');
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
export const profile = z.object({
  full_name: name, email, phone,
  birth_date: date.refine(value => value >= '1900-01-01' && value <= today(), 'Проверьте дату рождения.').nullable().optional()
});
export const registration = profile.extend({ password });
export const statuses = z.enum(['pending', 'confirmed', 'completed', 'cancelled', 'no_show']);
export const slotInput = z.object({ doctor_id: id, service_id: id, date, time });
export const identity = 'id, full_name, email, phone, birth_date::text, role';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function fail(status, message) {
  throw new HttpError(status, message);
}

export function found(row, message = 'Запись не найдена.') {
  if (!row) fail(404, message);
  return row;
}

export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function loginSession(req, user) {
  await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.userId = user.id;
  await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Войдите в аккаунт.'));
    if (req.user.role !== role) return next(new HttpError(403, 'У вас нет доступа к этому разделу.'));
    next();
  };
}

export function sendErrors(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error instanceof z.ZodError) {
    const details = error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message }));
    return res.status(400).json({ error: 'Проверьте введённые данные.', details });
  }
  if (error.code === '23505' || error.code === '23P01') {
    return res.status(409).json({ error: 'Запись уже существует или время пересекается с существующей записью.' });
  }
  if (error.code === '23503' || error.code === '23514') {
    return res.status(409).json({ error: 'Связанные данные или ограничения базы не позволяют выполнить изменение.' });
  }
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: 'Проверьте формат запроса.' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Сервис временно недоступен. Попробуйте ещё раз.' });
}

