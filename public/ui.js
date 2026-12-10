export const main = document.querySelector('#main');
export const state = { content: {}, user: null, specialties: [], currency: 'KZT', timezone: 'Asia/Qyzylorda' };
export const h = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const paths = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2"/>',
  phone: '<path d="m8 3 2 5-2.5 2.5a14 14 0 0 0 6 6L16 14l5 2v3a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.7" cy="10.7" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  medical: '<rect x="3" y="6" width="18" height="15" rx="3"/><path d="M8 6V3h8v3m-4 4v7m-3.5-3.5h7"/>',
  stethoscope: '<path d="M4 3v5a5 5 0 0 0 10 0V3m-11 0h3m6 0h3m-6 10v2a5 5 0 0 0 10 0v-2"/><circle cx="19" cy="10.5" r="2.5"/>',
  heart: '<path d="M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7z"/><path d="M6 12h3l1.5-2 2 4 1.5-2h4"/>',
  child: '<circle cx="12" cy="12" r="8"/><path d="M12 4c3 1 1.5 4-.5 3.5M9 12h.01m6 0h.01M9 15c1.6 2 4.4 2 6 0M4 10a2 2 0 0 0 0 4m16-4a2 2 0 0 1 0 4"/>',
  brain: '<path d="M12 5a3 3 0 0 0-5-2 4 4 0 0 0-4 5 4 4 0 0 0 1 7 4 4 0 0 0 4 5 3 3 0 0 0 4-2m0-13a3 3 0 0 1 5-2 4 4 0 0 1 4 5 4 4 0 0 1-1 7 4 4 0 0 1-4 5 3 3 0 0 1-4-2m0-13v13M7 8a3 3 0 0 1 3 3m7-3a3 3 0 0 0-3 3M7 16a3 3 0 0 1 2-2m8 2a3 3 0 0 0-2-2"/>',
  spark: '<path d="M11 2c.6 5.4 3.6 8.4 9 9-5.4.6-8.4 3.6-9 9-.6-5.4-3.6-8.4-9-9 5.4-.6 8.4-3.6 9-9zm8 12v6m-3-3h6M19 3v4m-2-2h4"/>',
  list: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  star: '<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>'
};
export function icon(name, size = 22) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.medical) + '</svg>';
}

export function url(page, values = {}) {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value != null));
  return '#/' + page + (params.size ? '?' + params : '');
}
export function route() {
  const [page = '', search = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return [page, Object.fromEntries(new URLSearchParams(search))];
}
export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: state.timezone }).format(new Date());
}
export function datePlus(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function prettyDate(date, options = { day: 'numeric', month: 'long' }) {
  if (!date) return '';
  return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' }).format(new Date(date.slice(0, 10) + 'T12:00:00Z'));
}
export const currency = value => new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: state.currency, maximumFractionDigits: 2, minimumFractionDigits: 0
}).format(value);
export const values = form => Object.fromEntries(new FormData(form));
export const selected = (one, two) => String(one ?? '') === String(two ?? '') ? ' selected' : '';
export const option = (value, label, current) => '<option value="' + h(value) + '"' + selected(value, current) + '>' + h(label) + '</option>';
export const specialtyOptions = current => state.specialties.map(s => option(s.id, s.name, current)).join('');
export const clearEmpty = data => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== '' && value != null));
export const empty = message => '<p class="empty">' + h(message) + '</p>';
export const statusNames = { pending: 'Ожидает', confirmed: 'Подтверждён', completed: 'Состоялся', cancelled: 'Отменён', no_show: 'Не явился' };
export const open = item => ['pending', 'confirmed'].includes(item.status);
export const badge = item => '<span class="status status-' + h(item.status) + '">' + h(statusNames[item.status]) + '</span>';
export const pageTitle = (title, intro = '') => '<header class="page-title"><h1>' + h(title) + '</h1>' + (intro ? '<p>' + h(intro) + '</p>' : '') + '</header>';
export const field = (label, name, value = '', type = 'text', attrs = '') =>
  '<label class="field"><span>' + h(label) + '</span><input type="' + h(type) + '" name="' + h(name) + '" value="' + h(value) + '" ' + attrs + '></label>';
export const selectField = (label, name, options, attrs = '') =>
  '<label class="field"><span>' + h(label) + '</span><select name="' + h(name) + '" ' + attrs + '>' + options + '</select></label>';
export const area = (label, name, value = '', max = 1000) =>
  '<label class="field"><span>' + h(label) + '</span><textarea name="' + h(name) + '" rows="3" maxlength="' + max + '">' + h(value) + '</textarea></label>';
export const profileFields = (user = {}, prefix = '') =>
  field('Имя и фамилия', prefix + 'full_name', user.full_name, 'text', 'required minlength="2" maxlength="120" autocomplete="name"') +
  field('Телефон', prefix + 'phone', user.phone, 'tel', 'required maxlength="32" autocomplete="tel" pattern="[+0-9\\s\\(\\)\\-]{7,32}"') +
  field('Email', prefix + 'email', user.email, 'email', 'required maxlength="254" autocomplete="email"');
export const button = (label, variant = '', attrs = '') => '<button class="btn ' + variant + '" ' + attrs + '>' + h(label) + '</button>';
export const link = (label, href, variant = '', glyph = '') =>
  '<a class="btn ' + variant + '" href="' + h(href) + '">' + h(label) + (glyph ? icon(glyph, 18) : '') + '</a>';

export async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch('/api' + path, {
      method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error('Нет соединения с сервером. Проверьте подключение и повторите попытку.');
  }
  if (response.status === 204) return;
  const content = response.headers.get('Content-Type');
  const data = content?.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(data?.error || 'Сервер не смог обработать запрос.');
    error.status = response.status;
    throw error;
  }
  return data;
}

let toastTimer;
export function toast(message, error = false) {
  const element = document.querySelector('#toasts');
  element.textContent = message;
  element.className = 'toasts visible' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.className = 'toasts'; }, 5400);
}

export function onSubmit(form, handler) {
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const submitter = event.submitter;
    if (submitter) submitter.disabled = true;
    const errorBox = form.querySelector('.form-error');
    if (errorBox) errorBox.textContent = '';
    try {
      await handler(values(form), event);
    } catch (error) {
      if (errorBox) errorBox.textContent = error.message;
      toast(error.message, true);
    } finally {
      if (submitter) submitter.disabled = false;
    }
  });
}
export function click(root, selector, handler) {
  root.querySelectorAll(selector).forEach(element => element.addEventListener('click', async event => {
    try { await handler(element, event); } catch (error) { toast(error.message, true); }
  }));
}
export function portrait(person, extra = '') {
  const initials = person.full_name?.split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  const image = /^(?:https:\/\/|\/(?!\/))/.test(person.photo_url || '') ? person.photo_url : '';
  return '<div class="portrait portrait-' + (Number(person.id) % 4) + ' ' + extra + '">' +
    (image ? '<img src="' + h(image) + '" alt="' + h(person.full_name) + '" loading="lazy">' :
      '<span aria-hidden="true">' + h(initials) + '</span>') + '</div>';
}
export function tabs(items, current) {
  return '<nav class="tabs" aria-label="Разделы кабинета">' + items.map(([label, key]) =>
    '<a href="' + h(url('cabinet', { tab: key })) + '"' + (key === current ? ' aria-current="page"' : '') + '>' + h(label) + '</a>'
  ).join('') + '</nav>';
}
export const slotButtons = (slots, current) => slots.length ? '<div class="slots" aria-label="Время приёма">' +
  slots.map(s => '<button class="slot" type="button" data-slot="' + h(s.time) + '" aria-pressed="' +
    (s.time === current) + '"' + (s.available ? '' : ' disabled title="Занято"') + '>' + h(s.time) + '</button>').join('') +
  '</div>' : empty('На эту дату свободных приёмов нет. Выберите другой день.');
export function table(headers, rows) {
  return rows.length ? '<div class="table-scroll" tabindex="0" role="region" aria-label="Таблица данных"><table><thead><tr>' +
    headers.map(label => '<th scope="col">' + h(label) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(columns => '<tr>' + columns.map(value => '<td>' + value + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>' : empty('Здесь пока нет данных.');
}

