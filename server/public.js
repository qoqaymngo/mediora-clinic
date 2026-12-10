import { Router } from 'express';
import { z } from 'zod';
import { date, found, id, pool, text, zone } from './core.js';
import { getSlots } from './booking.js';

export const catalog = Router();
export const doctorView = `
  SELECT d.id, d.user_id, d.specialty_id, d.experience_years, d.education, d.bio, d.photo_url, d.is_active,
    u.full_name, s.name AS specialty, s.icon, coalesce(rv.rating, 0) AS rating, rv.review_count
  FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id
  CROSS JOIN LATERAL (
    SELECT round(avg(rating),1)::float AS rating, count(*)::int AS review_count
    FROM reviews WHERE doctor_id=d.id
  ) rv
`;
const reviewView = `
  SELECT r.id,r.rating,r.comment,r.created_at,p.full_name AS patient_name,u.full_name AS doctor_name
  FROM reviews r JOIN users p ON p.id=r.patient_id JOIN doctors d ON d.id=r.doctor_id
  JOIN users u ON u.id=d.user_id
`;

catalog.get('/content', async (req, res) => {
  const result = await pool.query('SELECT key,value FROM clinic_content');
  res.json({ ...Object.fromEntries(result.rows.map(row => [row.key, row.value])), timezone: zone });
});
catalog.get('/specialties', async (req, res) => {
  res.json((await pool.query('SELECT * FROM specialties ORDER BY id')).rows);
});
catalog.get('/services', async (req, res) => {
  const { specialty } = z.object({ specialty: id.optional() }).parse(req.query);
  res.json((await pool.query(`
    SELECT v.*, s.name AS specialty FROM services v JOIN specialties s ON s.id=v.specialty_id
    WHERE ($1::int IS NULL OR v.specialty_id=$1) ORDER BY s.id,v.id
  `, [specialty ?? null])).rows);
});
catalog.get('/reviews', async (req, res) => {
  res.json((await pool.query(reviewView + ' WHERE d.is_active ORDER BY r.created_at DESC,r.id DESC LIMIT 6')).rows);
});
catalog.get('/doctors', async (req, res) => {
  const query = z.object({
    specialty: id.optional(), search: text(120).optional(), rating: z.coerce.number().min(0).max(5).optional(),
    date: date.optional()
  }).parse(req.query);
  const doctors = (await pool.query(doctorView + `
    WHERE d.is_active AND ($1::int IS NULL OR d.specialty_id=$1)
      AND ($2::text IS NULL OR strpos(lower(u.full_name),lower($2))>0)
      AND ($3::float IS NULL OR coalesce(rv.rating,0)>=$3)
    ORDER BY d.id
  `, [query.specialty ?? null, query.search ?? null, query.rating ?? null])).rows;
  if (!query.date) return res.json(doctors);
  const filtered = await Promise.all(doctors.map(async doctor => {
    const serviceIds = (await pool.query('SELECT id FROM services WHERE specialty_id=$1', [doctor.specialty_id])).rows;
    const slots = await Promise.all(serviceIds.map(service => getSlots({
      doctor_id: doctor.id, service_id: service.id, date: query.date
    })));
    return slots.some(group => group.some(slot => slot.available)) ? doctor : null;
  }));
  res.json(filtered.filter(Boolean));
});
catalog.get('/doctors/:id', async (req, res) => {
  const doctorId = id.parse(req.params.id);
  const doctor = found((await pool.query(doctorView + ' WHERE d.id=$1 AND d.is_active', [doctorId])).rows[0], 'Врач не найден.');
  const [reviews, services] = await Promise.all([
    pool.query(reviewView + ' WHERE d.id=$1 ORDER BY r.created_at DESC,r.id DESC', [doctorId]),
    pool.query('SELECT * FROM services WHERE specialty_id=$1 ORDER BY id', [doctor.specialty_id])
  ]);
  res.json({ ...doctor, reviews: reviews.rows, services: services.rows });
});
catalog.get('/doctors/:id/slots', async (req, res) => {
  const query = z.object({ date, service_id: id.optional(), appointment_id: id.optional() }).parse(req.query);
  const doctorId = id.parse(req.params.id);
  const options = { ...query, doctor_id: doctorId };
  if (query.appointment_id) {
    if (!req.user) return res.status(401).json({ error: 'Войдите в аккаунт.' });
    const previous = found((await pool.query(`
      SELECT id,patient_id,service_id,duration_minutes FROM appointments WHERE id=$1
    `, [query.appointment_id])).rows[0]);
    if (req.user.role !== 'admin' && req.user.id !== previous.patient_id) {
      return res.status(403).json({ error: 'Приём принадлежит другому пациенту.' });
    }
    options.excludedId = previous.id;
    if (previous.service_id === query.service_id) options.duration = previous.duration_minutes;
  }
  res.json(await getSlots(options));
});

