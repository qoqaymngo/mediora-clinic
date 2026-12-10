import {
  api, area, button, clearEmpty, click, currency, datePlus, empty, field, h, icon, link, main, onSubmit,
  option, pageTitle, portrait, prettyDate, profileFields, selectField, slotButtons, specialtyOptions,
  state, table, toast, today, url
} from './ui.js';

const number = value => String(value).replace(/[^+0-9]/g, '');
export function chrome(page) {
  const c = state.content.clinic;
  const isStaff = state.user && state.user.role !== 'patient';
  const nav = [['Врачи', 'doctors'], ['Услуги и цены', 'services'], ['О клинике', 'about'], ['Контакты', 'contacts']];
  const navigation = nav.map(([label, key]) => '<a href="' + url(key) + '"' +
    (page === key || page.startsWith(key + '/') ? ' aria-current="page"' : '') + '>' + label + '</a>').join('');
  const brand = '<a class="brand" href="#/"><img src="/assets/mark.svg" width="40" height="40" alt=""><span><strong>' +
    h(c.name) + '</strong><small>' + h(c.descriptor) + '</small></span></a>';
  document.querySelector('#header').innerHTML = '<div class="wrap top-inner">' + brand +
    '<nav class="top-nav" id="site-nav" aria-label="Основное меню">' + navigation + '</nav><div class="top-actions">' +
    '<a class="top-phone" href="tel:' + h(number(c.phone)) + '">' + icon('phone', 16) + h(c.phone) + '</a>' +
    '<a class="account" href="' + url(state.user ? 'cabinet' : 'login') + '">' + icon('person', 19) +
    '<span>' + (state.user ? 'Кабинет' : 'Войти') + '</span></a>' +
    (isStaff ? '' : link('Записаться', url('booking'), 'primary top-book')) +
    '<button class="nav-toggle" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Меню">' +
    icon('menu') + '</button></div></div>';
  document.querySelector('.nav-toggle').onclick = event => {
    const nav = document.querySelector('#site-nav');
    const visible = nav.classList.toggle('shown');
    event.currentTarget.setAttribute('aria-expanded', visible);
  };
  document.querySelector('#footer').innerHTML = '<div class="wrap footer-grid"><div>' + brand + '<p>' +
    h(c.address) + '</p></div><nav aria-label="Меню подвала">' + navigation + '<a href="#/faq">Частые вопросы</a></nav>' +
    '<div><a href="tel:' + h(number(c.phone)) + '">' + h(c.phone) + '</a><p>' + h(c.hours) +
    '</p><a href="mailto:' + h(c.email) + '">' + h(c.email) + '</a></div></div>';
  document.querySelector('#mobile-book').innerHTML = isStaff || ['booking', 'login', 'register', 'cabinet'].includes(page) ? '' :
    '<div class="mobile-book">' + link('Записаться на приём', url('booking'), 'primary', 'calendar') + '</div>';
}

function heading(title, intro, action = '') {
  return '<div class="section-heading"><div><h2>' + title + '</h2>' + (intro ? '<p>' + intro + '</p>' : '') + '</div>' + action + '</div>';
}
function doctorCards(doctors, date = '') {
  return doctors.length ? '<div class="doctor-grid">' + doctors.map(d => '<article class="doctor-card">' +
    '<a href="' + h(url('doctors/' + d.id, { date })) + '" class="doctor-media" aria-label="' + h('Профиль: ' + d.full_name) + '">' + portrait(d) + '</a>' +
    '<div class="doctor-copy"><p class="specialty-label">' + h(d.specialty) + '</p><h3><a href="' + h(url('doctors/' + d.id, { date })) + '">' +
    h(d.full_name) + '</a></h3><div class="doctor-meta"><span>Стаж ' + h(d.experience_years) + ' лет</span>' +
    (d.review_count ? '<span class="rating">' + icon('star', 15) + h(d.rating.toFixed(1).replace('.', ',')) + '</span>' : '') +
    '</div>' + link('Выбрать время', url('booking', { doctor: d.id, specialty: d.specialty_id, date }), 'outline compact', 'calendar') +
    '</div></article>').join('') + '</div>' : empty('Врачи по этим условиям не найдены. Измените фильтры или выберите другой день.');
}
function reviewCards(reviews) {
  return reviews.length ? '<div class="reviews-grid">' + reviews.map(r => '<figure class="review"><div class="review-stars" aria-label="Оценка ' +
    h(r.rating) + ' из 5">' + '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) + '</div><blockquote>' +
    h(r.comment || 'Оценка приёма') + '</blockquote><figcaption><strong>' + h(r.patient_name.split(' ')[0]) + '</strong><span>' +
    h(r.doctor_name) + '</span></figcaption></figure>').join('') + '</div>' : empty('Отзывов пока нет.');
}
function contactsBlock(includeHeading = false) {
  const c = state.content.clinic;
  const lat = Number(c.latitude), lon = Number(c.longitude);
  const mapQuery = new URLSearchParams({ bbox: [lon - .006, lat - .004, lon + .006, lat + .004].join(','),
    layer: 'mapnik', marker: [lat, lon].join(',') });
  return '<section class="contact-grid"><div class="contact-copy">' +
    (includeHeading ? '<h2>Как нас найти</h2>' : '') + '<dl><div>' + icon('pin') + '<dt>Адрес</dt><dd>' + h(c.address) +
    '</dd></div><div>' + icon('phone') + '<dt>Регистратура</dt><dd><a href="tel:' + h(number(c.phone)) + '">' + h(c.phone) +
    '</a></dd></div><div>' + icon('clock') + '<dt>Часы работы</dt><dd>' + h(c.hours) + '</dd></div></dl>' +
    '<a class="text-link" href="https://www.openstreetmap.org/?mlat=' + lat + '&amp;mlon=' + lon + '#map=16/' + lat + '/' + lon +
    '" target="_blank" rel="noopener noreferrer">Открыть карту ' + icon('arrow', 16) + '</a></div>' +
    '<iframe loading="lazy" title="Расположение клиники на карте" src="https://www.openstreetmap.org/export/embed.html?' +
    h(mapQuery) + '"></iframe></section>';
}

export async function home() {
  const [doctors, reviews] = await Promise.all([api('/doctors'), api('/reviews')]);
  const c = state.content.clinic;
  main.innerHTML = '<section class="hero"><div class="wrap hero-layout"><div class="hero-copy">' +
    '<div class="hero-location">' + icon('pin', 16) + h(c.address.split(',')[0]) + ' <span></span> ' + h(c.descriptor) + '</div>' +
    '<h1>' + h(c.headline) + '</h1><p class="hero-intro">' + h(c.intro) + '</p>' +
    '<form class="quick-search" id="quick-search">' +
    selectField('Специальность', 'specialty', option('', 'Все специальности') + specialtyOptions()) +
    field('Дата приёма', 'date', '', 'date', 'min="' + today() + '"') +
    '<button class="btn primary" type="submit">' + icon('search', 20) + 'Найти врача</button></form></div>' +
    '<div class="hero-visual"><img src="/assets/clinic-hero.webp" width="1350" height="900" alt="Врач в светлом кабинете клиники" fetchpriority="high">' +
    '<div class="hours-card"><span class="offering-icon">' + icon('clock', 22) + '</span><div><strong>Часы приёма</strong><small>' + h(c.hours) +
    '</small></div></div></div></div></section>' +
    '<section class="wrap section">' + heading('Специальности', 'Выберите направление, чтобы найти своего врача.',
      link('Все врачи', url('doctors'), 'text-link', 'arrow')) +
    '<div class="specialty-grid">' + state.specialties.map(s => '<a class="specialty-card" href="' +
      h(url('doctors', { specialty: s.id })) + '"><span class="offering-icon">' + icon(s.icon, 25) +
      '</span><h3>' + h(s.name) + '</h3><p>' + h(s.description) + '</p><span class="specialty-arrow">' +
      icon('chevron', 16) + '</span></a>').join('') + '</div></section>' +
    '<section class="section staff-section"><div class="wrap">' +
    heading('Наши врачи', '', link('Смотреть всех врачей', url('doctors'), 'text-link', 'arrow')) +
    doctorCards(doctors.slice(0, 4)) + '</div></section>' +
    '<section class="wrap section">' + heading('Почему «' + h(c.name) + '»', '') +
    '<div class="feature-grid">' + (state.content.advantages || []).map(v => '<article><span class="offering-icon">' +
      icon(v.icon) + '</span><h3>' + h(v.title) + '</h3><p>' + h(v.text) + '</p></article>').join('') + '</div></section>' +
    '<section class="steps-section"><div class="wrap section">' + heading('Как записаться', '',
      link('Записаться', url('booking'), 'primary', 'calendar')) +
    '<ol class="steps-list">' + (state.content.steps || []).map((v, i) => '<li><span>' + (i + 1) + '</span><h3>' +
      h(v.title) + '</h3><p>' + h(v.text) + '</p></li>').join('') + '</ol></div></section>' +
    '<section class="wrap section">' + heading('Отзывы пациентов', '') + reviewCards(reviews.slice(0, 3)) + '</section>' +
    '<div class="wrap section contact-section">' + contactsBlock(true) + '</div>';
  onSubmit(main.querySelector('#quick-search'), form => { location.hash = url('doctors', clearEmpty(form)); });
}

export async function catalog(params) {
  const filters = clearEmpty({ specialty: params.specialty, search: params.search, rating: params.rating, date: params.date });
  const doctors = await api('/doctors?' + new URLSearchParams(filters));
  main.innerHTML = '<div class="wrap interior">' + pageTitle('Врачи клиники', 'Найдите специалиста и выберите время приёма.') +
    '<form id="filters" class="filter-bar">' +
    field('Имя врача', 'search', params.search, 'search', 'maxlength="120" placeholder="Введите имя или фамилию"') +
    selectField('Специальность', 'specialty', option('', 'Все специальности', params.specialty) + specialtyOptions(params.specialty)) +
    selectField('Рейтинг', 'rating', option('', 'Любой', params.rating) + option('4', 'От 4', params.rating) +
      option('4.5', 'От 4,5', params.rating) + option('5', '5', params.rating)) +
    field('Дата приёма', 'date', params.date, 'date', 'min="' + today() + '"') +
    button('Найти', 'primary') + '</form>' + doctorCards(doctors, params.date) + '</div>';
  onSubmit(main.querySelector('#filters'), form => { location.hash = url('doctors', clearEmpty(form)); });
}

export async function doctorProfile(id, params) {
  const doctor = await api('/doctors/' + encodeURIComponent(id));
  const date = params.date || today();
  main.innerHTML = '<div class="wrap interior"><a class="text-link" href="#/doctors">Все врачи</a><section class="doctor-profile">' +
    portrait(doctor) + '<div><p class="specialty-label">' + h(doctor.specialty) + '</p><h1>' + h(doctor.full_name) +
    '</h1><p class="meta">Стаж ' + h(doctor.experience_years) + ' лет' + (doctor.review_count ? ' · Рейтинг ' +
      h(doctor.rating.toFixed(1).replace('.', ',')) : '') + '</p><p>' + h(doctor.bio) + '</p><h2>Образование</h2><p>' +
    h(doctor.education) + '</p>' + link('Записаться', url('booking', { doctor: id, specialty: doctor.specialty_id, date }), 'primary', 'calendar') +
    '</div></section><section class="panel"><h2>Свободное время</h2><form id="profile-slots" class="filter-bar">' +
    field('Дата', 'date', date, 'date', 'required min="' + today() + '"') +
    selectField('Услуга', 'service', doctor.services.map(s => option(s.id, s.name, params.service)).join(''), 'required') +
    button('Показать время', 'outline') + '</form><div id="profile-times" aria-live="polite"></div></section>' +
    '<section class="section"><h2>Отзывы</h2>' + reviewCards(doctor.reviews) + '</section></div>';
  const form = main.querySelector('#profile-slots');
  const load = async () => {
    if (!form.reportValidity() || !doctor.services.length) return;
    const selection = Object.fromEntries(new FormData(form));
    const slots = await api('/doctors/' + doctor.id + '/slots?' + new URLSearchParams({ date: selection.date, service_id: selection.service }));
    const target = document.querySelector('#profile-times');
    if (!target || !form.isConnected) return;
    target.innerHTML = slotButtons(slots);
    click(target, '[data-slot]', el => {
      location.hash = url('booking', { doctor: id, specialty: doctor.specialty_id,
        service: selection.service, date: selection.date, time: el.dataset.slot });
    });
  };
  onSubmit(form, load);
  if (doctor.services.length) await load();
  else main.querySelector('#profile-times').innerHTML = empty('Нет доступных услуг.');
}

export async function services(params) {
  const rows = await api('/services?' + new URLSearchParams(clearEmpty({ specialty: params.specialty })));
  main.innerHTML = '<div class="wrap interior">' + pageTitle('Услуги и цены', 'Стоимость и продолжительность приёма.') +
    '<form class="filter-bar" id="service-filter">' +
    selectField('Специальность', 'specialty', option('', 'Все услуги', params.specialty) + specialtyOptions(params.specialty)) +
    button('Показать', 'outline') + '</form>' + table(['Услуга', 'Специальность', 'Длительность', 'Стоимость', ''], rows.map(row => [
      '<strong>' + h(row.name) + '</strong>', h(row.specialty), h(row.duration_minutes) + ' мин',
      h(currency(row.price)), link('Записаться', url('booking', { specialty: row.specialty_id, service: row.id }), 'outline compact')
    ])) + '</div>';
  onSubmit(main.querySelector('#service-filter'), form => { location.hash = url('services', clearEmpty(form)); });
}

export function information(page) {
  const c = state.content.clinic;
  if (page === 'contacts') main.innerHTML = '<div class="wrap interior">' + pageTitle('Контакты') + contactsBlock() + '</div>';
  if (page === 'about') main.innerHTML = '<div class="wrap interior">' + pageTitle('О клинике') +
    '<section class="about panel"><img src="/assets/clinic-hero.webp" alt="Кабинет врача"><div><h2>' + h(c.name) +
    '</h2><p>' + h(c.about) + '</p>' + link('Врачи клиники', url('doctors'), 'outline', 'arrow') + '</div></section></div>';
  if (page === 'faq') main.innerHTML = '<div class="wrap interior narrow">' + pageTitle('Частые вопросы') +
    (state.content.faq || []).map(row => '<details><summary>' + h(row.question) + '</summary><p>' + h(row.answer) +
    '</p></details>').join('') + '</div>';
}
export function auth(page) {
  const register = page === 'register';
  main.innerHTML = '<div class="wrap interior narrow">' + pageTitle(register ? 'Регистрация' : 'Вход в личный кабинет') +
    '<form class="panel stack" id="auth-form">' +
    (register ? profileFields() + field('Дата рождения', 'birth_date', '', 'date', 'min="1900-01-01" max="' + today() + '"') :
      field('Email', 'email', '', 'email', 'required autocomplete="username"')) +
    field('Пароль', 'password', '', 'password', 'required maxlength="72" ' + (register ?
      'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"')) +
    '<p class="form-error" role="alert"></p>' + button(register ? 'Создать аккаунт' : 'Войти', 'primary') +
    '<p class="text-center">' + (register ? 'Уже есть аккаунт? <a href="#/login">Войдите</a>' :
      'Первый визит? <a href="#/register">Зарегистрируйтесь</a>') + '</p></form></div>';
  onSubmit(main.querySelector('#auth-form'), async form => {
    state.user = await api('/auth/' + page, 'POST', clearEmpty(form));
    toast(register ? 'Аккаунт создан.' : 'Вы вошли в аккаунт.');
    location.hash = url('cabinet');
  });
}

export async function booking(params) {
  if (state.user && state.user.role !== 'patient') {
    main.innerHTML = '<div class="wrap interior narrow">' + pageTitle('Запись на приём') +
      empty('Для самостоятельной записи войдите как пациент.') + link('В кабинет', url('cabinet'), 'outline') + '</div>';
    return;
  }
  const data = {
    specialty: params.specialty || '', doctor_id: params.doctor || '', service_id: params.service || '',
    date: params.date && params.date >= today() ? params.date : today(), time: params.time || '', reason: '', guest: {}
  };
  const allDoctors = await api('/doctors');
  const allServices = await api('/services');
  if (!data.specialty && data.doctor_id) data.specialty = allDoctors.find(d => String(d.id) === data.doctor_id)?.specialty_id || '';
  let current = 1;
  const labels = ['Врач и услуга', 'Дата и время', 'Ваши данные', 'Подтверждение'];
  const getDoctor = () => allDoctors.find(d => String(d.id) === String(data.doctor_id));
  const getService = () => allServices.find(s => String(s.id) === String(data.service_id));
  const summary = () => '<dl class="summary"><div><dt>Врач</dt><dd>' + h(getDoctor()?.full_name) +
    '</dd></div><div><dt>Услуга</dt><dd>' + h(getService()?.name) + '</dd></div><div><dt>Дата и время</dt><dd>' +
    h(prettyDate(data.date)) + ', ' + h(data.time) + '</dd></div><div><dt>Стоимость</dt><dd>' +
    (getService() ? h(currency(getService().price)) : '') + '</dd></div></dl>';

  main.innerHTML = '<div class="wrap interior booking">' + pageTitle('Запись на приём') +
    '<ol class="progress" aria-label="Шаги записи"></ol><div class="panel" id="booking-step"></div></div>';
  const step = main.querySelector('#booking-step');
  const progress = main.querySelector('.progress');
  let success;
  let slotVersion = 0;
  const stepButtons = label => '<p class="form-error" role="alert"></p><div class="form-actions">' +
    (current > 1 ? button('Назад', 'outline', 'type="button" data-back') : '') + button(label, 'primary') + '</div>';

  const draw = () => {
    progress.innerHTML = labels.map((label, i) => '<li ' + (current === i + 1 ? 'aria-current="step"' : '') +
      ' class="' + (current > i + 1 ? 'done' : '') + '"><span>' + (current > i + 1 ? icon('check', 14) : i + 1) +
      '</span><strong>' + label + '</strong></li>').join('');
    if (success) {
      step.innerHTML = '<div class="success"><span class="offering-icon">' + icon('check', 28) +
        '</span><h2>Вы записаны</h2><p>Номер записи: ' + h(success.id) + '. Статус и детали визита доступны в кабинете.</p>' +
        summary() + link('Мои записи', url('cabinet'), 'primary', 'arrow') + '</div>';
      step.querySelector('h2').setAttribute('tabindex', '-1');
      step.querySelector('h2').focus();
      return;
    }
    if (current === 1) {
      const available = allDoctors.filter(d => !data.specialty || String(d.specialty_id) === String(data.specialty));
      const services = allServices.filter(s => String(s.specialty_id) === String(getDoctor()?.specialty_id));
      step.innerHTML = '<form class="stack"><h2>Выберите врача и услугу</h2>' +
        selectField('Специальность', 'specialty', option('', 'Все специальности') + specialtyOptions(data.specialty)) +
        selectField('Врач', 'doctor_id', option('', 'Выберите врача') + available.map(d => option(d.id, d.full_name, data.doctor_id)).join(''), 'required') +
        selectField('Услуга', 'service_id', option('', 'Выберите услугу') +
          services.map(s => option(s.id, s.name + ' · ' + currency(s.price), data.service_id)).join(''), 'required' + (services.length ? '' : ' disabled')) +
        stepButtons('Выбрать дату и время') + '</form>';
      step.querySelector('[name=specialty]').onchange = event => {
        data.specialty = event.target.value; data.doctor_id = ''; data.service_id = ''; data.time = '';
        draw(); step.querySelector('[name=specialty]').focus();
      };
      step.querySelector('[name=doctor_id]').onchange = event => {
        data.doctor_id = event.target.value;
        if (getDoctor()?.specialty_id !== getService()?.specialty_id) data.service_id = '';
        data.time = ''; draw(); step.querySelector('[name=doctor_id]').focus();
      };
      onSubmit(step.querySelector('form'), form => {
        if (!form.service_id) throw new Error('Выберите врача и услугу.');
        if (data.service_id && String(data.service_id) !== String(form.service_id)) data.time = '';
        Object.assign(data, form); next();
      });
    }
    if (current === 2) {
      const base = data.date > datePlus(today(), 6) ? data.date : today();
      step.innerHTML = '<form class="stack"><h2>Выберите дату и время</h2>' +
        field('Дата приёма', 'date', data.date, 'date', 'required min="' + today() + '"') +
        '<div class="days" aria-label="Ближайшие дни">' + Array.from({ length: 7 }, (_, i) => datePlus(base, i)).map(day =>
          '<button type="button" data-day="' + day + '" aria-pressed="' + (day === data.date) + '"><span>' +
          h(prettyDate(day, { weekday: 'short' })) + '</span><strong>' + h(prettyDate(day, { day: 'numeric' })) + '</strong></button>'
        ).join('') + '</div><div id="slot-list" aria-live="polite">' + empty('Проверяем расписание…') + '</div>' +
        stepButtons('Продолжить') + '</form>';
      const load = async () => {
        const version = ++slotVersion;
        const target = step.querySelector('#slot-list');
        try {
          const slots = await api('/doctors/' + data.doctor_id + '/slots?' + new URLSearchParams({ date: data.date, service_id: data.service_id }));
          if (version !== slotVersion || !target.isConnected) return;
          if (!slots.some(s => s.time === data.time && s.available)) data.time = '';
          const showSlots = () => {
            target.innerHTML = slotButtons(slots, data.time);
            click(target, '[data-slot]', el => {
              data.time = el.dataset.slot;
              target.querySelectorAll('[data-slot]').forEach(item => item.setAttribute('aria-pressed', item.dataset.slot === data.time));
            });
          };
          showSlots();
        } catch (error) {
          if (target.isConnected) target.innerHTML = empty(error.message);
        }
      };
      const changeDate = value => {
        if (!value || value < today() || value === data.date) return;
        data.date = value; data.time = ''; draw(); step.querySelector('[name=date]').focus();
      };
      step.querySelector('[name=date]').onchange = event => changeDate(event.target.value);
      click(step, '[data-day]', el => changeDate(el.dataset.day));
      onSubmit(step.querySelector('form'), () => {
        if (!data.time) throw new Error('Выберите свободное время.');
        next();
      });
      void load();
    }
    if (current === 3) {
      step.innerHTML = '<form class="stack"><h2>Укажите данные пациента</h2>' + (state.user ?
        '<p class="patient-line"><strong>' + h(state.user.full_name) + '</strong><span>' + h(state.user.email) + '</span></p>' :
        '<p>Уже есть аккаунт? <button type="button" class="link-button" data-signin>Войдите</button></p>' +
        profileFields(data.guest) + field('Пароль для личного кабинета', 'password', '', 'password',
          'required minlength="8" maxlength="72" autocomplete="new-password"')) +
        area('Причина обращения', 'reason', data.reason) + stepButtons('Проверить запись') + '</form>';
      click(step, '[data-signin]', () => {
        data.reason = step.querySelector('[name=reason]').value;
        step.innerHTML = '<form class="stack"><h2>Вход в личный кабинет</h2>' +
          field('Email', 'email', '', 'email', 'required autocomplete="username"') +
          field('Пароль', 'password', '', 'password', 'required maxlength="72" autocomplete="current-password"') +
          '<p class="form-error" role="alert"></p><div class="form-actions">' +
          button('Назад', 'outline', 'type="button" data-return') + button('Войти', 'primary') + '</div></form>';
        click(step, '[data-return]', draw);
        onSubmit(step.querySelector('form'), async form => {
          state.user = await api('/auth/login', 'POST', form);
          if (state.user.role !== 'patient') {
            location.hash = url('cabinet');
            return;
          }
          chrome('booking');
          draw();
        });
      });
      onSubmit(step.querySelector('form'), form => {
        data.reason = form.reason;
        if (!state.user) {
          const { full_name, phone, email, password } = form;
          data.guest = { full_name, phone, email, password };
        }
        next();
      });
    }
    if (current === 4) {
      step.innerHTML = '<form class="stack"><h2>Проверьте детали приёма</h2>' + summary() +
        '<p>' + h(state.user?.full_name || data.guest.full_name) + '</p>' + stepButtons('Подтвердить запись') + '</form>';
      onSubmit(step.querySelector('form'), async () => {
        const payload = { doctor_id: data.doctor_id, service_id: data.service_id, date: data.date, time: data.time, reason: data.reason };
        if (!state.user) payload.guest = data.guest;
        try {
          success = await api('/appointments', 'POST', payload);
        } catch (error) {
          if (error.status === 409 && error.message.includes('время')) {
            data.time = ''; current = 2; draw();
          }
          throw error;
        }
        delete data.guest.password;
        if (!state.user) {
          try { state.user = await api('/auth/me'); } catch { /* The booking already succeeded. */ }
        }
        current = 5; chrome('booking'); draw(); toast('Запись создана.');
      });
    }
    click(step, '[data-back]', () => { current--; draw(); });
  };
  const next = () => {
    current++; draw();
    const heading = step.querySelector('h2');
    heading.setAttribute('tabindex', '-1'); heading.focus();
  };
  draw();
}

