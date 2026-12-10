import { api, h, main, route, state } from './ui.js';
import { auth, booking, catalog, chrome, doctorProfile, home, information, services } from './pages.js';
import { cabinet } from './cabinets.js';

async function initialize() {
  const [content, specialties, user] = await Promise.all([api('/content'), api('/specialties'), api('/auth/me')]);
  if (!content.clinic) throw new Error('Выполните db/seed.sql в PostgreSQL, чтобы заполнить сайт.');
  Object.assign(state, { content, specialties, user, timezone: content.timezone, currency: content.clinic.currency });
}
let navigation = 0;
let rendering = Promise.resolve();
async function render() {
  const current = ++navigation;
  const cameFromLink = Boolean(location.hash) || current > 1;
  const [page, params] = route();
  if (page === 'main') return main.focus();
  rendering = rendering.catch(() => {}).then(async () => {
    if (current !== navigation) return;
    main.setAttribute('aria-busy', 'true');
    try {
      if (!state.content.clinic) await initialize();
      if (current !== navigation) return;
      chrome(page);
      if (!page) await home();
      else if (page === 'doctors') await catalog(params);
      else if (/^doctors\/\d+$/.test(page)) await doctorProfile(page.split('/')[1], params);
      else if (page === 'services') await services(params);
      else if (['about', 'contacts', 'faq'].includes(page)) information(page);
      else if (['login', 'register'].includes(page)) auth(page);
      else if (page === 'booking') await booking(params);
      else if (page === 'cabinet') await cabinet(params);
      else main.innerHTML = '<div class="wrap interior"><h1>Страница не найдена</h1><a href="#/">На главную</a></div>';
      if (current !== navigation) return;
      const title = main.querySelector('h1')?.textContent;
      document.title = [title, state.content.clinic.name].filter(Boolean).join(' — ');
      window.scrollTo(0, 0);
      if (cameFromLink) main.focus({ preventScroll: true });
    } catch (error) {
      main.innerHTML = '<div class="wrap interior"><h1>Страница недоступна</h1><p>' + h(error.message) +
        '</p><button type="button" class="btn outline">Повторить</button></div>';
      main.querySelector('button').onclick = render;
    } finally {
      main.setAttribute('aria-busy', 'false');
    }
  });
}
document.querySelector('.skip').onclick = event => { event.preventDefault(); main.focus(); };
window.addEventListener('hashchange', render);
void render();

