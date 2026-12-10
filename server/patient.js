import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import {
  date, email, fail, id, identity, loginSession, pool, profile, registration,
  requireRole, slotInput, text, time, transaction, zone
} from './core.js';
import { active, appointmentOrder, appointmentView, book, cancel, lockAppointment, move } from './booking.js';

export const patient = Router();
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 35, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Слишком много попыток. Попробуйте чуть позже.' }
});
const dummyHash = await bcrypt.hash('invalid-password-placeholder', 12);
const patientOnly = requireRole('patient');

async function createPatient(db, details, hash) {
  return (await db.query(`
    INSERT INTO users (full_name,email,phone,birth_date,password_hash)
    VALUES ($1,$2,$3,$4,$5) RETURNING ` + identity,
  [details.full_name, details.email, details.phone, details.birth_date ?? null, hash])).rows[0];
}

patient.post('/auth/register', authLimit, async (req, res) => {
  const details = registration.parse(req.body);
  const user = await createPatient(pool, details, await bcrypt.hash(details.password, 12));
  await loginSession(req, user);
  res.status(201).json(user);
});
patient.post('/auth/login', authLimit, async (req, res) => {
  const details = z.object({ email, password: z.string().min(1).max(72) }).parse(req.body);
  const user = (await pool.query(
    'SELECT ' + identity + ', password_hash FROM users WHERE email=$1', [details.email]
  )).rows[0];
  if (!(await bcrypt.compare(details.password, user?.password_hash || dummyHash)) || !user) {
    fail(401, 'Неверный email или пароль.');
  }
  delete user.password_hash;
  await loginSession(req, user);
  res.json(user);
});
patient.get('/auth/me', (req, res) => res.json(req.user ?? null));
patient.post('/auth/logout', async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
  res.clearCookie('mediora.sid', { path: '/' }).sendStatus(204);
});
patient.patch('/profile', patientOnly, async (req, res) => {
  const value = profile.parse(req.body);
  const result = await pool.query(`
    UPDATE users SET full_name=$2,email=$3,phone=$4,birth_date=$5 WHERE id=$1 RETURNING ` + identity,
  [req.user.id, value.full_name, value.email, value.phone, value.birth_date ?? null]);
  res.json(result.rows[0]);
});
patient.get('/notifications', patientOnly, async (req, res) => {
  res.json((await pool.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,id DESC', [req.user.id])).rows);
});
patient.patch('/notifications/:id/read', patientOnly, async (req, res) => {
  await pool.query('UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2', [id.parse(req.params.id), req.user.id]);
  res.sendStatus(204);
});
patient.post('/appointments', authLimit, async (req, res) => {
  const input = slotInput.extend({ reason: text().optional(), guest: registration.optional() }).parse(req.body);
  if (req.user && req.user.role !== 'patient') fail(403, 'Для самостоятельной записи нужен аккаунт пациента.');
  if (!req.user && !input.guest) fail(401, 'Войдите или заполните данные для регистрации.');
  const hash = !req.user && await bcrypt.hash(input.guest.password, 12);
  let user = req.user;
  const appointment = await transaction(async client => {
    if (!user) {
      const existing = (await client.query('SELECT id FROM users WHERE email=$1', [input.guest.email])).rowCount;
      if (existing) fail(409, 'Этот email уже зарегистрирован. Войдите и повторите запись.');
      user = await createPatient(client, input.guest, hash);
    }
    return book(client, input, user.id);
  });
  if (!req.user) await loginSession(req, user);
  res.status(201).json(appointment);
});
patient.get('/appointments/my', patientOnly, async (req, res) => {
  const result = await pool.query(appointmentView + ' WHERE a.patient_id=$2' + appointmentOrder, [zone, req.user.id]);
  for (const appointment of result.rows) delete appointment.doctor_notes;
  res.json(result.rows);
});
patient.patch('/appointments/:id/cancel', patientOnly, async (req, res) => {
  await transaction(async client => {
    const appointment = await lockAppointment(client, id.parse(req.params.id));
    if (appointment.patient_id !== req.user.id) fail(404, 'Приём не найден.');
    if (!appointment.upcoming) fail(409, 'Время приёма уже прошло.');
    await cancel(client, appointment);
  });
  res.sendStatus(204);
});
patient.patch('/appointments/:id/reschedule', patientOnly, async (req, res) => {
  const input = z.object({ date, time }).parse(req.body);
  await transaction(async client => {
    const appointment = await lockAppointment(client, id.parse(req.params.id));
    if (appointment.patient_id !== req.user.id) fail(404, 'Приём не найден.');
    if (!active(appointment.status) || !appointment.upcoming) fail(409, 'Перенос недоступен для этого приёма.');
    await move(client, appointment, { ...appointment, ...input }, 'pending');
  });
  res.sendStatus(204);
});
patient.post('/reviews', patientOnly, async (req, res) => {
  const input = z.object({ appointment_id: id, rating: z.coerce.number().int().min(1).max(5), comment: text().optional() }).parse(req.body);
  await transaction(async client => {
    const appointment = await lockAppointment(client, input.appointment_id);
    if (appointment.patient_id !== req.user.id) fail(404, 'Приём не найден.');
    if (appointment.status !== 'completed') fail(409, 'Отзыв можно оставить после завершённого приёма.');
    await client.query('INSERT INTO reviews (appointment_id,patient_id,doctor_id,rating,comment) VALUES ($1,$2,$3,$4,$5)',
      [appointment.id, req.user.id, appointment.doctor_id, input.rating, input.comment ?? '']);
  });
  res.sendStatus(201);
});

