import {
  api, area, badge, button, clearEmpty, click, currency, empty, field, h, link, main, onSubmit, open, option,
  pageTitle, prettyDate, profileFields, selectField, slotButtons, specialtyOptions, state, statusNames,
  table, tabs, toast, today, url, values
} from './ui.js';
import { chrome } from './pages.js';

const assignedDate = a => h(prettyDate(a.appointment_date, { day: 'numeric', month: 'long', year: 'numeric' })) +
  '<br><strong>' + h(a.appointment_time) + '</strong>';
const attr = (name, value) => 'type="button" data-' + name + '="' + h(value) + '"';
const statusOptions = current => Object.entries(statusNames).map(([key, label]) => option(key, label, current)).join('');
const week = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

function dialog(title, body, connect) {
  const panel = document.createElement('dialog');
  panel.className = 'edit-dialog';
  panel.innerHTML = '<div class="dialog-header"><h2 id="dialog-title">' + h(title) +
    '</h2><button class="icon-button" type="button" aria-label="Закрыть">×</button></div>' + body;
  panel.setAttribute('aria-labelledby', 'dialog-title');
  document.body.append(panel);
  panel.querySelector('.icon-button').onclick = () => panel.close();
  panel.addEventListener('close', () => panel.remove(), { once: true });
  panel.showModal();
  connect(panel);
}
function formDialog(title, fields, action, submit, connect) {
  dialog(title, '<form class="stack">' + fields + '<p class="form-error" role="alert"></p><div class="form-actions">' +
    button(action, 'primary') + '</div></form>', panel => {
    const form = panel.querySelector('form');
    connect?.(form);
    onSubmit(form, async data => { await submit(data, form); panel.close(); });
  });
}
function ask(title, message, action, handler) {
  formDialog(title, '<p>' + h(message) + '</p>', action, handler);
}
const showSuccess = (message, refresh) => { toast(message); void refresh(); };

async function patientContent(tab, content, refresh) {
  if (tab === 'profile') {
    const user = state.user;
    content.innerHTML = '<form class="panel stack editor">' + profileFields(user) +
      field('Дата рождения', 'birth_date', user.birth_date, 'date', 'min="1900-01-01" max="' + today() + '"') +
      '<p class="form-error" role="alert"></p>' + button('Сохранить', 'primary') + '</form>';
    onSubmit(content.querySelector('form'), async form => {
      state.user = await api('/profile', 'PATCH', { ...form, birth_date: form.birth_date || null });
      showSuccess('Профиль обновлён.', refresh);
    });
    return;
  }
  if (tab === 'notifications') {
    const rows = await api('/notifications');
    content.innerHTML = rows.length ? '<div class="records">' + rows.map(row => '<article class="record">' +
      '<div><p>' + h(row.message) + '</p><small>' + h(prettyDate(row.created_at)) + '</small></div>' +
      (row.is_read ? '<span class="muted">Прочитано</span>' : button('Отметить прочитанным', 'outline compact', attr('read', row.id))) +
      '</article>').join('') + '</div>' : empty('Новых уведомлений нет.');
    click(content, '[data-read]', async el => {
      await api('/notifications/' + el.dataset.read + '/read', 'PATCH');
      await refresh();
    });
    return;
  }
  const rows = await api('/appointments/my');
  function cards(records) {
    return records.length ? '<div class="records">' + records.map(a => '<article class="record"><div><strong>' +
      h(a.service_name) + '</strong><p>' + h(a.doctor_name) + '</p><p>' + h(prettyDate(a.appointment_date)) + ', ' +
      h(a.appointment_time) + '</p>' +
      '</div><div class="record-actions">' + badge(a) +
      (open(a) && a.upcoming ? button('Перенести', 'outline compact', attr('move', a.id)) +
        button('Отменить', 'outline compact', attr('cancel', a.id)) : '') +
      (a.status === 'completed' && !a.review_id ? button('Оставить отзыв', 'outline compact', attr('review', a.id)) : '') +
      '</div></article>').join('') + '</div>' : empty('В этом разделе пока нет записей.');
  }
  const upcoming = a => a.upcoming && open(a);
  content.innerHTML = tab === 'history' ? '<h2>История визитов</h2>' + cards(rows.filter(a => !upcoming(a))) :
    '<div class="section-heading"><h2>Предстоящие</h2>' + link('Новая запись', url('booking'), 'primary compact', 'calendar') +
    '</div>' + cards(rows.filter(upcoming).reverse()) + '<h2 class="subheading">Прошедшие и отменённые</h2>' +
    cards(rows.filter(a => !upcoming(a)));
  click(content, '[data-cancel]', el => ask('Отменить приём?', 'Время освободится для других пациентов.', 'Отменить приём', async () => {
    await api('/appointments/' + el.dataset.cancel + '/cancel', 'PATCH');
    showSuccess('Приём отменён.', refresh);
  }));
  click(content, '[data-review]', el => formDialog('Отзыв о приёме',
    selectField('Оценка', 'rating', [5, 4, 3, 2, 1].map(v => option(v, v)).join('')) + area('Комментарий', 'comment'),
    'Опубликовать отзыв', async form => {
      await api('/reviews', 'POST', { ...form, appointment_id: el.dataset.review });
      showSuccess('Отзыв опубликован.', refresh);
    }));
  click(content, '[data-move]', el => {
    const row = rows.find(a => String(a.id) === el.dataset.move);
    let chosen = '';
    formDialog('Перенести приём', field('Новая дата', 'date', row.appointment_date, 'date', 'required min="' + today() + '"') +
      '<div class="move-slots" aria-live="polite"></div>', 'Подтвердить перенос', async form => {
      if (!chosen) throw new Error('Выберите свободное время.');
      await api('/appointments/' + row.id + '/reschedule', 'PATCH', { ...form, time: chosen });
      showSuccess('Приём перенесён.', refresh);
    }, form => {
      const dateInput = form.elements.date;
      const box = form.querySelector('.move-slots');
      let revision = 0;
      const update = async () => {
        const current = ++revision;
        chosen = '';
        box.innerHTML = empty('Проверяем расписание…');
        try {
          const query = new URLSearchParams({ date: dateInput.value, service_id: row.service_id, appointment_id: row.id });
          const times = await api('/doctors/' + row.doctor_id + '/slots?' + query);
          if (current !== revision || !box.isConnected) return;
          box.innerHTML = slotButtons(times.filter(t => dateInput.value !== row.appointment_date || t.time !== row.appointment_time));
          click(box, '[data-slot]', el => {
            chosen = el.dataset.slot;
            box.querySelectorAll('[data-slot]').forEach(item => item.setAttribute('aria-pressed', item === el));
          });
        } catch (error) {
          if (current === revision) box.innerHTML = empty(error.message);
        }
      };
      dateInput.onchange = update;
      void update();
    });
  });
}

async function doctorContent(tab, params, content, refresh) {
  if (tab === 'days-off') {
    const rows = await api('/doctor/days-off');
    content.innerHTML = '<div class="section-heading"><h2>Выходные дни</h2>' +
      button('Добавить выходной', 'primary compact', 'type="button" id="add-off"') + '</div>' +
      table(['Дата', 'Причина', ''], rows.map(v => [
        h(prettyDate(v.date, { day: 'numeric', month: 'long', year: 'numeric' })), h(v.reason),
        button('Удалить', 'outline compact', attr('remove-off', v.id))
      ]));
    click(content, '#add-off', () => formDialog('Добавить выходной',
      field('Дата', 'date', today(), 'date', 'required min="' + today() + '"') + area('Причина', 'reason', '', 300), 'Добавить',
      async form => { await api('/doctor/days-off', 'POST', form); showSuccess('Выходной добавлен.', refresh); }));
    click(content, '[data-remove-off]', el => ask('Удалить выходной?', 'В этот день снова откроется запись по расписанию.', 'Удалить',
      async () => { await api('/doctor/days-off/' + el.dataset.removeOff, 'DELETE'); showSuccess('Выходной удалён.', refresh); }));
    return;
  }
  if (tab === 'patients') {
    if (params.patient) {
      const { patient, visits } = await api('/doctor/patients/' + encodeURIComponent(params.patient));
      content.innerHTML = '<a class="text-link" href="#/cabinet?tab=patients">Все пациенты</a><h2>' + h(patient.full_name) +
        '</h2><p>' + h(patient.email) + ' · ' + h(patient.phone) + '</p><p>Дата рождения: ' +
        h(prettyDate(patient.birth_date, { day: 'numeric', month: 'long', year: 'numeric' }) || 'не указана') +
        '</p><h3>История визитов у вас</h3>' + table(['Время', 'Услуга', 'Статус', 'Заметки'], visits.map(a => [
          assignedDate(a), h(a.service_name), badge(a), h(a.doctor_notes)
        ]));
      return;
    }
    const patients = await api('/doctor/patients');
    content.innerHTML = '<h2>Мои пациенты</h2>' + table(['Пациент', 'Телефон', 'Последняя запись'], patients.map(p => [
      '<a href="' + h(url('cabinet', { tab, patient: p.id })) + '">' + h(p.full_name) + '</a>',
      h(p.phone), h(prettyDate(p.last_visit))
    ]));
    return;
  }
  const date = params.date || today(), days = params.days === '7' ? '7' : '1';
  const query = new URLSearchParams({ date, days });
  const [rows, shifts] = await Promise.all([api('/doctor/appointments?' + query), api('/doctor/schedule?' + query)]);
  const hours = '<div class="work-week">' + shifts.map(day => '<div><strong>' +
    h(prettyDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })) + '</strong><span>' +
    (day.day_off ? h(day.reason || 'Выходной') : day.intervals.length ?
      day.intervals.map(interval => h(interval.start) + '–' + h(interval.end)).join(', ') : 'Выходной') +
    '</span></div>').join('') + '</div>';
  content.innerHTML = '<form class="filter-bar">' + field('Дата', 'date', date, 'date', 'required') +
    selectField('Период', 'days', option(1, 'День', days) + option(7, 'Неделя', days)) + button('Показать', 'outline') + '</form>' +
    hours + table(['Время', 'Пациент', 'Услуга', 'Причина', 'Статус', ''], rows.map(a => [
      assignedDate(a), '<a href="' + h(url('cabinet', { tab: 'patients', patient: a.patient_id })) + '">' + h(a.patient_name) + '</a>',
      h(a.service_name), h(a.reason), badge(a), a.status === 'cancelled' ? '' : button('Открыть приём', 'outline compact', attr('visit', a.id))
    ]));
  onSubmit(content.querySelector('form'), form => { location.hash = url('cabinet', { tab, ...form }); });
  click(content, '[data-visit]', el => {
    const a = rows.find(row => String(row.id) === el.dataset.visit);
    formDialog('Приём: ' + a.patient_name, '<p>' + h(a.service_name) + '</p>' +
      (open(a) && !a.upcoming ? selectField('Результат', 'status', option('', 'Оставить текущий статус') +
        option('completed', 'Состоялся') + option('no_show', 'Не явился')) : '') +
      area('Заметки врача', 'doctor_notes', a.doctor_notes, 4000), 'Сохранить', async form => {
        await api('/doctor/appointments/' + a.id, 'PATCH', { ...form, status: form.status || undefined });
        showSuccess('Приём обновлён.', refresh);
      });
  });
}

const resources = {
  doctors: { title: 'Врачи', singular: 'врача', endpoint: '/admin/doctors' },
  specialties: { title: 'Специальности', singular: 'специальность', endpoint: '/admin/specialties' },
  services: { title: 'Услуги', singular: 'услугу', endpoint: '/admin/services' }
};
function resourceFields(tab, item = {}) {
  if (tab === 'specialties') return field('Название', 'name', item.name, 'text', 'required minlength="2" maxlength="120"') +
    area('Описание', 'description', item.description, 400) +
    selectField('Иконка', 'icon', [
      ['medical', 'Медицинская сумка'], ['stethoscope', 'Стетоскоп'], ['heart', 'Сердце'], ['child', 'Ребёнок'],
      ['brain', 'Головной мозг'], ['spark', 'Кожа']
    ].map(([key, name]) => option(key, name, item.icon)).join(''));
  const specialty = selectField('Специальность', 'specialty_id', specialtyOptions(item.specialty_id), 'required');
  if (tab === 'services') return field('Название', 'name', item.name, 'text', 'required minlength="2" maxlength="120"') +
    specialty + field('Цена', 'price', item.price, 'number', 'required min="0" max="99999999.99" step="0.01"') +
    field('Длительность (мин)', 'duration_minutes', item.duration_minutes ?? 20, 'number', 'required min="5" max="480"');
  return profileFields(item) + specialty + field('Стаж (лет)', 'experience_years', item.experience_years ?? 0, 'number', 'required min="0" max="80"') +
    field('Образование', 'education', item.education, 'text', 'maxlength="500"') + area('О враче', 'bio', item.bio, 1600) +
    field('Путь или HTTPS-ссылка на фото', 'photo_url', item.photo_url, 'text', 'maxlength="500"') +
    field(item.id ? 'Новый пароль (если нужно изменить)' : 'Пароль', 'password', '', 'password',
      'minlength="8" maxlength="72" autocomplete="new-password"' + (item.id ? '' : ' required')) +
    '<label class="check-field"><input name="is_active" type="checkbox"' + (item.is_active === false ? '' : ' checked') + '> Принимает записи</label>';
}
async function adminResource(tab, content, refresh) {
  const resource = resources[tab];
  const rows = await api(resource.endpoint);
  const actions = v => button('Изменить', 'outline compact', attr('edit', v.id)) + ' ' +
    button('Удалить', 'outline compact', attr('delete', v.id));
  const headers = tab === 'doctors' ? ['Имя', 'Специальность', 'Приём', ''] :
    ['Название', tab === 'services' ? 'Цена и длительность' : 'Описание', ''];
  content.innerHTML = '<div class="section-heading"><h2>' + resource.title + '</h2>' +
    button('Добавить', 'primary compact', 'type="button" id="add') + '</div>' + table(headers, rows.map(v => {
    if (tab === 'doctors') return [h(v.full_name), h(v.specialty), v.is_active ? 'Открыт' : 'Закрыт', actions(v)];
    return [h(v.name), tab === 'services' ? h(currency(v.price)) + ' / ' + h(v.duration_minutes) + ' мин' : h(v.description), actions(v)];
  }));
  const edit = (item = {}) => formDialog((item.id ? 'Изменить ' : 'Добавить ') + resource.singular,
    resourceFields(tab, item), 'Сохранить', async form => {
      if (tab === 'doctors') {
        form.is_active = form.is_active === 'on';
        if (!form.password) delete form.password;
      }
      await api('/admin/' + tab + (item.id ? '/' + item.id : ''), item.id ? 'PATCH' : 'POST', form);
      if (tab === 'specialties') state.specialties = await api('/specialties');
      showSuccess('Данные сохранены.', refresh);
    });
  click(content, '#add', () => edit());
  click(content, '[data-edit]', el => edit(rows.find(v => String(v.id) === el.dataset.edit)));
  click(content, '[data-delete]', el => ask('Удалить ' + resource.singular + '?',
    tab === 'doctors' ? 'При наличии истории приёмов профиль будет закрыт для новых записей.' :
      'Связанные записи могут помешать удалению.', 'Удалить', async () => {
      await api('/admin/' + tab + '/' + el.dataset.delete, 'DELETE');
      if (tab === 'specialties') state.specialties = await api('/specialties');
      showSuccess('Изменения сохранены.', refresh);
    }));
}
async function adminSchedules(params, content) {
  const doctors = await api('/admin/doctors');
  const doctorId = params.doctor || doctors[0]?.id;
  if (!doctorId) { content.innerHTML = empty('Добавьте врача, чтобы настроить расписание.'); return; }
  const endpoint = '/admin/doctors/' + encodeURIComponent(doctorId) + '/schedules';
  const current = await api(endpoint);
  content.innerHTML = '<form class="filter-bar" id="schedule-doctor">' +
    selectField('Врач', 'doctor', doctors.map(d => option(d.id, d.full_name, doctorId)).join('')) + button('Открыть расписание', 'outline') +
    '</form><form class="panel stack" id="schedule-form"><h2>Рабочие интервалы</h2><div class="shifts"></div>' +
    '<p class="form-error" role="alert"></p><div class="form-actions">' + button('Добавить интервал', 'outline', 'type="button" id="add-shift"') +
    button('Сохранить расписание', 'primary') + '</div></form>';
  const container = content.querySelector('.shifts');
  function addShift(row = {}) {
    const shift = document.createElement('div');
    shift.className = 'shift-row';
    shift.innerHTML = selectField('День', 'day_of_week', week.map((day, i) => option(i + 1, day, row.day_of_week)).join('')) +
      field('Начало', 'start_time', row.start_time || '09:00', 'time', 'required') +
      field('Окончание', 'end_time', row.end_time || '18:00', 'text', 'required inputmode="numeric" maxlength="5" placeholder="18:00"') +
      field('Шаг (мин)', 'slot_duration_minutes', row.slot_duration_minutes || 20, 'number', 'required min="5" max="480"') +
      button('Убрать', 'outline compact', 'type="button"');
    shift.querySelector('button').onclick = () => shift.remove();
    container.append(shift);
  }
  current.forEach(addShift);
  onSubmit(content.querySelector('#schedule-doctor'), form => { location.hash = url('cabinet', { tab: 'schedules', ...form }); });
  click(content, '#add-shift', () => addShift());
  onSubmit(content.querySelector('#schedule-form'), async () => {
    const shifts = [...container.children].map(row => Object.fromEntries(
      [...row.querySelectorAll('input, select')].map(input => [input.name, input.value])
    ));
    await api(endpoint, 'PUT', shifts);
    toast('Расписание сохранено.');
  });
}
async function adminRecords(params, content, refresh) {
  const query = clearEmpty({ doctor_id: params.doctor_id, status: params.status, date: params.date });
  const [rows, doctors, patients, services] = await Promise.all([
    api('/admin/appointments?' + new URLSearchParams(query)), api('/admin/doctors'), api('/admin/patients'), api('/services')
  ]);
  const doctorOptions = current => doctors.map(d => option(d.id, d.full_name + (d.is_active ? '' : ' (закрыт)'), current)).join('');
  content.innerHTML = '<div class="section-heading"><h2>Записи</h2>' +
    button('Создать запись', 'primary compact', 'type="button" id="add-appointment"') + '</div>' +
    '<form class="filter-bar">' + field('Дата', 'date', params.date, 'date') +
    selectField('Врач', 'doctor_id', option('', 'Все врачи', params.doctor_id) + doctorOptions(params.doctor_id)) +
    selectField('Статус', 'status', option('', 'Все статусы', params.status) + statusOptions(params.status)) +
    button('Показать', 'outline') + '</form>' +
    table(['Дата и время', 'Пациент', 'Врач', 'Услуга', 'Статус', ''], rows.map(a => [
      assignedDate(a), h(a.patient_name), h(a.doctor_name), h(a.service_name), badge(a),
      button('Изменить', 'outline compact', attr('edit-appointment', a.id)) + ' ' +
      (open(a) ? button('Отменить', 'outline compact', attr('cancel-appointment', a.id)) : '')
    ]));
  onSubmit(content.querySelector('form'), form => { location.hash = url('cabinet', { tab: 'appointments', ...clearEmpty(form) }); });
  function editor(a = {}) {
    formDialog(a.id ? 'Изменить запись' : 'Создать запись',
      (a.id ? '<p>Пациент: <strong>' + h(a.patient_name) + '</strong></p>' :
        selectField('Пациент', 'patient_id', option('', 'Выберите пациента') + patients.map(p => option(p.id, p.full_name)).join(''), 'required')) +
      selectField('Врач', 'doctor_id', option('', 'Выберите врача') + doctorOptions(a.doctor_id), 'required') +
      selectField('Услуга', 'service_id', '', 'required') +
      field('Дата', 'date', a.appointment_date || today(), 'date', 'required') +
      field('Время', 'time', a.appointment_time || '', 'time', 'required') +
      '<div class="admin-slots" aria-live="polite"></div>' +
      button('Показать слоты', 'outline compact', 'type="button" data-admin-slots') +
      selectField('Статус', 'status', a.id ? statusOptions(a.status) : option('pending', statusNames.pending) +
        option('confirmed', statusNames.confirmed)) + area('Причина', 'reason', a.reason), 'Сохранить', async form => {
        await api('/admin/appointments' + (a.id ? '/' + a.id : ''), a.id ? 'PATCH' : 'POST', form);
        showSuccess('Запись сохранена.', refresh);
      }, form => {
        const doctor = form.elements.doctor_id;
        const service = form.elements.service_id;
        const box = form.querySelector('.admin-slots');
        let revision = 0;
        const updateServices = current => {
          const chosen = doctors.find(d => String(d.id) === doctor.value);
          service.innerHTML = option('', 'Выберите услугу') + services.filter(s => s.specialty_id === chosen?.specialty_id)
            .map(s => option(s.id, s.name, current)).join('');
          if (a.id && current && !service.value) {
            service.insertAdjacentHTML('beforeend', option(current, a.service_name, current));
          }
        };
        updateServices(a.service_id);
        const resetSlots = () => { revision++; box.replaceChildren(); };
        doctor.onchange = () => { updateServices(); resetSlots(); };
        service.onchange = resetSlots;
        form.elements.date.onchange = resetSlots;
        click(form, '[data-admin-slots]', async () => {
          const v = values(form);
          if (!v.doctor_id || !v.service_id || !v.date) throw new Error('Выберите врача, услугу и дату.');
          const current = ++revision;
          const query = new URLSearchParams(clearEmpty({ date: v.date, service_id: v.service_id, appointment_id: a.id }));
          const slots = await api('/doctors/' + v.doctor_id + '/slots?' + query);
          if (revision !== current || !box.isConnected) return;
          box.innerHTML = slotButtons(slots, v.time);
          click(box, '[data-slot]', el => {
            form.elements.time.value = el.dataset.slot;
            box.querySelectorAll('[data-slot]').forEach(item => item.setAttribute('aria-pressed', item === el));
          });
        });
      });
  }
  click(content, '#add-appointment', () => editor());
  click(content, '[data-edit-appointment]', el => editor(rows.find(a => String(a.id) === el.dataset.editAppointment)));
  click(content, '[data-cancel-appointment]', el => ask('Отменить запись?', 'Пациент получит уведомление в кабинете.', 'Отменить',
    async () => { await api('/admin/appointments/' + el.dataset.cancelAppointment + '/cancel', 'PATCH'); showSuccess('Запись отменена.', refresh); }));
}
async function adminContent(tab, params, content, refresh) {
  if (resources[tab]) return adminResource(tab, content, refresh);
  if (tab === 'schedules') return adminSchedules(params, content);
  if (tab === 'appointments') return adminRecords(params, content, refresh);
  if (tab === 'patients') {
    const rows = await api('/admin/patients');
    content.innerHTML = '<h2>Пациенты</h2>' + table(['Пациент', 'Телефон', 'Email', 'Записи'], rows.map(row => [
      h(row.full_name), h(row.phone), h(row.email), h(row.visits)
    ]));
    return;
  }
  const stats = await api('/admin/stats');
  const percent = (num, denominator) => denominator ? Math.round(num / denominator * 100) : 0;
  const ratio = percent(stats.cancelled, stats.total);
  const maxTotal = Math.max(1, ...stats.days.map(day => day.total));
  const bookedMinutes = stats.doctors.reduce((sum, row) => sum + row.booked_minutes, 0);
  const capacityMinutes = stats.doctors.reduce((sum, row) => sum + row.capacity_minutes, 0);
  content.innerHTML = '<div class="stats-grid">' +
    [['Записей за всё время', stats.total], ['Доля отмен', ratio + '%'], ['Загрузка на 7 дней', percent(bookedMinutes, capacityMinutes) + '%']].map(([label, value]) =>
      '<div class="panel stat"><span>' + h(label) + '</span><strong>' + h(value) + '</strong></div>').join('') + '</div>' +
    '<section class="panel chart"><h2>Записи по дням</h2><div class="bar-chart">' +
    stats.days.map(row => '<div><strong>' + h(row.total) + '</strong><meter min="0" max="' + maxTotal + '" value="' + row.total +
      '" aria-label="' + h(prettyDate(row.date)) + '"></meter><span>' + h(prettyDate(row.date, { day: 'numeric', month: 'numeric' })) +
      '</span></div>').join('') + '</div></section><section class="panel"><h2>Загрузка врачей на 7 дней</h2>' +
    table(['Врач', 'Записей', 'Занятое время', 'Загрузка'], stats.doctors.map(d => [
      h(d.full_name), h(d.visits), h(d.booked_minutes) + ' из ' + h(d.capacity_minutes) + ' мин',
      h(percent(d.booked_minutes, d.capacity_minutes)) + '%'
    ])) + '</section>';
}
const navigation = {
  patient: [['Мои записи', 'visits'], ['История', 'history'], ['Профиль', 'profile'], ['Уведомления', 'notifications']],
  doctor: [['Расписание', 'schedule'], ['Пациенты', 'patients'], ['Выходные дни', 'days-off']],
  admin: [['Статистика', 'stats'], ['Все записи', 'appointments'], ['Врачи', 'doctors'], ['Специальности', 'specialties'],
    ['Услуги', 'services'], ['Расписание', 'schedules'], ['Пациенты', 'patients']]
};
export async function cabinet(params) {
  if (!state.user) { location.hash = url('login'); return; }
  const role = state.user.role;
  const items = navigation[role];
  const tab = items.some(([, key]) => params.tab === key) ? params.tab : items[0][1];
  const title = { patient: 'Личный кабинет', doctor: 'Кабинет врача', admin: 'Управление клиникой' }[role];
  main.innerHTML = '<div class="wrap interior"><div class="section-heading">' + pageTitle(title, state.user.full_name) +
    button('Выйти', 'outline compact', 'type="button" id="logout"') + '</div>' +
    tabs(items, tab) + '<div id="cabinet-content"></div></div>';
  click(main, '#logout', async () => {
    await api('/auth/logout', 'POST'); state.user = null; chrome(''); location.hash = url('');
  });
  const content = main.querySelector('#cabinet-content');
  const refresh = () => cabinet(params).catch(error => toast(error.message, true));
  if (role === 'patient') return patientContent(tab, content, refresh);
  if (role === 'doctor') return doctorContent(tab, params, content, refresh);
  return adminContent(tab, params, content, refresh);
}

