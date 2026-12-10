import assert from 'node:assert/strict';
import { test } from 'node:test';
import { date, email, phone, slotInput } from '../server/core.js';
import { active } from '../server/booking.js';

test('строгие даты, время, положительные id и нормализация контактов', () => {
  assert.equal(date.safeParse('2026-02-29').success, false);
  assert.equal(date.safeParse('2028-02-29').success, true);
  assert.equal(slotInput.safeParse({ doctor_id: 0, service_id: 3, date: '2026-12-05', time: '09:00' }).success, false);
  assert.equal(slotInput.safeParse({ doctor_id: 1, service_id: 3, date: '2026-12-05', time: '24:00' }).success, false);
  assert.equal(phone.parse('+7 (700) 111-22-33'), '+77001112233');
  assert.equal(email.parse('  Test@EXAMPLE.com '), 'test@example.com');
  assert.deepEqual(['pending', 'confirmed', 'cancelled', 'completed', 'no_show'].map(active),
    [true, true, false, false, false]);
});

const base = process.env.CLINIC_TEST_URL;
const demoPassword = 'MedioraDemo2026!';
async function request(path, { method = 'GET', body, cookie, status = 200 } = {}) {
  const response = await fetch(base + '/api' + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : null;
  const expected = Array.isArray(status) ? status : [status];
  assert.ok(expected.includes(response.status), method + ' ' + path + ' → ' + response.status + ': ' + JSON.stringify(data));
  return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function staffLogin(account) {
  return (await request('/auth/login', { method: 'POST', body: { email: account + '@mediora.example', password: demoPassword } })).cookie;
}
function getDate(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qyzylorda' }).format(d);
}

test('PostgreSQL через API: роли, гостевая запись, пересечение, перенос и отмена', { skip: !base }, async () => {
  const admin = await staffLogin('admin');
  const doctor = await staffLogin('doctor');
  const patient = await staffLogin('patient');
  await request('/admin/stats', { status: 401 });
  await request('/admin/stats', { cookie: patient, status: 403 });
  await request('/doctor/patients', { cookie: admin, status: 403 });
  const admins = await request('/admin/doctors', { cookie: admin });
  assert.ok(admins.data.length >= 8);
  const worker = admins.data.find(entry => entry.email === 'doctor@mediora.example');
  const specialty = (await request('/specialties')).data;
  assert.ok(specialty.length >= 5);
  const service = (await request('/services?specialty=' + worker.specialty_id)).data.find(s => s.duration_minutes === 30);
  const schedules = (await request('/admin/doctors/' + worker.id + '/schedules', { cookie: admin })).data;
  await request('/admin/doctors/' + worker.id + '/schedules', { method: 'PUT', body: schedules, cookie: admin, status: 204 });
  await request('/doctor/appointments?date=' + getDate(0) + '&days=7', { cookie: doctor });
  assert.equal((await request('/doctor/schedule?date=' + getDate(0) + '&days=7', { cookie: doctor })).data.length, 7);
  assert.ok((await request('/admin/specialties', { cookie: admin })).data.length >= 5);
  assert.ok((await request('/admin/services', { cookie: admin })).data.length >= 10);
  const stats = (await request('/admin/stats', { cookie: admin })).data;
  assert.equal(stats.days.length, 14);
  assert.ok(stats.doctors.some(entry => entry.capacity_minutes > 0));

  const token = Date.now().toString(36);
  const guest = { email: 'test-' + token + '@example.net', password: demoPassword, full_name: 'Тестовая запись', phone: '+77000000000' };
  const slots = day => request('/doctors/' + worker.id + '/slots?date=' + day + '&service_id=' + service.id);
  assert.deepEqual((await slots(getDate(-1))).data, []);
  const dayOff = getDate(12);
  await request('/doctor/days-off', { method: 'POST', cookie: doctor, body: { date: dayOff }, status: 201 });
  assert.deepEqual((await slots(dayOff)).data, []);
  const daysOff = (await request('/doctor/days-off', { cookie: doctor })).data;
  await request('/doctor/days-off/' + daysOff.find(item => item.date === dayOff).id, { method: 'DELETE', cookie: doctor, status: 204 });

  let date, available;
  for (let offset = 2; offset <= 7; offset++) {
    date = getDate(offset);
    available = (await slots(date)).data;
    if (['09:00', '11:40'].every(time => available.some(item => item.time === time && item.available))) break;
  }
  const first = available.find(item => item.time === '09:00' && item.available);
  assert.ok(first);
  const payload = { doctor_id: worker.id, service_id: service.id, date, time: first.time };
  const race = await Promise.all([
    request('/appointments', { method: 'POST', body: { ...payload, guest }, status: [201, 409] }),
    request('/appointments', { method: 'POST', body: { ...payload, guest: { ...guest, email: 'other-' + guest.email } }, status: [201, 409] })
  ]);
  assert.deepEqual(race.map(result => result.status).sort(), [201, 409]);
  const booked = race.find(result => result.status === 201);
  assert.equal((await slots(date)).data.find(item => item.time === '09:20').available, false);
  await request('/appointments', { method: 'POST', cookie: patient, body: { ...payload, time: '09:20' }, status: 409 });
  await request('/appointments/' + booked.data.id + '/cancel', { method: 'PATCH', cookie: patient, status: 404 });
  assert.ok((await request('/appointments/my', { cookie: booked.cookie })).data.some(item => item.id === booked.data.id));
  await request('/reviews', { method: 'POST', cookie: booked.cookie, body: { appointment_id: booked.data.id, rating: 5 }, status: 409 });
  await request('/appointments/' + booked.data.id + '/reschedule', {
    method: 'PATCH', cookie: booked.cookie, body: { date, time: '11:40' }, status: 204
  });
  const afterMove = (await slots(date)).data;
  assert.equal(afterMove.find(item => item.time === '09:00').available, true);
  assert.equal(afterMove.find(item => item.time === '11:40').available, false);
  await request('/appointments/' + booked.data.id + '/cancel', { method: 'PATCH', cookie: booked.cookie, status: 204 });
  assert.equal((await slots(date)).data.find(item => item.time === '11:40').available, true);
  assert.ok((await request('/notifications', { cookie: booked.cookie })).data.length >= 3);
  await request('/appointments/' + booked.data.id + '/cancel', { method: 'PATCH', cookie: booked.cookie, status: 409 });
  await request('/auth/logout', { method: 'POST', cookie: booked.cookie, status: 204 });
  await request('/appointments/my', { cookie: booked.cookie, status: 401 });
});

