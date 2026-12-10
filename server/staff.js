import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import {
  date, email, fail, found, id, name, password, phone, pool, requireRole, slotInput, statuses,
  text, time, today, transaction, zone
} from './core.js';
import { active, appointmentOrder, appointmentView, book, cancel, lockAppointment, lockDoctor, move, notify } from './booking.js';
import { doctorView } from './public.js';

export const doctor = Router();
doctor.use(requireRole('doctor'), async (req, res, next) => {
  req.doctorId = found((await pool.query('SELECT id FROM doctors WHERE user_id=$1', [req.user.id])).rows[0]).id;
  next();
});
doctor.get('/appointments', async (req, res) => {
  const query = z.object({ date: date.optional(), days: z.coerce.number().int().min(1).max(7).default(1) }).parse(req.query);
  res.json((await pool.query(appointmentView + `
    WHERE a.doctor_id=$2 AND a.appointment_date >= $3::date AND a.appointment_date < $3::date+$4::int
    ORDER BY a.appointment_date,a.appointment_time
  `, [zone, req.doctorId, query.date ?? today(), query.days])).rows);
});
doctor.get('/schedule', async (req, res) => {
  const query = z.object({ date: date.optional(), days: z.coerce.number().int().min(1).max(7).default(1) }).parse(req.query);
  const result = await pool.query(`
    SELECT day::date::text AS date,o.id IS NOT NULL AS day_off,o.reason,
      coalesce(jsonb_agg(jsonb_build_object('start',left(s.start_time::text,5),'end',left(s.end_time::text,5))
        ORDER BY s.start_time) FILTER (WHERE s.id IS NOT NULL),'[]'::jsonb) AS intervals
    FROM generate_series($2::date,$2::date+$3::int-1,interval '1 day') day
    LEFT JOIN doctor_days_off o ON o.doctor_id=$1 AND o.date=day::date
    LEFT JOIN doctor_schedules s ON s.doctor_id=$1 AND s.day_of_week=extract(isodow FROM day)
    GROUP BY day,o.id ORDER BY day
  `, [req.doctorId, query.date ?? today(), query.days]);
  res.json(result.rows);
});
doctor.get('/patients', async (req, res) => {
  res.json((await pool.query(`
    SELECT u.id,u.full_name,u.email,u.phone,max(a.appointment_date)::text AS last_visit
    FROM appointments a JOIN users u ON u.id=a.patient_id WHERE a.doctor_id=$1
    GROUP BY u.id ORDER BY u.full_name
  `, [req.doctorId])).rows);
});
doctor.get('/patients/:id', async (req, res) => {
  const patientId = id.parse(req.params.id);
  const patient = found((await pool.query(`
    SELECT u.id,u.full_name,u.email,u.phone,u.birth_date::text FROM users u WHERE u.id=$1
    AND EXISTS (SELECT 1 FROM appointments WHERE doctor_id=$2 AND patient_id=u.id)
  `, [patientId, req.doctorId])).rows[0], 'Пациент не найден.');
  const visits = (await pool.query(appointmentView + ' WHERE a.patient_id=$2 AND a.doctor_id=$3' + appointmentOrder,
    [zone, patientId, req.doctorId])).rows;
  res.json({ patient, visits });
});
doctor.patch('/appointments/:id', async (req, res) => {
  const value = z.object({ status: z.enum(['completed', 'no_show']).optional(), doctor_notes: text(4000) }).parse(req.body);
  await transaction(async client => {
    const appointment = await lockAppointment(client, id.parse(req.params.id));
    if (appointment.doctor_id !== req.doctorId) fail(404, 'Приём не найден.');
    if (appointment.status === 'cancelled') fail(409, 'Приём отменён.');
    if (value.status && value.status !== appointment.status && (!active(appointment.status) || appointment.upcoming)) {
      fail(409, 'Статус можно изменить у открытого приёма после его начала.');
    }
    await client.query('UPDATE appointments SET status=$2,doctor_notes=$3 WHERE id=$1',
      [appointment.id, value.status ?? appointment.status, value.doctor_notes]);
    if (value.status && value.status !== appointment.status) {
      await notify(client, appointment.patient_id, 'Статус визита обновлён.');
    }
  });
  res.sendStatus(204);
});
doctor.get('/days-off', async (req, res) => {
  res.json((await pool.query('SELECT id,date::text,reason FROM doctor_days_off WHERE doctor_id=$1 ORDER BY date', [req.doctorId])).rows);
});
doctor.post('/days-off', async (req, res) => {
  const input = z.object({ date, reason: text(300).optional() }).parse(req.body);
  if (input.date < today()) fail(400, 'Выберите сегодняшнюю или будущую дату.');
  await transaction(async client => {
    await lockDoctor(client, req.doctorId);
    const result = await client.query(`
      SELECT id FROM appointments WHERE doctor_id=$1 AND appointment_date=$2 AND status IN ('pending','confirmed')
    `, [req.doctorId, input.date]);
    if (result.rowCount) fail(409, 'Сначала перенесите или отмените записи на эту дату.');
    await client.query('INSERT INTO doctor_days_off (doctor_id,date,reason) VALUES ($1,$2,$3)',
      [req.doctorId, input.date, input.reason ?? '']);
  });
  res.sendStatus(201);
});
doctor.delete('/days-off/:id', async (req, res) => {
  await transaction(async client => {
    await lockDoctor(client, req.doctorId);
    await client.query('DELETE FROM doctor_days_off WHERE id=$1 AND doctor_id=$2', [id.parse(req.params.id), req.doctorId]);
  });
  res.sendStatus(204);
});

export const admin = Router();
admin.use(requireRole('admin'));
const specialtyData = z.object({ name, description: text(400), icon: text(32).min(1) });
const serviceData = z.object({
  name, specialty_id: id, price: z.coerce.number().finite().min(0).max(99999999.99),
  duration_minutes: z.coerce.number().int().min(5).max(480)
});
const doctorData = z.object({
  full_name: name, email, phone, password: password.optional(), specialty_id: id,
  experience_years: z.coerce.number().int().min(0).max(80), education: text(500), bio: text(1600),
  photo_url: text(500).refine(value => !value || /^\/(?!\/)[^\\\s]+$/.test(value) || /^https:\/\//.test(value)),
  is_active: z.boolean()
});
const shiftData = z.object({
  day_of_week: z.coerce.number().int().min(1).max(7), start_time: time,
  end_time: z.union([time, z.literal('24:00')]), slot_duration_minutes: z.coerce.number().int().min(5).max(480)
});
const adminBooking = slotInput.extend({ patient_id: id, reason: text().optional(), status: statuses });
const hasFuture = `
  SELECT id FROM appointments WHERE doctor_id=$1 AND status IN ('pending','confirmed')
  AND appointment_date+appointment_time > statement_timestamp() AT TIME ZONE $2
`;

admin.get('/doctors', async (req, res) => {
  const result = await pool.query('SELECT listing.*, account.email, account.phone FROM (' + doctorView +
    ') listing JOIN users account ON account.id=listing.user_id ORDER BY listing.id');
  res.json(result.rows);
});
admin.post('/doctors', async (req, res) => {
  const v = doctorData.extend({ password }).parse(req.body);
  const hash = await bcrypt.hash(v.password, 12);
  const item = await transaction(async client => {
    const user = (await client.query(`
      INSERT INTO users (full_name,email,phone,password_hash,role) VALUES ($1,$2,$3,$4,'doctor') RETURNING id
    `, [v.full_name, v.email, v.phone, hash])).rows[0];
    return (await client.query(`
      INSERT INTO doctors (user_id,specialty_id,experience_years,education,bio,photo_url,is_active)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
    `, [user.id, v.specialty_id, v.experience_years, v.education, v.bio, v.photo_url || null, v.is_active])).rows[0];
  });
  res.status(201).json(item);
});
admin.patch('/doctors/:id', async (req, res) => {
  const v = doctorData.parse(req.body);
  const doctorId = id.parse(req.params.id);
  const hash = v.password ? await bcrypt.hash(v.password, 12) : null;
  await transaction(async client => {
    const item = await lockDoctor(client, doctorId);
    if ((!v.is_active || v.specialty_id !== item.specialty_id) && (await client.query(hasFuture, [doctorId, zone])).rowCount) {
      fail(409, 'Перенесите или отмените предстоящие записи врача.');
    }
    await client.query(`
      UPDATE users SET full_name=$2,email=$3,phone=$4,password_hash=coalesce($5,password_hash) WHERE id=$1
    `, [item.user_id, v.full_name, v.email, v.phone, hash]);
    await client.query(`
      UPDATE doctors SET specialty_id=$2,experience_years=$3,education=$4,bio=$5,photo_url=$6,is_active=$7 WHERE id=$1
    `, [doctorId, v.specialty_id, v.experience_years, v.education, v.bio, v.photo_url || null, v.is_active]);
  });
  res.sendStatus(204);
});
admin.delete('/doctors/:id', async (req, res) => {
  await transaction(async client => {
    const doctorId = id.parse(req.params.id);
    const item = await lockDoctor(client, doctorId);
    if ((await client.query(hasFuture, [doctorId, zone])).rowCount) fail(409, 'Перенесите или отмените предстоящие записи врача.');
    if ((await client.query('SELECT 1 FROM appointments WHERE doctor_id=$1 LIMIT 1', [doctorId])).rowCount) {
      await client.query('UPDATE doctors SET is_active=false WHERE id=$1', [doctorId]);
    } else {
      await client.query('DELETE FROM doctors WHERE id=$1', [doctorId]);
      await client.query('DELETE FROM users WHERE id=$1', [item.user_id]);
    }
  });
  res.sendStatus(204);
});

// Route definitions keep SQL identifiers fixed. Request values are always query parameters.
for (const resource of [
  {
    path: '/specialties', read: 'SELECT * FROM specialties ORDER BY id', schema: specialtyData, values: v => [v.name, v.description, v.icon],
    insert: 'INSERT INTO specialties (name,description,icon) VALUES ($1,$2,$3) RETURNING id',
    update: 'UPDATE specialties SET name=$1,description=$2,icon=$3 WHERE id=$4 RETURNING id',
    remove: 'DELETE FROM specialties WHERE id=$1 RETURNING id'
  },
  {
    path: '/services', read: 'SELECT v.*,s.name AS specialty FROM services v JOIN specialties s ON s.id=v.specialty_id ORDER BY s.id,v.id', schema: serviceData, values: v => [v.name, v.specialty_id, v.price, v.duration_minutes],
    insert: 'INSERT INTO services (name,specialty_id,price,duration_minutes) VALUES ($1,$2,$3,$4) RETURNING id',
    update: 'UPDATE services SET name=$1,specialty_id=$2,price=$3,duration_minutes=$4 WHERE id=$5 AND (specialty_id=$2 OR NOT EXISTS (SELECT 1 FROM appointments WHERE service_id=$5)) RETURNING id',
    remove: 'DELETE FROM services WHERE id=$1 RETURNING id'
  }
]) {
  admin.get(resource.path, async (req, res) => res.json((await pool.query(resource.read)).rows));
  admin.post(resource.path, async (req, res) => {
    const result = await pool.query(resource.insert, resource.values(resource.schema.parse(req.body)));
    res.status(201).json(result.rows[0]);
  });
  admin.patch(resource.path + '/:id', async (req, res) => {
    const result = await pool.query(resource.update, [...resource.values(resource.schema.parse(req.body)), id.parse(req.params.id)]);
    if (!result.rowCount) fail(409, 'Проверьте, существует ли запись и можно ли изменить её связи.');
    res.sendStatus(204);
  });
  admin.delete(resource.path + '/:id', async (req, res) => {
    found((await pool.query(resource.remove, [id.parse(req.params.id)])).rows[0]);
    res.sendStatus(204);
  });
}

admin.get('/doctors/:id/schedules', async (req, res) => {
  const result = await pool.query(`
    SELECT id,day_of_week,to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time,
      slot_duration_minutes FROM doctor_schedules WHERE doctor_id=$1 ORDER BY day_of_week,start_time
  `, [id.parse(req.params.id)]);
  res.json(result.rows);
});
admin.put('/doctors/:id/schedules', async (req, res) => {
  const shifts = z.array(shiftData).max(42).parse(req.body);
  const doctorId = id.parse(req.params.id);
  await transaction(async client => {
    await lockDoctor(client, doctorId);
    await client.query('DELETE FROM doctor_schedules WHERE doctor_id=$1', [doctorId]);
    for (const s of shifts) {
      await client.query(`
        INSERT INTO doctor_schedules (doctor_id,day_of_week,start_time,end_time,slot_duration_minutes)
        VALUES ($1,$2,$3,$4,$5)
      `, [doctorId, s.day_of_week, s.start_time, s.end_time, s.slot_duration_minutes]);
    }
    const invalid = await client.query(`
      SELECT a.id FROM appointments a WHERE a.id IN (` + hasFuture + `)
        AND NOT EXISTS (
          SELECT 1 FROM doctor_schedules s WHERE s.doctor_id=a.doctor_id
            AND s.day_of_week=extract(isodow FROM a.appointment_date)
            AND a.appointment_time >= s.start_time
            AND extract(epoch FROM a.appointment_time-s.start_time)+a.duration_minutes*60
                <= extract(epoch FROM s.end_time-s.start_time)
            AND mod(extract(epoch FROM a.appointment_time-s.start_time)::int,s.slot_duration_minutes*60)=0
        )
    `, [doctorId, zone]);
    if (invalid.rowCount) fail(409, 'Новое расписание конфликтует с предстоящими приёмами.');
  });
  res.sendStatus(204);
});
admin.get('/patients', async (req, res) => {
  res.json((await pool.query(`
    SELECT u.id,u.full_name,u.email,u.phone,u.birth_date::text,count(a.id)::int AS visits
    FROM users u LEFT JOIN appointments a ON a.patient_id=u.id WHERE u.role='patient' GROUP BY u.id ORDER BY u.full_name
  `)).rows);
});
admin.get('/appointments', async (req, res) => {
  const query = z.object({ date: date.optional(), doctor_id: id.optional(), status: statuses.optional() }).parse(req.query);
  res.json((await pool.query(appointmentView + `
    WHERE ($2::date IS NULL OR a.appointment_date=$2) AND ($3::int IS NULL OR a.doctor_id=$3)
      AND ($4::text IS NULL OR a.status=$4)
  ` + appointmentOrder, [zone, query.date ?? null, query.doctor_id ?? null, query.status ?? null])).rows);
});
admin.post('/appointments', async (req, res) => {
  const input = adminBooking.parse(req.body);
  if (!active(input.status)) fail(400, 'Для новой записи выберите открытый статус.');
  const item = await transaction(async client => {
    found((await client.query("SELECT id FROM users WHERE id=$1 AND role='patient'", [input.patient_id])).rows[0], 'Пациент не найден.');
    return book(client, input, input.patient_id, input.status);
  });
  res.status(201).json(item);
});
admin.patch('/appointments/:id', async (req, res) => {
  const input = adminBooking.omit({ patient_id: true }).parse(req.body);
  await transaction(async client => {
    const appointment = await lockAppointment(client, id.parse(req.params.id));
    const moved = ['doctor_id', 'service_id', 'date', 'time'].some(key => input[key] !== appointment[key]);
    if (moved || (active(input.status) && !active(appointment.status))) {
      if (!active(input.status)) fail(400, 'При переносе выберите открытый статус.');
      await move(client, appointment, input, input.status);
    } else if (input.status === 'cancelled' && active(appointment.status)) {
      await cancel(client, appointment);
    } else {
      if (['completed', 'no_show'].includes(input.status) && appointment.upcoming) fail(409, 'Время приёма ещё не наступило.');
      await client.query('UPDATE appointments SET status=$2,reason=$3 WHERE id=$1',
        [appointment.id, input.status, input.reason ?? appointment.reason]);
      if (input.status !== appointment.status) await notify(client, appointment.patient_id, 'Статус визита обновлён.');
    }
  });
  res.sendStatus(204);
});
admin.patch('/appointments/:id/cancel', async (req, res) => {
  await transaction(async client => cancel(client, await lockAppointment(client, id.parse(req.params.id))));
  res.sendStatus(204);
});
admin.get('/stats', async (req, res) => {
  const results = await Promise.all([
    pool.query(`
      SELECT count(*)::int AS total,count(*) FILTER (WHERE status='cancelled')::int AS cancelled
      FROM appointments
    `),
    pool.query(`
      SELECT days.day::date::text AS date,count(a.id)::int AS total
      FROM generate_series($1::date-6,$1::date+7,interval '1 day') AS days(day)
      LEFT JOIN appointments a ON a.appointment_date=days.day::date GROUP BY days.day ORDER BY days.day
    `, [today()]),
    pool.query(`
      WITH capacity AS (
        SELECT s.doctor_id,sum(extract(epoch FROM s.end_time-s.start_time)/60)::int AS minutes
        FROM generate_series($1::date,$1::date+6,interval '1 day') AS days(day)
        JOIN doctor_schedules s ON s.day_of_week=extract(isodow FROM days.day)
        WHERE NOT EXISTS (SELECT 1 FROM doctor_days_off o WHERE o.doctor_id=s.doctor_id AND o.date=days.day::date)
        GROUP BY s.doctor_id
      ), booked AS (
        SELECT doctor_id,sum(duration_minutes)::int AS minutes,count(*)::int AS visits FROM appointments
        WHERE appointment_date BETWEEN $1::date AND $1::date+6 AND status IN ('pending','confirmed','completed')
        GROUP BY doctor_id
      )
      SELECT d.id,u.full_name,coalesce(b.minutes,0) AS booked_minutes,coalesce(c.minutes,0) AS capacity_minutes,
        coalesce(b.visits,0) AS visits FROM doctors d JOIN users u ON u.id=d.user_id
      LEFT JOIN booked b ON b.doctor_id=d.id LEFT JOIN capacity c ON c.doctor_id=d.id WHERE d.is_active ORDER BY d.id
    `, [today()])
  ]);
  res.json({ ...results[0].rows[0], days: results[1].rows, doctors: results[2].rows });
});

