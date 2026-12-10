import { pool, found, fail, zone } from './core.js';

export const active = status => ['pending', 'confirmed'].includes(status);
export const appointmentView = `
  SELECT a.id, a.patient_id, a.doctor_id, a.service_id, a.appointment_date::text,
    to_char(a.appointment_time, 'HH24:MI') AS appointment_time,
    a.duration_minutes, a.status, a.reason, a.doctor_notes,
    p.full_name AS patient_name, u.full_name AS doctor_name, s.name AS service_name,
    r.id AS review_id,
    a.appointment_date + a.appointment_time > statement_timestamp() AT TIME ZONE $1 AS upcoming
  FROM appointments a JOIN users p ON p.id=a.patient_id
  JOIN doctors d ON d.id=a.doctor_id JOIN users u ON u.id=d.user_id
  JOIN services s ON s.id=a.service_id LEFT JOIN reviews r ON r.appointment_id=a.id
`;
export const appointmentOrder = ' ORDER BY a.appointment_date DESC, a.appointment_time DESC, a.id DESC';

export async function lockDoctor(client, doctorId) {
  return found((await client.query('SELECT * FROM doctors WHERE id=$1 FOR UPDATE', [doctorId])).rows[0], 'Врач не найден.');
}

export async function lockAppointment(client, appointmentId) {
  return found((await client.query(`
    SELECT id, patient_id, doctor_id, service_id, appointment_date::text AS date,
      to_char(appointment_time, 'HH24:MI') AS time, duration_minutes, status, reason, doctor_notes,
      appointment_date + appointment_time > statement_timestamp() AT TIME ZONE $2 AS upcoming
    FROM appointments WHERE id=$1 FOR UPDATE
  `, [appointmentId, zone])).rows[0], 'Приём не найден.');
}

export async function getSlots({ doctor_id, service_id, date, excludedId = null, duration = null }, client = pool) {
  const doctor = found((await client.query('SELECT specialty_id, is_active FROM doctors WHERE id=$1', [doctor_id])).rows[0], 'Врач не найден.');
  if (!doctor.is_active) return [];
  let serviceDuration = duration;
  if (service_id && serviceDuration === null) {
    const service = found((await client.query(
      'SELECT duration_minutes FROM services WHERE id=$1 AND specialty_id=$2',
      [service_id, doctor.specialty_id]
    )).rows[0], 'Услуга этого врача недоступна.');
    serviceDuration = service.duration_minutes;
  }
  const result = await client.query(`
    WITH candidates AS (
      SELECT generate_series($2::date + ds.start_time,
        $2::date + ds.end_time - coalesce($3::int, ds.slot_duration_minutes) * interval '1 minute',
        ds.slot_duration_minutes * interval '1 minute') AS starts,
        coalesce($3::int, ds.slot_duration_minutes) * interval '1 minute' AS length
      FROM doctor_schedules ds
      WHERE ds.doctor_id=$1 AND ds.day_of_week=extract(isodow FROM $2::date)
        AND NOT EXISTS (SELECT 1 FROM doctor_days_off off WHERE off.doctor_id=$1 AND off.date=$2)
    )
    SELECT to_char(c.starts, 'HH24:MI') AS time,
      NOT EXISTS (
        SELECT 1 FROM appointments a WHERE a.doctor_id=$1 AND a.appointment_date=$2
          AND a.status IN ('pending','confirmed') AND ($5::int IS NULL OR a.id<>$5)
          AND a.appointment_date+a.appointment_time < c.starts+c.length
          AND a.appointment_date+a.appointment_time+a.duration_minutes*interval '1 minute' > c.starts
      ) AS available
    FROM candidates c
    WHERE c.starts > statement_timestamp() AT TIME ZONE $4
    ORDER BY c.starts
  `, [doctor_id, date, serviceDuration, zone, excludedId]);
  return result.rows;
}

export async function verifySlot(client, input, previous) {
  const doctor = await lockDoctor(client, input.doctor_id);
  if (!doctor.is_active) fail(409, 'Врач больше не принимает записи.');
  const service = found((await client.query(
    'SELECT id, duration_minutes FROM services WHERE id=$1 AND specialty_id=$2 FOR SHARE',
    [input.service_id, doctor.specialty_id]
  )).rows[0], 'Услуга этого врача недоступна.');
  const duration = previous?.service_id === input.service_id ? previous.duration_minutes : service.duration_minutes;
  const slots = await getSlots({ ...input, excludedId: previous?.id, duration }, client);
  if (!slots.some(slot => slot.time === input.time && slot.available)) {
    fail(409, 'Это время недоступно. Выберите другой слот.');
  }
}

export async function notify(client, userId, message) {
  await client.query('INSERT INTO notifications (user_id,message) VALUES ($1,$2)', [userId, message]);
}

export async function book(client, input, patientId, status = 'pending') {
  await verifySlot(client, input);
  const result = await client.query(`
    INSERT INTO appointments (patient_id,doctor_id,service_id,appointment_date,appointment_time,reason,status)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
  `, [patientId, input.doctor_id, input.service_id, input.date, input.time, input.reason || '', status]);
  await notify(client, patientId, 'Запись создана. Детали доступны в разделе «Мои записи».');
  return result.rows[0];
}

export async function cancel(client, appointment) {
  if (!active(appointment.status)) fail(409, 'Этот приём уже закрыт.');
  await client.query("UPDATE appointments SET status='cancelled' WHERE id=$1", [appointment.id]);
  await notify(client, appointment.patient_id, 'Приём отменён.');
}

export async function move(client, appointment, input, status = appointment.status) {
  await verifySlot(client, input, appointment);
  await client.query(`
    UPDATE appointments SET doctor_id=$2,service_id=$3,appointment_date=$4,appointment_time=$5,reason=$6,status=$7
    WHERE id=$1
  `, [appointment.id, input.doctor_id, input.service_id, input.date, input.time,
    input.reason ?? appointment.reason, status]);
  await notify(client, appointment.patient_id, 'Детали приёма изменились. Проверьте раздел «Мои записи».');
}

