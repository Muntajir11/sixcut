// Sixcut browser app. Plain modules, no build step, no third-party requests.

const ICONS = {
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 10h4M3 14h4M17 10h4M17 14h4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  open: '<path d="M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/><path d="M12 8l5.5 -2M12 12h8M12 16l5.5 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 16.5v.5"/>',
  in: '<path d="M9 5H6v14h3M12 12h8M16 8l4 4-4 4"/>',
  out: '<path d="M15 5h3v14h-3M4 12h8M8 8l4 4-4 4"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** The sign square: a black tile with a white pictogram. */
const sq = (name, cls = '') => h('span', { className: `sq ${cls}`, html: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` });

// --- tiny helpers ---
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const $ = (sel, root = document) => root.querySelector(sel);

// Sixcut was restarted (an update, or Quit and start again) while this window stayed open. The window's
// pass belongs to the copy that is gone, so it says so once and stops asking.
let locked = false;
function lock() {
  if (locked) return;
  locked = true;
  $('#action').replaceChildren();
  $('#modal').replaceChildren();
  $('#view').className = 'page';
  $('#view').replaceChildren(h('div', { className: 'stopped' }, h('h1', {}, 'Sixcut was restarted'),
    h('p', { className: 'lede' }, 'This window belongs to the copy that was running before. Close it and open Sixcut again from its icon. Nothing you scheduled is lost.')));
}
async function api(method, url, body) {
  if (locked) throw new Error('');
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (res.status === 403) { lock(); throw new Error(''); }
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}
function toast(message, bad = false) {
  // The same thing is not said twice while it is still on screen.
  if (!message || [...$('#toast').children].some((el) => el.textContent === message)) return;
  const el = h('div', { className: bad ? 'bad' : '' }, message);
  $('#toast').append(el);
  setTimeout(() => el.remove(), bad ? 7000 : 3500);
}
const guard = (fn) => async (...args) => { try { return await fn(...args); } catch (e) { toast(e.message, true); } };

/** Seconds as timecode: 0:42.7, 12:05.0, 1:02:03 */
function tc(sec, tenths = true) {
  sec = Math.max(0, Number(sec) || 0);
  const hrs = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs) return `${hrs}:${String(m).padStart(2, '0')}:${String(Math.floor(s)).padStart(2, '0')}`;
  return `${m}:${(tenths ? s.toFixed(1) : String(Math.floor(s))).padStart(tenths ? 4 : 2, '0')}`;
}
function parseTc(text) {
  const parts = String(text).trim().split(':').map(Number);
  if (!parts.length || parts.some(Number.isNaN)) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}
const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
const when = (ms) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const localInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

// --- state ---
let state = null;
let project = null;       // the open video, when on its page
let stamp = '';           // last rendered snapshot, to skip re-rendering when nothing changed
const view = $('#view');

async function refresh() {
  state = await api('GET', '/api/state');
  renderSidebar();
  if (!$('#foot').childElementCount) {
    // A quiet line on every screen: what this is, which version, and where to read the code.
    $('#foot').replaceChildren(
      h('span', {}, `Sixcut ${state.version}`), h('span', {}, 'Open source, AGPL-3.0'),
      state.repo ? h('a', { href: state.repo, target: '_blank', rel: 'noopener' }, 'Read the code') : null,
      h('a', { href: '#/privacy' }, 'What leaves this computer'));
  }
}

let sideStamp = '';
function renderSidebar() {
  const here = location.hash.split('?')[0].split('/')[1] || '';
  // Redraw only on change, so keyboard focus in the header is not lost on every poll.
  const snapshot = JSON.stringify([here, state.projects.length, state.posts.map((p) => [p.status, p.scheduledAt]), state.connections]);
  if (snapshot === sideStamp) return;
  sideStamp = snapshot;
  const active = state.posts.filter((p) => ['queued', 'uploading'].includes(p.status)).length;
  const linked = Object.values(state.connections).filter(Boolean).length;
  const upcoming = state.posts.filter((p) => p.status === 'queued' && p.scheduledAt > Date.now()).length;
  const tab = (href, label, badge, warn) => h('a', { className: 'tab', href, 'aria-current': (here === href.split('/')[1] || (href === '#/' && ['', 'video'].includes(here))) ? 'page' : null },
    label, badge ? h('span', { className: `tab-badge${warn ? ' warn' : ''}` }, badge) : null);
  $('#top-tools .pill')?.setAttribute('aria-current', here === 'privacy' ? 'page' : 'false');
  $('#nav').replaceChildren(tab('#/', 'Post'), tab('#/schedule', 'Schedule', upcoming || ''), tab('#/queue', 'Queue', active || ''), tab('#/accounts', 'Accounts', linked ? '' : '!', !linked), tab('#/settings', 'Settings'));
}

// Header tools: the privacy log, the guide, and light or dark.
$('#top-tools').replaceChildren(
  h('a', { className: 'pill', href: '#/privacy', title: 'See every connection Sixcut makes' }, sq('lock'), h('span', { className: 'pill-text' }, 'Runs on this computer')),
  h('button', { className: 'tool', 'aria-label': 'Show the getting-started steps', title: 'Show the getting-started steps', html: icon('help'), onclick: () => { delete localStorage.guideDone; forceGuide = true; homeKey = ''; guideStamp = ''; location.hash === '#/' || location.hash === '' ? route() : (location.hash = '#/'); } }),
  h('button', { className: 'tool', 'aria-label': 'Switch between light and dark', title: 'Light or dark', html: icon('theme'), onclick: () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = localStorage.theme = next;
    route();
  } }));

const AUTOPILOT = {
  render: 'Prepare new videos: analyse and render',
  publish: 'Prepare and post new videos',
  off: 'Only add new videos to the library',
};

// --- router ---
const routes = { '': videosView, video: projectView, schedule: scheduleView, queue: queueView, accounts: accountsView, privacy: privacyView, settings: settingsView };
async function route() {
  const [, name = '', id] = location.hash.split('?')[0].split('/');
  project = null;
  stamp = '';
  view.className = name === '' ? 'home' : 'page';
  if (name !== '') $('#action').replaceChildren();
  await refresh();
  await (routes[name] ?? videosView)(id);
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', guard(route));

// Poll while the tab is visible. Views decide what, if anything, to redraw.
let offline = false;
setInterval(async () => {
  if (document.hidden || !state || locked) return;
  try {
    await refresh();
    const name = location.hash.split('?')[0].split('/')[1] || '';
    if (name === '') await videosView();
    else if (name === 'queue') queueView();
    else if (name === 'schedule' && !$('#modal').childElementCount) scheduleView();
    else if (name === 'video' && project) await pollProject();
    if (offline) toast('Connected again');
    offline = false;
  } catch (e) {
    // Only a request that could not be sent means the engine is gone. Anything else is a bug to log, not an alarm.
    if (!(e instanceof TypeError && /fetch|network/i.test(e.message))) return console.error(e);
    // Say it once, not every two seconds.
    if (!offline) toast('Sixcut has stopped running on this computer. Start it again to carry on.', true);
    offline = true;
  }
}, 2000);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#modal').replaceChildren(); });

// Outside links open in the person's own default browser, not in the browser that draws this window.
async function openOutside(address) {
  const { opened } = await api('POST', '/api/open', { url: address }).catch(() => ({}));
  if (!opened) window.open(address, '_blank', 'noopener');
}
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[target="_blank"]');
  if (!link) return;
  e.preventDefault();
  openOutside(link.href);
});

// --- dialogs: focus goes in when one opens, stays in while it is open, and returns after ---
let opener = null;
function showModal(node) {
  if (!$('#modal').childElementCount) opener = document.activeElement;
  $('#modal').replaceChildren(node);
  (node.querySelector('[autofocus], .dialog button, .dialog input, .dialog select, .dialog a') ?? node).focus?.();
}
new MutationObserver(() => { if (!$('#modal').childElementCount && opener?.isConnected) opener.focus(); }).observe($('#modal'), { childList: true });
$('#modal').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const items = [...$('#modal').querySelectorAll('button, input, select, a[href], textarea')].filter((x) => !x.disabled && x.offsetParent);
  if (!items.length) return;
  const first = items[0];
  const last = items.at(-1);
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// --- videos ---
function projectStatus(p) {
  if (p.status === 'error') return ['bad', 'Could not read this file'];
  if (p.status !== 'ready') return ['busy', 'Analysing'];
  const done = p.outputs.filter((s) => s === 'done').length;
  if (p.outputs.some((s) => s === 'rendering' || s === 'pending')) return ['busy', `Rendering ${done} of ${p.outputs.length}`];
  if (p.outputs.some((s) => s === 'error')) return ['bad', 'A render failed'];
  return done ? ['good', `${done} files ready`] : ['', 'Ready to render'];
}

// --- home: the video on the left, where it goes on the right, and a band that says what happens next ---
let focus = null;      // full detail of the newest video
let homeKey = '';      // which screen is drawn, so typing is never wiped by a poll
let trackStamp = '';
let wasLive = null;    // the places that were already live at the last draw
const typed = {};      // per video: the title, description and tags as typed, kept when the screen redraws
const drafts = {};     // and so are the places, the visibility and the time they chose

const PLATFORMS = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' };
const kindLabel = (platform, t) => (t.kind === 'full' ? 'Video' : platform === 'youtube' ? 'Shorts' : 'Reels');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const arrow = () => h('span', { html: `<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true">${ICONS.arrow}</svg>` }).firstChild;
const tick = () => h('i', { className: 'tickbox', html: icon('check') });
/** The one action of a screen: a black button with its arrow in a box. */
const goButton = (label, attrs = {}) => h(attrs.href ? 'a' : 'button', { className: 'go', ...attrs }, h('span', { className: 'go-text' }, label), h('span', { className: 'box', html: icon('arrow') }));
/** The lower band: what happens next on this screen. Empty on screens that have no next step. */
const setAction = (...kids) => $('#action').replaceChildren(...(kids.length ? [h('div', { className: 'band act' }, kids)] : []));
/** One destination: its sign square, its name, an arrow, and the formats that go there. */
const gateRow = (platform, tiles, note) => h('div', { className: 'gate' },
  mark(platform, 'lg'), h('div', { className: 'gate-name' }, h('strong', {}, PLATFORMS[platform]), note ?? null), arrow(), h('div', { className: 'tiles' }, tiles));
const connectedNote = (platform) => (state.connections[platform]
  ? h('span', { className: 'status good' }, 'Connected') : h('a', { href: '#/accounts' }, 'Connect to post here'));

async function videosView() {
  if (!$('#home')) {
    view.replaceChildren(h('div', { id: 'guide' }), h('div', { id: 'home' }), h('div', { id: 'library' }));
    homeKey = '';
    stamp = '';
  }
  const top = state.projects[0];
  const fresh = !top && !Object.values(state.connections).some(Boolean) && !localStorage.welcomed;
  if (fresh) {
    if (homeKey !== 'welcome') { homeKey = 'welcome'; $('#guide').replaceChildren(); guideStamp = ''; $('#library').replaceChildren(); $('#home').replaceChildren(welcome()); }
    return;
  }
  drawGuide();
  if (!top) {
    const key = `empty:${JSON.stringify(state.connections)}`;
    if (homeKey !== key) { homeKey = key; $('#home').replaceChildren(emptyHome()); $('#library').replaceChildren(); }
    return;
  }
  focus = await api('GET', `/api/projects/${top.id}`);
  if (!$('#home')) return; // the user moved to another page while this loaded
  const started = focus.posts.length > 0 || focus.autopilot === 'publish' || (focus.skipped ?? []).length > 0;
  const key = `${top.id}:${started ? 'track' : 'draft'}:${focus.status === 'error'}:${focus.status === 'ready'}:${JSON.stringify(state.connections)}`;
  if (key !== homeKey) {
    homeKey = key;
    trackStamp = '';
    wasLive = null;
    // The screen is rebuilt when the video finishes loading, so the field being typed in keeps its place.
    const at = document.activeElement?.dataset?.key;
    const caret = document.activeElement?.selectionStart;
    $('#home').replaceChildren(started || focus.status === 'error' ? trackerCard() : draftCard());
    const field = at && $(`#home [data-key="${at}"]`);
    if (field) { field.focus(); field.setSelectionRange?.(caret, caret); }
  }
  if ($('#track')) fillTracker();

  const snapshot = JSON.stringify(state.projects);
  if (snapshot === stamp) return;
  stamp = snapshot;
  $('#library').replaceChildren(...(state.projects.length > 1 ? [h('section', { className: 'earlier' },
    h('h2', {}, 'Earlier videos'),
    h('div', { className: 'table-card' }, h('table', {},
      h('tbody', {}, state.projects.slice(1).map((p) => {
        const [tone, text] = projectStatus(p);
        return h('tr', { className: 'link', tabIndex: 0, onclick: () => { location.hash = `#/video/${p.id}`; }, onkeydown: (e) => { if (e.key === 'Enter') location.hash = `#/video/${p.id}`; } },
          h('td', { className: 'tight' }, p.status === 'ready' ? h('img', { className: 'thumb', src: `/api/projects/${p.id}/thumb`, alt: '', loading: 'lazy' }) : h('div', { className: 'thumb' })),
          h('td', {}, h('strong', {}, p.title || p.name)),
          h('td', { className: 'num tight' }, p.duration ? tc(p.duration, false) : ''),
          h('td', { className: 'tight' }, h('span', { className: `status ${tone}` }, text)),
          h('td', { className: 'tight dim' }, when(p.createdAt)));
      })))))] : []));
}

/** Three steps for a first-time user. It goes away by itself once a post has gone out. */
let guideStamp = '';
let forceGuide = false; // set by the help button, so the steps can be seen again at any time
function drawGuide() {
  const connected = Object.values(state.connections).some(Boolean);
  const hasVideo = state.projects.length > 0;
  const posted = state.posts.length > 0;
  const show = forceGuide || (!localStorage.guideDone && !(connected && hasVideo && posted));
  const snapshot = JSON.stringify([show, connected, hasVideo, posted]);
  if (snapshot === guideStamp && $('#guide').childElementCount === (show ? 1 : 0)) return;
  guideStamp = snapshot;
  if (!show) { $('#guide').replaceChildren(); return; }
  const next = !connected ? 0 : !hasVideo ? 1 : posted ? 3 : 2;
  const step = (i, done, title, text, action) => h('li', { className: `step${done ? ' done' : i === next ? ' next' : ''}` },
    done ? sq('check', 'sm') : h('span', { className: 'sq sm' }, String(i + 1)),
    h('div', {}, h('b', {}, title), h('p', {}, text), !done && i === next ? action : null));
  $('#guide').replaceChildren(h('section', { className: 'guide', 'aria-label': 'Getting started' },
    h('ol', { className: 'steps' },
      step(0, connected, 'Connect where you post', 'Sign in to YouTube, Facebook or Instagram once. Your password is typed on their page, never here.',
        h('a', { className: 'btn primary', href: '#/accounts' }, 'Connect an account')),
      step(1, hasVideo, 'Add a video', 'Drag one into this window, or choose it. It stays on this computer.', null),
      step(2, posted, 'Press Post', 'The full video and the short clips go to every place you ticked, and each link shows here once it is live.', null)),
    h('button', { className: 'btn quiet guide-hide', onclick: () => { localStorage.guideDone = '1'; forceGuide = false; drawGuide(); } }, 'Hide')));
}

/** The first screen: what Sixcut is, and the route a video takes with it. */
function welcome() {
  const done = () => { localStorage.welcomed = '1'; homeKey = ''; };
  const hop = (name, note, cls = '') => h('div', { className: `hop ${cls}` }, name, note ? h('span', {}, note) : null);
  const proof = (title, text) => h('li', {}, h('b', {}, title), h('span', {}, text));
  setAction(
    h('div', { className: 'count' }, 'Start with one account',
      h('small', {}, 'You sign in on google.com or facebook.com, in your own browser. Sixcut never sees your password.')),
    h('div', { className: 'end' },
      h('button', { className: 'btn big', onclick: () => { done(); route(); } }, 'Look around first'),
      goButton('Connect an account', { href: '#/accounts', onclick: done })));
  return h('div', { className: 'split' },
    h('section', { className: 'col' },
      h('h1', { className: 'huge' }, 'One video, six posts.', h('br'), 'Privately.'),
      h('p', { className: 'welcome-lede' }, 'Sixcut turns one video into posts for YouTube, Facebook and Instagram, and sends them straight from this computer to your own accounts. No Sixcut account, no cloud in the middle, no tracking.'),
      h('div', { className: 'route' },
        h('div', { className: 'rlane other' },
          h('div', { className: 'rname' }, 'Most posting tools'),
          h('div', { className: 'hops' }, hop('Your computer'), arrow(), hop('Their servers', 'hold your video and your logins', 'mid'), arrow(), hop('Your channels'))),
        h('div', { className: 'rlane ours' },
          h('div', { className: 'rname' }, 'Sixcut'),
          h('div', { className: 'hops' }, hop('This computer', 'your video and sign-ins stay here'), arrow(),
            h('div', { className: 'hop marks', role: 'img', 'aria-label': 'YouTube, Facebook and Instagram' }, Object.keys(PLATFORMS).map((id) => mark(id))))))),
    h('section', { className: 'col' },
      h('h2', {}, 'Before you connect anything'),
      h('ul', { className: 'proofs' },
        proof('Your videos', 'They go from here to the platforms you choose, and nowhere else.'),
        proof('Your password', 'Typed on google.com or facebook.com, in your own browser. Sixcut never sees it.'),
        proof('Your sign-ins', ['Kept in a folder here: ', h('code', {}, state.dataDir)]),
        proof('The proof', ['Every connection the app makes is listed under ', h('a', { href: '#/privacy', onclick: done }, 'Privacy'), state.repo ? [', and ', h('a', { href: state.repo, target: '_blank', rel: 'noopener' }, 'the code is public'), '.'] : '.']),
        proof('The price', 'Posting is free and open source: no credits, no watermark, no limit set by Sixcut. A paid Pro key adds a proof-of-posting page and text suggestions.'))));
}

/** No video yet: where to drop one, and the six places it can go. */
function emptyHome() {
  setAction(
    h('div', { className: 'count' }, 'One video in, up to six posts out',
      h('small', {}, 'Sixcut cuts the short clips, writes the captions and fits every shape. You check the text and the thumbnail before anything is posted.')),
    h('div', { className: 'end' },
      h('button', { className: 'btn big', html: icon('folder'), onclick: () => picker('folder') }, 'Watch a folder'),
      goButton('Add a video', { onclick: () => picker('file') })));
  const ghost = (platform, t) => h('div', { className: 'tile off' }, h('b', {}, kindLabel(platform, t)),
    h('span', {}, `${state.profiles[t.profile].label}${t.kind === 'full' ? ', the full video' : ', short clips'}`));
  return h('div', { className: 'split' },
    h('section', { className: 'col' },
      h('h1', {}, 'Post a video'),
      h('button', { className: 'dropbox', onclick: () => picker('file') }, h('strong', {}, 'Add a video'), h('span', { className: 'dim' }, 'Choose a file, or drag one anywhere into this window')),
      h('p', { className: 'dim' }, 'The video stays on this computer. It is only sent to the places you tick, when you press Post.')),
    h('section', { className: 'col' },
      h('h2', {}, 'Where it can go'),
      Object.keys(PLATFORMS).map((platform) => gateRow(platform,
        Object.values(state.targets).filter((t) => t.platform === platform).map((t) => ghost(platform, t)), connectedNote(platform)))));
}

const tagList = (text) => text.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
const coverUrl = (p) => `/api/projects/${p.id}/${p.meta.cover ? `cover?v=${p.meta.cover.v}` : 'thumb'}`;

/** The thumbnail of a video: what is chosen now, and a button that opens the chooser. */
function coverField(p) {
  const ready = p.status === 'ready';
  const box = h('div', { className: 'cover-field' });
  const draw = () => {
    const c = p.meta.cover;
    box.replaceChildren(
      h('span', { className: 'field-label' }, 'Thumbnail'),
      h('button', { type: 'button', className: 'cover-thumb', 'aria-label': 'Choose the thumbnail', disabled: !ready, onclick: () => coverDialog(p, draw) }, ready ? h('img', { src: coverUrl(p), 'data-cover': p.id, alt: '' }) : null),
      h('div', { className: 'cover-text' },
        h('p', {}, !ready ? 'Choose one once the video has been read' : c?.picture ? 'Your own picture' : c ? `The frame at ${tc(c.at, false)}` : 'Not chosen yet. Each platform picks its own.'),
        h('button', { type: 'button', className: 'btn', disabled: !ready, onclick: () => coverDialog(p, draw) }, c ? 'Change' : 'Choose')));
  };
  draw();
  return box;
}

/** Pick the thumbnail: a moment from the video, or a picture from this computer. */
function coverDialog(p, onChange) {
  const close = () => $('#modal').replaceChildren();
  const img = h('img', { className: 'cover-big', alt: 'The thumbnail as chosen now' });
  const says = h('p', { className: 'dim', 'aria-live': 'polite' });
  const show = (cover) => {
    p.meta.cover = cover;
    img.src = coverUrl(p);
    says.textContent = cover?.picture ? 'Using your own picture.' : cover ? `Using the frame at ${tc(cover.at, false)}.` : 'Nothing chosen. Each platform picks a frame from the video itself.';
    document.querySelectorAll(`img[data-cover="${p.id}"]`).forEach((el) => { el.src = coverUrl(p); });
    onChange();
  };
  let timer;
  const slider = h('input', { type: 'range', min: 0, max: Math.max(p.info.duration - 0.1, 0), step: 0.1, value: p.meta.cover?.at ?? 0, 'aria-label': 'Moment in the video',
    // The picture is made by the engine, so it waits until the handle has rested for a moment.
    oninput: () => { clearTimeout(timer); timer = setTimeout(guard(async () => show((await api('POST', `/api/projects/${p.id}/cover`, { at: Number(slider.value) })).cover)), 180); } });
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: guard(async () => {
    if (!file.files[0]) return;
    const res = await fetch(`/api/projects/${p.id}/cover`, { method: 'PUT', body: file.files[0] });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    show(json.cover);
  }) });
  showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
    h('div', { className: 'dialog cover-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Thumbnail' },
      h('header', {}, h('div', { className: 'row' }, h('h2', { className: 'grow' }, 'Thumbnail'),
        h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close }))),
      h('div', { className: 'cover-body' },
        img, says,
        h('label', { className: 'field' }, h('span', {}, 'Drag to pick a moment from the video'), slider),
        h('p', { className: 'hint' }, 'Shown on the full video on YouTube and Facebook. Shorts, Reels and Instagram show a frame from the clip itself, because they do not take a picture from an app.')),
      h('footer', { className: 'row wrap' },
        h('button', { className: 'btn', onclick: () => file.click() }, 'Use a picture from this computer'), file,
        h('button', { className: 'btn quiet', onclick: guard(async () => show((await api('DELETE', `/api/projects/${p.id}/cover`)).cover)) }, 'Let each platform choose'),
        h('span', { className: 'grow' }),
        h('button', { className: 'btn primary', onclick: close }, 'Done')))));
  img.src = coverUrl(p);
  says.textContent = p.meta.cover ? (p.meta.cover.picture ? 'Using your own picture.' : `Using the frame at ${tc(p.meta.cover.at, false)}.`) : 'Nothing chosen yet. Each platform picks a frame from the video itself.';
}

/** A video that has not been posted: its text and thumbnail, the places to tick, and the band that posts. */
function draftCard() {
  const p = focus;
  const live = state.connections;
  // Kept per video, so finishing the analysis (which redraws this screen) cannot undo a choice.
  const when = drafts[p.id] ??= { chosen: { ...p.targets }, privacy: p.meta.privacy, later: false, at: '', stagger: 0 };
  const chosen = when.chosen;
  const text = typed[p.id] ??= { title: p.meta.title, description: p.meta.description, tags: p.meta.tags.join(', ') };
  const details = () => ({ title: text.title, description: text.description, tags: tagList(text.tags) });
  // Saved as soon as a field is left, so the same words are there on the video's own page and after a restart.
  const keep = (key) => ({ 'data-key': key, oninput: (e) => { text[key] = e.target.value; }, onchange: guard(() => api('PATCH', `/api/projects/${p.id}`, { meta: details() })) });
  const title = h('input', { type: 'text', className: 'title-in', value: text.title, maxLength: 100, placeholder: 'Title', ...keep('title') });
  const description = h('textarea', { rows: 6, value: text.description, placeholder: 'What the video is about. Links and hashtags are fine.', ...keep('description') });
  const tags = h('input', { type: 'text', value: text.tags, placeholder: 'travel, vlog, lisbon', ...keep('tags') });
  const privacy = h('select', { 'aria-label': 'YouTube visibility', onchange: (e) => { when.privacy = e.target.value; } }, ['public', 'unlisted', 'private'].map((v) => h('option', { value: v, selected: when.privacy === v }, `YouTube: ${v}`)));
  const count = () => Object.entries(state.targets).filter(([id, t]) => chosen[id] && live[t.platform]).length;
  const go = goButton('Post now');
  const sum = h('div', { className: 'count', 'aria-live': 'polite' });

  const whenText = () => {
    if (!when.later || !when.at) return '';
    const t = new Date(when.at);
    const day = t.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    return when.stagger ? `Starts ${day}, then each platform ${when.stagger >= 60 ? `${when.stagger / 60} hour${when.stagger > 60 ? 's' : ''}` : `${when.stagger} minutes`} after the last.` : `Goes out ${day}.`;
  };
  const label = () => {
    const n = count();
    $('.go-text', go).textContent = when.later ? 'Schedule' : 'Post now';
    go.disabled = !n;
    sum.replaceChildren(n ? plural(n, 'place') : 'Nowhere to post yet',
      h('small', {}, n ? (when.later ? `${whenText() || 'Pick a time.'} Sixcut has to be running then, because it posts from this computer.` : 'Each link shows here once the platform confirms the post is live.')
        : Object.values(live).some(Boolean) ? 'Tick at least one place on the right.'
          : [h('a', { href: '#/accounts' }, 'Connect YouTube, Facebook or Instagram'), ' to post.']));
  };

  // When: now, or later, and optionally one platform after another.
  const later = h('div', { className: 'later', hidden: true });
  const at = h('input', { type: 'datetime-local', value: when.at, min: localInput(Date.now()), onchange: (e) => { when.at = e.target.value; label(); } });
  const stagger = h('select', { onchange: (e) => { when.stagger = Number(e.target.value); label(); } },
    [[0, 'All at the same time'], [30, 'One platform every 30 minutes'], [60, 'One platform every hour'], [120, 'One platform every 2 hours']].map(([v, name]) => h('option', { value: v, selected: when.stagger === v }, name)));
  const slot = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  // Worked out when pressed, not when drawn, so a window left open overnight still means the right day.
  const quick = [['Today 18:00', () => slot(0, 18)], ['Tomorrow 09:00', () => slot(1, 9)], ['Tomorrow 18:00', () => slot(1, 18)], ['Saturday 10:00', () => slot((6 - new Date().getDay() + 7) % 7 || 7, 10)]]
    .filter(([, d]) => d().getTime() > Date.now() + 600_000);
  later.append(
    h('label', { className: 'field' }, h('span', {}, 'Date and time'), at),
    h('label', { className: 'field' }, h('span', {}, 'Spread across platforms'), stagger),
    h('div', { className: 'quick' }, quick.map(([name, d]) => h('button', { type: 'button', className: 'chipbtn', onclick: () => { at.value = localInput(d().getTime()); when.at = at.value; label(); } }, name))));
  const setLater = (on) => { when.later = on; later.hidden = !on; nowBtn.setAttribute('aria-pressed', String(!on)); laterBtn.setAttribute('aria-pressed', String(on)); label(); };
  const nowBtn = h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => setLater(false) }, 'Now');
  const laterBtn = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => setLater(true) }, 'Later');
  if (when.later) setLater(true);

  go.addEventListener('click', guard(async () => {
    if (when.later && !when.at) throw new Error('Pick the date and time to post.');
    go.disabled = true;
    try {
      await api('PATCH', `/api/projects/${p.id}`, { meta: { ...details(), privacy: privacy.value }, targets: chosen });
      await api('POST', `/api/projects/${p.id}/post`, { scheduledAt: when.later ? new Date(when.at).toISOString() : null, stagger: when.later ? when.stagger : 0 });
      delete drafts[p.id];
      delete typed[p.id];
    } catch (e) { go.disabled = false; throw e; }
    homeKey = '';
    await refresh();
    await videosView();
  }));

  const tile = (id, t) => {
    const on = live[t.platform];
    const what = t.kind === 'full' ? (p.info ? tc(p.info.duration, false) : 'the full video') : (p.info ? plural(p.clips.length, 'clip') : 'short clips');
    return h('label', { className: `tile${on ? '' : ' off'}` },
      h('input', { type: 'checkbox', 'aria-label': `${PLATFORMS[t.platform]} ${kindLabel(t.platform, t)}`, checked: Boolean(chosen[id] && on), disabled: !on, onchange: (e) => { chosen[id] = e.target.checked; label(); } }),
      h('b', {}, kindLabel(t.platform, t)), h('span', {}, on ? `${state.profiles[t.profile].label}, ${what}` : 'Not connected'), tick());
  };

  label();
  setAction(h('div', { className: 'seg', role: 'group', 'aria-label': 'When to post' }, nowBtn, laterBtn), sum, later, h('div', { className: 'end' }, privacy, go));
  return h('div', { className: 'split' },
    h('section', { className: 'col' },
      h('div', { className: 'col-head' }, h('h1', {}, 'Post a video'),
        h('button', { className: 'btn', html: icon('plus'), onclick: () => picker('file') }, 'Add another')),
      p.missed ? h('div', { className: 'note' }, h('p', {}, p.missed)) : null,
      h('label', { className: 'field' }, h('span', {}, 'Title'), title),
      h('div', { className: 'details' },
        h('div', {},
          h('label', { className: 'field' }, h('span', {}, 'Description'), description),
          h('label', { className: 'field' }, h('span', {}, 'Tags, separated by commas'), tags)),
        coverField(p)),
      p.status === 'ready'
        ? h('p', { className: 'facts-line' }, `${tc(p.info.duration, false)} long. ${plural(p.clips.length, 'short clip')} found. `, h('a', { href: `#/video/${p.id}` }, 'Edit clips and text per platform'))
        : h('span', { className: 'status busy' }, 'Reading the video and finding the short clips')),
    h('section', { className: 'col' },
      h('h2', {}, 'Where it goes'),
      Object.keys(PLATFORMS).map((platform) => gateRow(platform,
        Object.entries(state.targets).filter(([, t]) => t.platform === platform).map(([id, t]) => tile(id, t)), connectedNote(platform)))));
}

/** Proof of posting: a printable page of confirmed links, for sponsors and clients. */
function proofLink(id) {
  return state.settings.license.valid
    ? h('a', { className: 'btn quiet', href: `/api/projects/${id}/report`, target: '_blank', rel: 'noopener', html: icon('open') }, 'Proof of posting')
    : h('a', { className: 'btn quiet', href: '#/settings', title: 'Part of Sixcut Pro' }, h('span', { className: 'u' }, 'Proof of posting'), h('span', { className: 'pro' }, 'Pro'));
}

/** After Post: the same two columns, now showing each place until the platform confirms it. */
function trackerCard() {
  const p = focus;
  setAction(h('div', { className: 'count', id: 'bandsum', 'aria-live': 'polite' }),
    h('div', { className: 'end' },
      h('button', { className: 'btn big', html: icon('folder'), onclick: () => picker('folder') }, 'Watch a folder'),
      goButton('Add another video', { onclick: () => picker('file') })));
  return h('div', { className: 'split' },
    h('section', { className: 'col' },
      h('div', { className: 'col-head' }, h('h1', {}, p.meta.title || p.name)),
      h('div', { className: 'source' },
        p.status === 'ready' ? h('img', { src: coverUrl(p), alt: '' }) : h('div', { className: 'ph' }, p.status === 'error' ? 'Could not be read' : 'Reading the video'),
        h('div', {},
          h('span', { id: 'sum', className: 'sum' }),
          h('p', { className: 'dim' }, p.info ? `${tc(p.info.duration, false)} long, ${plural(p.clips.length, 'short clip')}.` : p.name),
          h('div', { className: 'row wrap', style: 'margin-top:12px' }, h('a', { className: 'btn', href: `#/video/${p.id}` }, 'Open video'), proofLink(p.id)))),
      h('div', { id: 'track', className: 'lanes' })),
    h('section', { className: 'col' }, h('h2', {}, 'Where it is going'), h('div', { id: 'tboard' })));
}

/** What to show for one place (a platform and a shape) from the posts made for it. */
function placeState(p, id) {
  const posts = p.posts.filter((x) => x.target === id);
  if (!posts.length) {
    const skipped = (p.skipped ?? []).find((s) => s.target === id);
    if (skipped) return { tone: '', text: /not connected/.test(skipped.reason) ? 'Not connected' : 'Left out', fill: 0, idle: true };
    return p.targets[id] ? { tone: 'busy', text: 'Waiting', fill: 0 } : { tone: '', text: 'Not selected', fill: 0, idle: true };
  }
  const n = posts.length;
  const confirmed = posts.filter((x) => x.status === 'published' && (!x.check || x.check.state === 'live')).length;
  const failed = posts.filter((x) => x.status === 'failed').length;
  const uploading = posts.filter((x) => x.status === 'uploading');
  const rendering = posts.filter((x) => x.status === 'queued' && p.outputs[x.outputKey]?.status === 'rendering');
  const scheduled = posts.find((x) => x.status === 'queued' && x.scheduledAt && x.scheduledAt > Date.now());
  const count = n > 1 ? ` ${confirmed} of ${n}` : '';
  if (failed) return { tone: 'bad', text: failed === n ? 'Failed' : `${failed} failed`, fill: 0, failed: true };
  if (confirmed === n) return { tone: 'good', text: n > 1 ? `${n} live` : 'Live', fill: 1, live: true, url: n === 1 ? posts[0].url : null };
  if (uploading.length) { const f = (confirmed + uploading.reduce((s, x) => s + x.progress, 0)) / n; return { tone: 'busy', text: `Uploading ${Math.round(f * 100)}%`, fill: f }; }
  if (posts.some((x) => x.status === 'published')) return { tone: 'busy', text: `Checking${count}`, fill: 0.95 };
  if (scheduled) return { tone: '', text: `${when(scheduled.scheduledAt)}`, fill: 0, scheduled: true };
  if (rendering.length) { const f = rendering.reduce((s, x) => s + (p.outputs[x.outputKey].progress ?? 0), 0) / n; return { tone: 'busy', text: `Preparing ${Math.round(f * 100)}%`, fill: f * 0.5 }; }
  if (posts.every((x) => x.status === 'canceled')) return { tone: '', text: 'Canceled', fill: 0, idle: true };
  return { tone: 'busy', text: 'Waiting to render', fill: 0 };
}

function fillTracker() {
  const p = focus;
  const rows = [];
  const order = Object.keys(state.targets);
  if (p.status === 'error') rows.push({ name: 'This video', tone: 'bad', text: p.error });
  else if (!p.posts.length && !(p.skipped ?? []).length) {
    rows.push({ name: 'Getting ready', tone: 'busy', pending: p.autopilot === 'publish', text: p.status === 'ready' ? 'Starting' : 'Reading the video and finding the clips' });
  }
  const posts = [...p.posts].sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target) || p.clips.findIndex((c) => c.id === a.clipId) - p.clips.findIndex((c) => c.id === b.clipId));
  for (const post of posts) {
    const out = p.outputs[post.outputKey];
    const clip = p.clips.findIndex((c) => c.id === post.clipId);
    const row = { post, platform: state.targets[post.target].platform, name: post.targetName + (clip >= 0 && p.clips.length > 1 ? `, clip ${clip + 1}` : ''), tone: 'busy', bar: null };
    if (post.status === 'published') {
      // 'Live' is only claimed once the platform itself has confirmed it.
      const c = post.check;
      Object.assign(row, { tone: !c || c.state === 'live' ? 'good' : c.done ? '' : 'busy', text: c?.text || post.note || 'Uploaded', recheck: c?.state === 'unknown' });
    }
    else if (post.status === 'failed') Object.assign(row, { tone: 'bad', text: post.error });
    else if (post.status === 'canceled') Object.assign(row, { tone: '', text: 'Canceled' });
    else if (post.status === 'uploading') Object.assign(row, { text: 'Uploading', bar: post.progress });
    else if (out?.status === 'rendering') Object.assign(row, { text: out.stage || 'Rendering', bar: out.progress });
    else if (out?.status === 'done') row.text = post.scheduledAt && post.scheduledAt > Date.now() ? `Scheduled for ${when(post.scheduledAt)}` : post.note || 'Next to upload';
    else row.text = 'Waiting to render';
    rows.push(row);
  }
  for (const s of p.skipped ?? []) {
    const offline = /not connected/.test(s.reason);
    const nowOn = offline && state.connections[state.targets[s.target].platform];
    rows.push({ platform: state.targets[s.target].platform, name: state.targets[s.target].name, tone: '', connect: offline && !nowOn, add: nowOn ? s.target : null, text: nowOn ? 'Connected since. Not posted yet' : offline ? 'Not connected, so not posted' : `Left out. ${s.reason.replace(/^[^:]+: /, '')}` });
  }

  const live = posts.filter((x) => x.status === 'published' && (!x.check || x.check.state === 'live')).length;
  const sum = $('#sum');
  const allLive = posts.length > 0 && live === posts.length;
  const said = posts.length ? (allLive ? `All ${live} confirmed live` : `${live} of ${posts.length} confirmed live`) : p.status === 'error' ? 'Not posted' : 'Getting ready';
  sum.textContent = said;
  sum.classList.toggle('done', allLive);
  // The band says what happens next: something to fix, something on its way, or nothing left to do.
  const failed = posts.filter((x) => x.status === 'failed').length;
  const next = posts.filter((x) => x.status === 'queued' && x.scheduledAt > Date.now()).sort((x, y) => x.scheduledAt - y.scheduledAt)[0];
  const moving = posts.some((x) => x.status === 'uploading' || (x.status === 'queued' && !(x.scheduledAt > Date.now())) || (x.status === 'published' && x.check && !x.check.done));
  const running = state.tray ? 'You can close this window. Sixcut keeps posting from the notification area.' : 'Keep Sixcut running until every post is live.';
  const [head, small] = failed ? [`${plural(failed, 'post')} did not go out`, 'Press Retry next to it, or open the video to change it.']
    : moving || !posts.length ? [p.status === 'error' ? 'This video could not be read' : 'Posting now', p.status === 'error' ? 'Add it again, or try another file.' : running]
      : next ? [`Next post ${when(next.scheduledAt)}`, 'Sixcut has to be running then, because it posts from this computer.']
        : [said, 'Every post has been confirmed by its platform.'];
  if ($('#bandsum').firstChild?.textContent !== head) $('#bandsum').replaceChildren(head, h('small', {}, small));

  const places = Object.fromEntries(order.map((id) => [id, placeState(p, id)]));
  const shape = JSON.stringify([rows.map((r) => [r.name, r.tone, r.bar === null ? r.text : '', r.post?.url, r.add, r.connect]), order.map((id) => { const st = places[id]; return [st.tone, st.live, st.failed, st.idle, st.scheduled, st.url]; })]);
  if (shape === trackStamp && $('#tboard .gate')) {
    // Progress only: patch the numbers in place, so nothing on screen is rebuilt while it uploads.
    for (const id of order) {
      const out = $(`#tboard [data-place="${id}"]`);
      if (!out) continue;
      $('.fill', out).style.transform = `scaleX(${places[id].live ? 0 : places[id].fill})`;
      $('.tile-text', out).textContent = places[id].text;
    }
    for (const r of rows) if (r.post && r.bar !== null) { const bar = $(`#track [data-bar="${r.post.id}"]`); if (bar) bar.style.transform = `scaleX(${r.bar})`; }
    return;
  }
  trackStamp = shape;

  $('#tboard').replaceChildren(...Object.keys(PLATFORMS).map((platform) => gateRow(platform,
    order.filter((id) => state.targets[id].platform === platform).map((id) => {
      const st = places[id];
      return h(st.url ? 'a' : 'div', { className: `tile${st.idle ? ' off' : ''}${st.live && wasLive && !wasLive.has(id) ? ' fresh' : ''}`, 'data-place': id, 'data-state': st.live ? 'live' : st.failed ? 'failed' : st.scheduled ? 'scheduled' : '',
        href: st.url, target: st.url ? '_blank' : null, rel: st.url ? 'noopener' : null, title: st.url ? 'Open the post' : null },
      h('b', {}, kindLabel(platform, state.targets[id])), h('span', { className: 'tile-text' }, st.text),
      st.failed ? h('i', { className: 'tickbox' }, '!') : st.idle ? null : st.scheduled ? h('i', { className: 'tickbox', html: icon('clock') }) : tick(),
      h('i', { className: 'fill', style: `transform:scaleX(${st.live ? 0 : st.fill})` }));
    }))));
  wasLive = new Set(order.filter((id) => places[id].live)); // so the next place to go live can be marked as new

  const retry = (post) => h('button', { className: 'btn', onclick: guard(async () => { await api('POST', `/api/posts/${post.id}/retry`); await refresh(); await videosView(); }) }, 'Retry');
  // What needs the person comes first; links to what is live come after.
  const detail = rows.filter((r) => r.post?.url || r.post?.status === 'failed' || r.connect || !r.post).sort((x, y) => (y.tone === 'bad') - (x.tone === 'bad'));
  const act = (label, fn) => h('button', { className: 'btn', onclick: guard(async () => { await fn(); homeKey = ''; await refresh(); await videosView(); }) }, label);
  $('#track').replaceChildren(...detail.map((r) => h('div', { className: 'lane' },
    r.platform ? mark(r.platform, 'sm') : sq('film', 'sm open'),
    h('div', { className: 'lane-main' },
      h('div', { className: 'lane-name' }, r.name),
      h('span', { className: `status ${r.tone}`, style: 'white-space:normal' }, r.text),
      r.bar !== null && r.bar !== undefined ? h('div', { className: 'bar', style: 'margin-top:8px;max-width:320px' }, h('i', { 'data-bar': r.post?.id, style: `transform:scaleX(${r.bar})` })) : null),
    h('div', { className: 'row' },
      r.recheck ? h('button', { className: 'btn', onclick: guard(async () => { await api('POST', `/api/posts/${r.post.id}/check`); await refresh(); await videosView(); }) }, 'Check again') : null,
      r.post?.url ? h('a', { className: 'btn', href: r.post.url, target: '_blank', rel: 'noopener', html: icon('open') }, 'View')
        : r.post?.status === 'failed' ? retry(r.post) : r.connect ? h('a', { className: 'btn', href: '#/accounts' }, 'Connect')
          : r.add ? act('Post here too', () => api('POST', `/api/projects/${p.id}/publish`, { only: [r.add] }))
            : r.pending ? act('Cancel', () => api('PATCH', `/api/projects/${p.id}`, { autopilot: 'off' })) : null))));
}

// Drag a file anywhere onto the window to add it.
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; document.body.classList.add('dragging'); } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', guard(async (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  if (!e.dataTransfer?.files.length) return; // dragged text or a link is not a video
  for (const file of e.dataTransfer.files) {
    toast(`Adding ${file.name}`);
    const res = await fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, { method: 'PUT', body: file });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
  }
  stamp = '';
  if ((location.hash.split('/')[1] || '') === '') { homeKey = ''; await refresh(); await videosView(); } else location.hash = '#/';
}));

// --- file and folder picker (the server lists the disk; a browser cannot see real paths) ---
/** Add a video or choose a folder. Uses the system's own dialog; falls back to a list inside the app. */
let picking = false;
async function picker(mode) {
  if (picking) return; // the system dialog is already opening
  const kind = mode === 'folder' ? 'folder' : 'file';
  let picked;
  picking = true;
  try { picked = await api('POST', '/api/pick', { kind }); } catch { picked = { unsupported: true }; } finally { picking = false; }
  if (picked.unsupported) return browseDialog(mode);
  if (picked.canceled || !picked.path) return;
  if (kind === 'file') {
    await guard(async () => {
      await api('POST', '/api/projects', { path: picked.path });
      homeKey = ''; stamp = '';
      location.hash === '#/' || location.hash === '' ? route() : (location.hash = '#/');
    })();
    return;
  }
  // A folder also needs to know what to do with new videos that appear in it.
  let autopilot = 'render';
  const close = () => $('#modal').replaceChildren();
  showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
    h('div', { className: 'dialog small', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Watch a folder' },
      h('header', {}, h('div', { className: 'row' }, h('h2', { className: 'grow' }, 'Watch this folder'), h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close })),
        h('div', { className: 'mono dim', style: 'overflow-wrap:anywhere' }, picked.path)),
      h('footer', { style: 'border-top:0' },
        h('label', { className: 'field' }, h('span', {}, 'When a new video appears in this folder'),
          h('select', { onchange: (e) => { autopilot = e.target.value; } }, Object.entries(AUTOPILOT).map(([v, label]) => h('option', { value: v, selected: v === autopilot }, label)))),
        h('p', { className: 'hint', style: 'margin:-4px 0 12px' }, 'Videos already in the folder join your library but are not rendered or published until you ask.'),
        h('button', { className: 'btn primary block big', onclick: guard(async () => {
          await api('POST', '/api/folders', { path: picked.path, autopilot });
          close();
          toast('Watching this folder');
          await refresh();
          location.hash.startsWith('#/settings') ? settingsView() : (location.hash === '#/' ? route() : (location.hash = '#/'));
        }) }, 'Watch this folder')))));
}

async function browseDialog(mode) {
  let autopilot = 'render';
  const close = () => $('#modal').replaceChildren();
  const show = guard(async (dir) => {
    const list = await api('GET', `/api/fs?dir=${encodeURIComponent(dir)}`);
    const entry = (name, label, onclick) => h('button', { className: 'pick', html: icon(name), onclick }, h('span', {}, label));
    const rows = [
      list.parent !== null ? entry('up', 'Up one level', () => show(list.parent)) : null,
      ...list.dirs.map((d) => entry('folder', d.name, () => show(d.path))),
      ...(mode === 'file' ? list.files.map((f) => entry('file', f.name, guard(async () => {
        await api('POST', '/api/projects', { path: f.path });
        close();
        location.hash === '#/' || location.hash === '' ? route() : (location.hash = '#/');
      }))) : []),
    ];
    const videos = list.files.length;
    showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
      h('div', { className: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': mode === 'file' ? 'Add video' : 'Watch a folder' },
        h('header', {},
          h('div', { className: 'row' }, h('h2', { className: 'grow' }, mode === 'file' ? 'Add a video from this computer' : 'Choose a folder to watch'),
            h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close })),
          h('div', { className: 'mono dim' }, list.dir || 'This computer')),
        h('div', { className: 'list' }, rows.filter(Boolean).length ? rows : h('p', { className: 'muted', style: 'padding:8px' }, 'Nothing here')),
        mode === 'folder' && list.dir ? h('footer', {},
          h('label', { className: 'field' }, h('span', {}, 'When a new video appears in this folder'),
            h('select', { onchange: (e) => { autopilot = e.target.value; } }, Object.entries(AUTOPILOT).map(([v, label]) => h('option', { value: v, selected: v === autopilot }, label)))),
          h('p', { className: 'hint', style: 'margin:-4px 0 12px' }, `${videos} video${videos === 1 ? '' : 's'} here now. Videos already in the folder join your library but are not rendered or published until you ask.`),
          h('button', { className: 'btn primary block', onclick: guard(async () => {
            await api('POST', '/api/folders', { path: list.dir, autopilot });
            close();
            toast('Watching this folder');
            location.hash === '#/' ? route() : (location.hash = '#/');
          }) }, 'Watch this folder')) : null)));
  });
  await show('');
}

// --- one video ---
async function projectView(id) {
  delete typed[id]; // this page saves as you type, so the home card must read the saved words again
  project = await api('GET', `/api/projects/${id}`).catch(() => null);
  if (!project) { location.hash = '#/'; return; }
  drawProject();
}

const patch = guard(async (body) => {
  const fresh = await api('PATCH', `/api/projects/${project.id}`, body);
  Object.assign(project, fresh);
});

function drawProject() {
  const p = project;
  const head = h('div', { className: 'page-head' },
    h('a', { className: 'back', href: '#/', html: icon('back') }, 'Post'),
    h('h1', {}, p.meta.title || p.name),
    h('button', { className: 'btn quiet', html: icon('trash'), onclick: guard(async () => {
      if (!confirm('Remove this video from Sixcut? Rendered files are deleted. Your original video file is not touched.')) return;
      await api('DELETE', `/api/projects/${p.id}`);
      location.hash = '#/';
    }) }, 'Remove'));
  if (p.status !== 'ready') {
    view.replaceChildren(head, h('div', { className: 'card' }, p.status === 'error'
      ? [h('p', { className: 'error-text' }, p.error), h('p', { className: 'hint mono' }, p.source)]
      : [h('span', { className: 'status busy' }, 'Analysing the video and finding clips'), h('p', { className: 'hint mono' }, p.source)]));
    return;
  }

  const video = h('video', { className: 'player', src: `/api/projects/${p.id}/source`, controls: true, preload: 'metadata', poster: `/api/projects/${p.id}/thumb` });
  let stopAt = null;
  video.addEventListener('timeupdate', () => {
    $('.playhead', view).style.left = `${(video.currentTime / p.info.duration) * 100}%`;
    if (stopAt !== null && video.currentTime >= stopAt) { video.pause(); stopAt = null; }
  });
  const playClip = (c) => { video.currentTime = c.start; stopAt = c.end; video.play(); };

  const timeline = h('div', { className: 'timeline', title: 'Click to move the playhead', onclick: (e) => {
    const box = timeline.getBoundingClientRect();
    video.currentTime = ((e.clientX - box.left) / box.width) * p.info.duration;
  } }, h('canvas', {}), h('div', { className: 'ranges' }), h('div', { className: 'playhead', style: 'left:0' }));

  const clipsBox = h('div', { style: 'overflow-x:auto' });
  const saveClips = async () => { await patch({ clips: p.clips }); drawClips(); };
  const transcript = transcriptCard(p, video, (start, end) => { p.clips.push({ id: '', title: '', start, end }); saveClips(); });
  function drawClips() {
    $('.ranges', timeline).replaceChildren(...p.clips.map((c, i) => h('div', { className: 'range', style: `left:${(c.start / p.info.duration) * 100}%;width:${((c.end - c.start) / p.info.duration) * 100}%` }, h('b', {}, String(i + 1)))));
    const timeInput = (c, key) => h('input', { type: 'text', className: 'time-in', value: tc(c[key]), 'aria-label': key === 'start' ? 'Clip start' : 'Clip end', onchange: (e) => {
      const v = parseTc(e.target.value);
      if (v === null) { e.target.value = tc(c[key]); return; }
      c[key] = v;
      saveClips();
    } });
    const setTo = (c, key) => () => { c[key] = Math.round(video.currentTime * 10) / 10; saveClips(); };
    clipsBox.replaceChildren(p.clips.length ? h('div', { className: 'clips' }, p.clips.map((c, i) => h('div', { className: 'clip' },
      h('div', { className: 'clip-n mono' }, String(i + 1)),
      h('div', { className: 'clip-times' },
        timeInput(c, 'start'), h('button', { className: 'btn quiet icon-only', title: 'Start at the playhead', 'aria-label': 'Start at the playhead', html: icon('in'), onclick: setTo(c, 'start') }),
        h('span', { className: 'dim' }, 'to'),
        timeInput(c, 'end'), h('button', { className: 'btn quiet icon-only', title: 'End at the playhead', 'aria-label': 'End at the playhead', html: icon('out'), onclick: setTo(c, 'end') }),
        ),
      h('div', { className: 'row' },
        h('span', { className: 'mono dim' }, tc(c.end - c.start)),
        h('button', { className: 'btn quiet icon-only', title: 'Play this clip', 'aria-label': 'Play this clip', html: icon('play'), onclick: () => playClip(c) }),
        h('button', { className: 'btn quiet icon-only', title: 'Delete this clip', 'aria-label': 'Delete this clip', html: icon('trash'), onclick: () => { p.clips = p.clips.filter((x) => x !== c); saveClips(); } })),
      h('input', { type: 'text', className: 'clip-title', value: c.title, placeholder: `Title for this clip (${p.meta.title})`, 'aria-label': 'Clip title', onchange: (e) => { c.title = e.target.value; saveClips(); } }))))
      : h('p', { className: 'muted' }, 'No clips yet. Short formats need at least one clip.'));
    transcript.paint();
  }

  const main = h('div', {},
    h('div', { className: 'card' }, video, timeline,
      h('div', { className: 'row', style: 'margin-top:8px' },
        h('span', { className: 'mono dim grow' }, `${tc(p.info.duration)}  ·  ${p.info.width}×${p.info.height}  ·  ${Math.round(p.info.fps)} fps`),
        h('span', { className: 'mono muted ellipsis', style: 'max-width:50%', title: p.source }, p.source))),
    h('div', { className: 'card' },
      h('div', { className: 'card-head' }, h('h2', {}, 'Clips for Shorts and Reels'),
        h('span', { className: 'row' },
          h('button', { className: 'btn quiet', onclick: guard(async () => {
            if (p.clips.length && !confirm('Replace the current clips with fresh suggestions?')) return;
            await api('POST', `/api/projects/${p.id}/analyze`);
            await projectView(p.id);
          }) }, 'Suggest again'),
          h('button', { className: 'btn', html: icon('plus'), onclick: () => {
            const start = Math.min(Math.round(video.currentTime * 10) / 10, Math.max(0, p.info.duration - 3));
            p.clips.push({ id: '', title: '', start, end: Math.min(start + 30, p.info.duration) });
            saveClips();
          } }, 'Add clip at playhead'))),
      clipsBox),
    transcript.card,
    h('div', { className: 'card' }, h('div', { className: 'card-head' }, h('h2', {}, 'Files'),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: showCover, onchange: (e) => { showCover = e.target.checked; drawOutputs(); } }), 'Show what the apps cover'),
      h('span', {}, h('button', { className: 'btn quiet', html: icon('open'), onclick: guard(() => api('POST', `/api/projects/${p.id}/reveal`)) }, 'Open folder'))),
    h('div', { id: 'outputs' })),
    h('div', { className: 'card' }, h('div', { className: 'card-head' }, h('h2', {}, 'Posts'), proofLink(p.id)), h('div', { id: 'posts' })));

  view.replaceChildren(head, h('div', { className: 'project' }, main, sidePanel()));
  drawClips();
  drawWave($('canvas', timeline), p.wave);
  stamp = '';
  drawOutputs();
}

function drawWave(canvas, wave) {
  const ratio = window.devicePixelRatio || 1;
  const w = canvas.clientWidth * ratio;
  const ht = canvas.clientHeight * ratio;
  canvas.width = w;
  canvas.height = ht;
  const g = canvas.getContext('2d');
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--wave').trim();
  if (!wave.length) return;
  const top = Math.max(...wave);
  const bar = w / wave.length;
  wave.forEach((db, i) => {
    // 50 dB of range, loudest sample at full height
    const level = Math.max(0.03, 1 - (top - db) / 50);
    const len = level * ht * 0.9;
    g.fillRect(i * bar, (ht - len) / 2, Math.max(1, bar - ratio), len);
  });
}

function sidePanel() {
  const p = project;
  const c = state.connections;
  const metaField = (key, el) => { el.addEventListener('change', () => patch({ meta: { [key]: key === 'tags' ? el.value.split(',').map((t) => t.trim()).filter(Boolean) : el.value } })); return el; };
  const title = metaField('title', h('input', { type: 'text', value: p.meta.title, maxLength: 100 }));
  const description = metaField('description', h('textarea', { rows: 5, value: p.meta.description }));
  const tags = metaField('tags', h('input', { type: 'text', value: p.meta.tags.join(', ') }));
  const pro = state.settings.license.valid;

  const suggestBtn = h('button', { className: 'btn', disabled: !pro, onclick: guard(async () => {
    suggestBtn.disabled = true;
    suggestBtn.textContent = 'Reading the transcript';
    try {
      const s = await api('POST', `/api/projects/${p.id}/suggest`, { notes: description.value });
      p.clips.forEach((clip, i) => { if (s.shortTitles[i]) clip.title = s.shortTitles[i]; });
      await patch({ clips: p.clips, meta: { title: s.title, description: s.description, tags: s.tags, overrides: { ...p.meta.overrides, instagram_video: { ...p.meta.overrides.instagram_video, description: s.instagramCaption }, instagram_reel: { ...p.meta.overrides.instagram_reel, description: s.instagramCaption } } } });
      drawProject();
      toast('Suggestions filled in. Edit anything you like.');
    } finally { suggestBtn.disabled = false; suggestBtn.textContent = 'Suggest from transcript'; }
  }) }, 'Suggest from transcript');

  const option = (key, choices) => h('select', { onchange: (e) => patch({ options: { [key]: e.target.value } }) }, Object.entries(choices).map(([v, label]) => h('option', { value: v, selected: p.options[key] === v }, label)));
  const toggle = (key, label) => h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: p.options[key], onchange: (e) => patch({ options: { [key]: e.target.checked } }) }), label);

  const targetRow = (id) => {
    const t = state.targets[id];
    const prof = state.profiles[t.profile];
    const scale = 18 / Math.max(prof.w, prof.h);
    const live = c[t.platform];
    const over = p.meta.overrides[id] ?? {};
    const setOver = (key) => (e) => { const overrides = { ...p.meta.overrides, [id]: { ...p.meta.overrides[id], [key]: e.target.value } }; patch({ meta: { overrides } }); };
    const box = h('div', { className: 'override', hidden: !(over.title || over.description) },
      t.kind === 'full' ? h('label', { className: 'field' }, h('span', {}, `Title on ${t.name}`), h('input', { type: 'text', value: over.title ?? '', placeholder: 'Same as above', onchange: setOver('title') })) : null,
      h('label', { className: 'field' }, h('span', {}, `Description on ${t.name}`), h('textarea', { rows: 3, value: over.description ?? '', placeholder: 'Same as above', onchange: setOver('description') })));
    const row = h('div', { className: `target${p.targets[id] ? ' on' : ''}` },
      h('span', { className: 'glyph', style: `width:${Math.round(prof.w * scale)}px;height:${Math.round(prof.h * scale)}px`, title: prof.label }),
      h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: p.targets[id], onchange: (e) => { row.classList.toggle('on', e.target.checked); patch({ targets: { [id]: e.target.checked } }); } }), t.name),
      live ? h('span', { className: 'muted mono' }, t.kind === 'clip' ? 'per clip' : 'full') : h('a', { className: 'muted', href: '#/accounts' }, 'Connect'),
      h('button', { className: 'btn quiet icon-only', title: 'Different text for this platform', 'aria-label': `Different text for ${t.name}`, html: icon('chevron'), onclick: () => { box.hidden = !box.hidden; } }));
    return [row, box];
  };

  const schedule = h('input', { type: 'datetime-local', min: localInput(Date.now()), 'aria-label': 'Post time' });
  const publishBtn = h('button', { className: 'btn primary grow' }, 'Post now');
  schedule.addEventListener('input', () => { publishBtn.textContent = schedule.value ? 'Schedule' : 'Post now'; });
  publishBtn.addEventListener('click', guard(async () => {
    const res = await api('POST', `/api/projects/${p.id}/publish`, { scheduledAt: schedule.value ? new Date(schedule.value).toISOString() : null });
    if (res.created.length) toast(`${res.created.length} post${res.created.length === 1 ? '' : 's'} ${schedule.value ? 'scheduled' : 'queued'}`);
    const notConnected = res.skipped.filter((s) => s.reason.includes('not connected'));
    if (!res.created.length) toast(notConnected.length ? 'Connect a platform under Accounts first. You can still render the files and upload them by hand.' : 'Everything here is already queued or posted', true);
    await pollProject(true);
  }));

  return h('aside', {},
    h('div', { className: 'card' },
      h('h2', {}, 'Details'),
      h('label', { className: 'field' }, h('span', {}, 'Title'), title),
      h('label', { className: 'field' }, h('span', {}, 'Description'), description),
      h('label', { className: 'field' }, h('span', {}, 'Tags, separated by commas'), tags),
      coverField(p),
      h('div', { className: 'row' }, suggestBtn, pro ? null : h('a', { className: 'pro', href: '#/settings', title: 'Part of Sixcut Pro' }, 'Pro'))),
    h('div', { className: 'card' },
      h('h2', {}, 'Format'),
      h('label', { className: 'field' }, h('span', {}, 'When the shape does not match'), option('reframe', { blur: 'Keep the whole picture, blur the edges', crop: 'Crop to fill the frame' })),
      h('label', { className: 'field' }, h('span', {}, 'Burned-in captions'), option('captions', { clips: 'On short clips', all: 'On everything', off: 'Off' })),
      toggle('normalize', 'Even out loudness'),
      toggle('trimSilence', 'Cut long silences')),
    h('div', { className: 'card' },
      h('h2', {}, 'Post to'),
      Object.keys(state.targets).map(targetRow),
      h('div', { className: 'sep' }),
      h('label', { className: 'field' }, h('span', {}, 'YouTube visibility'),
        h('select', { onchange: (e) => patch({ meta: { privacy: e.target.value } }) }, ['public', 'unlisted', 'private'].map((v) => h('option', { value: v, selected: p.meta.privacy === v }, v[0].toUpperCase() + v.slice(1))))),
      h('label', { className: 'field' }, h('span', {}, 'Post time, or leave empty for now'), schedule),
      h('div', { className: 'row' },
        h('button', { className: 'btn', onclick: guard(async () => { await api('POST', `/api/projects/${p.id}/render`); await pollProject(true); }) }, 'Render files'),
        publishBtn),
      h('p', { className: 'hint' }, 'Scheduled posts go out while Sixcut is running on this computer.')));
}

// Shade what YouTube, Facebook and Instagram draw over a vertical video, so you can see whether
// a face or on-screen text would end up behind their buttons.
let showCover = false;
function coverBands() {
  const edge = (name) => Math.max(...Object.values(state.covered).map((c) => c[name]));
  const band = (style, label) => h('div', { className: 'cover', style }, label ? h('span', {}, label) : null);
  return [
    band(`top:0;left:0;right:0;height:${(edge('top') / 1920) * 100}%`, 'Covered'),
    band(`bottom:0;left:0;right:0;height:${(edge('bottom') / 1920) * 100}%`, 'Covered: caption, buttons'),
    band(`top:${(edge('top') / 1920) * 100}%;bottom:${(edge('bottom') / 1920) * 100}%;left:0;width:${(edge('left') / 1080) * 100}%`),
    band(`top:${(edge('top') / 1920) * 100}%;bottom:${(edge('bottom') / 1920) * 100}%;right:0;width:${(edge('right') / 1080) * 100}%`),
  ];
}

function drawOutputs() {
  const p = project;
  // Full-length files first, then clips in timeline order.
  const order = (o) => (o.clipId === 'full' ? -1 : p.clips.findIndex((c) => c.id === o.clipId));
  const outs = Object.values(p.outputs).sort((x, y) => order(x) - order(y));
  const snapshot = JSON.stringify([showCover, outs.map((o) => [o.key, o.status, o.sig, o.error, o.stage, o.note]), p.posts.map((x) => [x.id, x.status, x.url, x.error, x.scheduledAt])]);
  if (snapshot !== stamp) {
    stamp = snapshot;
    const users = (o) => Object.entries(state.targets).filter(([id, t]) => p.targets[id] && t.profile === o.profile && (t.kind === 'full') === (o.clipId === 'full')).map(([, t]) => t.name).join(', ');
    $('#outputs').replaceChildren(outs.length ? h('div', { className: 'outputs' }, outs.map((o) => {
      const prof = state.profiles[o.profile];
      const clipNo = p.clips.findIndex((c) => c.id === o.clipId) + 1;
      const ratio = `${prof.w > prof.h ? 'width' : 'height'}:100%;aspect-ratio:${prof.w}/${prof.h}`;
      return h('div', { className: 'output' },
        h('div', { className: 'stage' }, o.status === 'done'
          ? h('div', { className: 'frame', style: ratio },
            h('video', { src: `/api/projects/${p.id}/output/${o.key}?v=${o.renderedAt}`, controls: true, preload: 'metadata' }),
            showCover && o.profile === 'vertical' ? coverBands() : null)
          : h('div', { className: 'ph', style: ratio }, o.status === 'error' ? 'Failed' : prof.label)),
        h('div', { className: 'name' }, h('span', {}, o.clipId === 'full' ? 'Full video' : `Clip ${clipNo}`), h('span', { className: 'mono muted' }, prof.label)),
        o.status === 'done' ? h('div', { className: 'mono muted' }, `${tc(o.duration)}  ·  ${size(o.bytes)}`) : null,
        o.status === 'done' && o.profile === 'vertical' && o.captions ? h('div', { className: 'status good', style: 'white-space:normal' }, 'Captions clear of the app buttons') : null,
        o.status === 'error' ? h('div', { className: 'error-text' }, o.error) : null,
        o.note ? h('div', { className: 'hint' }, o.note) : null,
        o.status === 'pending' ? h('div', { className: 'muted' }, 'Waiting to render') : null,
        o.status === 'rendering' ? [h('div', { className: 'muted', 'data-stage': o.key }, o.stage), h('div', { className: 'bar', style: 'margin-top:8px' }, h('i', { 'data-bar': o.key, style: `transform:scaleX(${o.progress})` }))] : null,
        h('div', { className: 'hint' }, users(o)),
        o.status === 'done' && o.profile === 'vertical' ? h('button', { className: 'btn block', style: 'margin-top:8px', onclick: guard(() => appPreview(p, o)) }, 'See it in the app') : null);
    })) : h('p', { className: 'muted' }, 'Nothing rendered yet. Choose where to post, then render.'));
    $('#posts').replaceChildren(p.posts.length ? postsTable(p.posts, false) : h('p', { className: 'muted' }, 'Nothing queued for this video yet.'));
  }
  for (const o of outs) {
    const bar = $(`[data-bar="${o.key}"]`);
    if (bar) bar.style.transform = `scaleX(${o.progress})`;
  }
  for (const post of p.posts) {
    const bar = $(`[data-bar="${post.id}"]`);
    if (bar) bar.style.transform = `scaleX(${post.progress})`;
  }
}

async function pollProject(force) {
  const id = project.id;
  const fresh = await api('GET', `/api/projects/${id}`);
  if (project?.id !== id) return; // the person moved to another page while this loaded
  const becameReady = project.status !== fresh.status;
  // Keep what the user is editing; take only what the engine changes.
  if (becameReady) { project = fresh; drawProject(); return; }
  project.outputs = fresh.outputs;
  project.posts = fresh.posts;
  if (force) stamp = '';
  if (project.status === 'ready') drawOutputs();
}

// --- transcript: cut clips by reading instead of scrubbing ---
function transcriptCard(p, video, addClip) {
  const body = h('div', { className: 'transcript', tabIndex: 0, 'aria-label': 'Transcript' }, h('span', { className: 'muted' }, 'Loading the transcript'));
  const bar = h('div', { className: 'row', style: 'min-height:32px;margin-bottom:8px' }, h('span', { className: 'dim' }, 'Click a line to jump there. Drag across the words you want, then make them a clip.'));
  let words = [];
  const spanOf = (node) => (node?.nodeType === 3 ? node.parentElement : node)?.closest?.('span[data-i]');
  body.addEventListener('click', (e) => { const s = spanOf(e.target); if (s && getSelection().isCollapsed) video.currentTime = words[s.dataset.i].s; });
  document.addEventListener('selectionchange', function onSelect() {
    if (!body.isConnected) return document.removeEventListener('selectionchange', onSelect);
    const sel = getSelection();
    const a = spanOf(sel.anchorNode);
    const b = spanOf(sel.focusNode);
    if (sel.isCollapsed || !a || !b || !body.contains(a) || !body.contains(b)) return;
    const [i, j] = [Number(a.dataset.i), Number(b.dataset.i)].sort((x, y) => x - y);
    const start = words[i].s;
    const end = words[j].e;
    bar.replaceChildren(
      h('span', { className: 'mono' }, `${tc(start)} to ${tc(end)}  ·  ${tc(end - start)}`),
      h('button', { className: 'btn primary', onclick: () => { addClip(start, end); getSelection().removeAllRanges(); bar.replaceChildren(h('span', { className: 'dim' }, 'Clip added')); } }, 'Make this a clip'));
  });
  const paint = () => {
    for (const s of body.querySelectorAll('span[data-i]')) {
      const w = words[s.dataset.i];
      s.classList.toggle('in-clip', p.clips.some((c) => w.e > c.start && w.s < c.end));
    }
  };
  let last = null;
  video.addEventListener('timeupdate', () => {
    const i = words.findIndex((w) => video.currentTime >= w.s && video.currentTime < w.e);
    if (i < 0 || i === last) return;
    body.querySelector('.now')?.classList.remove('now');
    body.querySelector(`span[data-i="${i}"]`)?.classList.add('now');
    last = i;
  });
  api('GET', `/api/projects/${p.id}/transcript`).then((list) => {
    words = list;
    body.replaceChildren(...(words.length
      ? words.flatMap((w, i) => [h('span', { 'data-i': i }, w.t), ' '])
      : [h('span', { className: 'muted' }, 'No speech was found in this video, or captions are unavailable on this computer.')]));
    paint();
  }).catch(() => {});
  return { card: h('div', { className: 'card' }, h('div', { className: 'card-head' }, h('h2', {}, 'Transcript')), bar, body), paint };
}

// --- in-app preview: the clip with each app's own text and buttons drawn where they sit ---
const APPS = {
  youtube_short: { tab: 'YouTube Shorts', platform: 'youtube', lines: 2 },
  instagram_reel: { tab: 'Instagram Reels', platform: 'instagram', lines: 1 },
  facebook_reel: { tab: 'Facebook Reels', platform: 'facebook', lines: 2 },
};
async function appPreview(p, o) {
  const texts = await api('GET', `/api/projects/${p.id}/text?clip=${encodeURIComponent(o.clipId)}`);
  const close = () => $('#modal').replaceChildren();
  const who = { youtube: state.settings.google.channel?.title, instagram: state.settings.meta.pages.find((x) => x.id === state.settings.meta.pageId)?.ig?.username, facebook: state.settings.meta.pages.find((x) => x.id === state.settings.meta.pageId)?.name };
  const show = (target) => {
    const app = APPS[target];
    const c = state.covered[app.platform];
    const t = texts[target];
    const words = t.title ?? t.caption ?? '';
    const more = t.description ?? '';
    const pct = (n, of) => `${(n / of) * 100}%`;
    showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
      h('div', { className: 'dialog', style: 'width:420px', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Preview in the app' },
        h('header', {},
          h('div', { className: 'row' }, h('h2', { className: 'grow' }, 'How it will look in the app'),
            h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close })),
          h('div', { className: 'row' }, Object.entries(APPS).map(([id, a]) => h('button', { className: `btn ${id === target ? '' : 'quiet'}`, onclick: () => show(id) }, a.tab)))),
        h('div', { className: 'phone-wrap' },
          h('div', { className: 'phone' },
            h('video', { src: `/api/projects/${p.id}/output/${o.key}?v=${o.renderedAt}`, autoplay: true, muted: true, loop: true, playsInline: true }),
            h('div', { className: 'app-top', style: `height:${pct(c.top, 1920)}` }),
            h('div', { className: 'app-side', style: `top:${pct(c.top, 1920)};bottom:${pct(c.bottom, 1920)};width:${pct(c.right, 1080)}` },
              ['Like', 'Comment', 'Share', 'More'].map((label) => h('div', { className: 'app-btn' }, h('i', {}), label))),
            h('div', { className: 'app-bottom', style: `height:${pct(c.bottom, 1920)}` },
              h('div', { className: 'app-who' }, h('i', {}), who[app.platform] || 'Your channel'),
              h('div', { className: 'app-text', style: `-webkit-line-clamp:${app.lines}` }, words),
              more ? h('div', { className: 'app-text muted', style: '-webkit-line-clamp:1' }, more) : null))),
        h('footer', {}, h('p', { className: 'hint' }, 'The shaded areas are where this app draws its own text and buttons, so anything under them is hard to see. Positions are close, not pixel exact, and the apps change them from time to time.')))));
  };
  show('youtube_short');
}

// --- schedule: a calendar of what goes out and when ---
let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let scheduleStamp = '';
const postTime = (x) => x.publishedAt ?? x.scheduledAt ?? x.createdAt;
const hhmm = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function postTone(x) {
  if (x.status === 'failed') return 'bad';
  if (x.status === 'uploading') return 'busy';
  if (x.status === 'published') return !x.check || x.check.state === 'live' ? 'live' : 'busy';
  return 'sched';
}

function scheduleView(force) {
  const items = state.posts.filter((x) => x.status !== 'canceled'); // canceled posts stay in the Queue list, not on the calendar
  const snapshot = JSON.stringify([calMonth.getTime(), items.map((x) => [x.id, x.status, postTime(x), x.check?.state])]);
  if (!force && snapshot === scheduleStamp && $('.cal')) return;
  scheduleStamp = snapshot;

  const today = new Date();
  const start = new Date(calMonth);
  start.setDate(1 - ((calMonth.getDay() + 6) % 7)); // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const byDay = (d) => items.filter((x) => sameDay(new Date(postTime(x)), d)).sort((a, b) => postTime(a) - postTime(b));
  const chip = (x) => h('button', { className: `cpost ${postTone(x)}`, title: `${x.targetName}: ${x.title}`, onclick: () => postDialog(x) },
    mark(x.platform, 'xs'), h('span', {}, hhmm(postTime(x))), h('span', { className: 'cl' }, x.targetName.replace(/^(YouTube|Facebook|Instagram) /, '').replace(/^./, (c) => c.toUpperCase())));

  const next = items.filter((x) => x.status === 'queued' && x.scheduledAt > Date.now()).sort((a, b) => a.scheduledAt - b.scheduledAt)[0];
  setAction(
    h('div', { className: 'count' }, next ? `Next post ${new Date(next.scheduledAt).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Nothing is scheduled',
      h('small', {}, next ? `${postName(next)}. Sixcut has to be running then, and the computer awake, because it posts from this computer.` : 'Scheduled posts go out from this computer, so Sixcut has to be running at that time.')),
    h('div', { className: 'end' }, goButton('Schedule a video', { href: '#/' })));
  const step = (n) => () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + n, 1); scheduleView(true); };
  view.replaceChildren(
    h('div', { className: 'page-head' }, h('h1', {}, 'Schedule'),
      h('div', { className: 'row' },
        h('button', { className: 'btn icon-only', 'aria-label': 'Previous month', html: icon('back'), onclick: step(-1) }),
        h('strong', { className: 'cal-month' }, calMonth.toLocaleDateString([], { month: 'long', year: 'numeric' })),
        h('button', { className: 'btn icon-only', 'aria-label': 'Next month', html: icon('chevron'), onclick: step(1) }),
        h('button', { className: 'btn', onclick: () => { calMonth = new Date(today.getFullYear(), today.getMonth(), 1); scheduleView(true); } }, 'Today'))),
    h('p', { className: 'lede' }, 'To schedule a post, press Later on the Post screen. Click a post here to move it, send it now or cancel it.'),
    h('div', { className: 'cal' },
      h('div', { className: 'cal-head' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div', {}, d))),
      h('div', { className: 'cal-grid' }, days.map((d) => {
        const list = byDay(d);
        return h('div', { className: `cell${d.getMonth() !== calMonth.getMonth() ? ' out' : ''}${sameDay(d, today) ? ' today' : ''}` },
          h('div', { className: 'dnum' }, String(d.getDate())),
          list.slice(0, 3).map(chip),
          list.length > 3 ? h('button', { className: 'more', onclick: () => dayDialog(d, list) }, `${list.length - 3} more`) : null);
      }))));
}

function dayDialog(day, list) {
  const close = () => $('#modal').replaceChildren();
  showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
    h('div', { className: 'dialog small', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Posts on this day' },
      h('header', {}, h('div', { className: 'row' }, h('h2', { className: 'grow' }, day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })),
        h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close }))),
      h('div', { className: 'list' }, list.map((x) => h('button', { className: 'pick', onclick: () => postDialog(x) },
        mark(x.platform, 'sm'), h('span', {}, `${hhmm(postTime(x))}  ${x.targetName}`)))))));
}

function postDialog(post) {
  const close = () => $('#modal').replaceChildren();
  const editable = ['queued', 'failed', 'canceled'].includes(post.status);
  const t = postTime(post);
  const at = h('input', { type: 'datetime-local', value: localInput(t), 'aria-label': 'New date and time' });
  const done = async (msg) => { close(); toast(msg); await refresh(); scheduleView(true); };
  const [tone, text] = POST_STATUS[post.status];
  showModal(h('div', { className: 'overlay', onclick: (e) => { if (e.target.classList.contains('overlay')) close(); } },
    h('div', { className: 'dialog small', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Post details' },
      h('header', {}, h('div', { className: 'row' }, mark(post.platform, 'sm'), h('h2', { className: 'grow' }, post.targetName),
        h('button', { className: 'btn quiet icon-only', 'aria-label': 'Close', html: icon('x'), onclick: close })),
        h('p', { className: 'dim', style: 'margin-top:8px' }, post.title || post.projectName)),
      h('div', { style: 'padding:16px 20px' },
        h('span', { className: `status ${tone}` }, post.check?.text || (post.status === 'queued' && post.scheduledAt ? 'Scheduled' : text)),
        post.error ? h('p', { className: 'error-text', style: 'margin-top:8px' }, post.error) : null,
        editable ? h('label', { className: 'field', style: 'margin-top:16px' }, h('span', {}, 'Goes out at'), at) : h('p', { className: 'dim', style: 'margin-top:8px' }, new Date(t).toLocaleString())),
      h('footer', { className: 'row wrap' },
        editable ? h('button', { className: 'btn primary', onclick: guard(async () => {
          if (!at.value) throw new Error('Pick a date and time.');
          await api('POST', `/api/posts/${post.id}/reschedule`, { scheduledAt: new Date(at.value).toISOString() });
          await done('Time changed');
        }) }, 'Save time') : null,
        editable ? h('button', { className: 'btn', onclick: guard(async () => { await api('POST', `/api/posts/${post.id}/reschedule`, { scheduledAt: null }); await done('Posting now'); }) }, 'Post now') : null,
        post.status === 'queued' ? h('button', { className: 'btn', onclick: guard(async () => { await api('POST', `/api/posts/${post.id}/cancel`); await done('Canceled'); }) }, 'Cancel post') : null,
        post.url ? h('a', { className: 'btn', href: post.url, target: '_blank', rel: 'noopener', html: icon('open') }, 'View') : null))));
}

// --- queue ---
const POST_STATUS = { queued: ['busy', 'Queued'], uploading: ['busy', 'Uploading'], published: ['good', 'Live'], failed: ['bad', 'Failed'], canceled: ['', 'Canceled'] };

/** Live is only said once the platform itself has confirmed the post. */
const isLive = (post) => post.status === 'published' && (!post.check || post.check.state === 'live');
const postName = (post) => post.targetName + (post.clipNo && post.clipCount > 1 ? `, clip ${post.clipNo}` : '');

function postsTable(posts, withVideo) {
  const act = (label, method, url, ask, cls = 'btn quiet') => h('button', { className: cls, onclick: guard(async () => { if (ask && !confirm(ask)) return; await api(method, url); stamp = ''; await refresh(); project ? await pollProject(true) : queueView(); }) }, label);
  return h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Where'), withVideo ? h('th', {}, 'Video') : null, withVideo ? h('th', {}, 'When') : null, h('th', {}, 'Status'), h('th', {}))),
    h('tbody', {}, posts.map((post) => {
      let [tone, text] = POST_STATUS[post.status];
      if (post.status === 'queued' && post.scheduledAt) text = 'Scheduled';
      if (post.status === 'published' && !isLive(post)) [tone, text] = post.check?.done ? ['', 'Not confirmed'] : ['busy', 'Checking'];
      const time = post.publishedAt ?? post.scheduledAt;
      const said = post.check?.text || post.note;
      const detail = [post.error ? h('div', { className: 'error-text', style: 'white-space:normal' }, post.error) : null,
        said && !isLive(post) ? h('div', { className: 'hint' }, said) : null,
        post.status === 'uploading' ? h('div', { className: 'bar', style: 'margin-top:4px' }, h('i', { 'data-bar': post.id, style: `transform:scaleX(${post.progress})` })) : null];
      return h('tr', {},
        h('td', { className: withVideo ? 'tight' : '' }, h('div', { className: 'row' }, mark(post.platform, 'sm'), h('strong', {}, postName(post))), withVideo ? null : [h('div', { className: 'hint' }, [post.title, time ? `, ${when(time)}` : ''].join('')), detail]),
        withVideo ? h('td', {}, h('a', { href: `#/video/${post.projectId}` }, post.title || post.projectName), detail) : null,
        withVideo ? h('td', { className: 'tight dim' }, time ? when(time) : post.status === 'queued' ? 'Now' : '') : null,
        h('td', { className: 'tight' }, h('span', { className: `status ${tone}` }, text)),
        h('td', { className: 'tight' }, h('div', { className: 'row' },
          post.url ? h('a', { className: 'btn quiet', href: post.url, target: '_blank', rel: 'noopener', html: icon('open') }, 'View') : null,
          post.status === 'failed' || post.status === 'canceled' ? act('Retry', 'POST', `/api/posts/${post.id}/retry`, null, 'btn sm') : null,
          post.status === 'queued' ? act('Cancel', 'POST', `/api/posts/${post.id}/cancel`) : null,
          post.status !== 'uploading' && post.status !== 'queued' ? act('Clear', 'DELETE', `/api/posts/${post.id}`, post.status === 'published' ? 'Clear this from the list? Sixcut will forget it was posted, so pressing Post again would post it a second time.' : null) : null)));
    })));
}

let queueFilter = 'all';
function queueView() {
  const snapshot = JSON.stringify([queueFilter, state.posts]);
  if (snapshot === stamp) return;
  stamp = snapshot;
  const groups = {
    all: ['All', () => true],
    waiting: ['Waiting', (p) => p.status === 'queued' || p.status === 'uploading' || (p.status === 'published' && !isLive(p))],
    failed: ['Did not go out', (p) => p.status === 'failed'],
    live: ['Live', isLive],
  };
  const count = (key) => state.posts.filter(groups[key][1]).length;
  const shown = state.posts.filter(groups[queueFilter][1]);
  const focusOn = document.activeElement?.dataset?.filter;
  view.replaceChildren(
    h('div', { className: 'page-head' }, h('h1', {}, 'Queue'),
      state.posts.length ? h('div', { className: 'seg', role: 'group', 'aria-label': 'Show' }, Object.entries(groups).map(([key, [name]]) =>
        h('button', { type: 'button', 'data-filter': key, 'aria-pressed': String(queueFilter === key), onclick: () => { queueFilter = key; queueView(); } }, `${name} ${count(key)}`))) : null),
    !state.posts.length ? h('p', { className: 'lede' }, 'Nothing here yet. Every post you make shows up in this list with its time, its status and its link.')
      : shown.length ? h('div', { className: 'table-card' }, postsTable(shown, true))
        : h('p', { className: 'lede' }, queueFilter === 'failed' ? 'Nothing failed. Every post either went out or is waiting its turn.' : 'Nothing in this group right now.'));
  if (focusOn) $(`[data-filter="${focusOn}"]`)?.focus();
}

// --- accounts: connect YouTube, Facebook and Instagram ---
const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast(`Select and copy this: ${text}`); }
};
const openLink = (href, label) => h('a', { className: 'btn', href, target: '_blank', rel: 'noopener', html: icon('open') }, label);
const copyChip = (text) => h('div', { className: 'chip' }, h('code', {}, text), h('button', { className: 'btn quiet', onclick: () => copyText(text) }, 'Copy'));
/** Numbered steps. Each is a title, one plain sentence, and the one thing to press. */
const stepList = (steps) => h('ol', { className: 'how-steps' }, steps.map(([title, detail, action]) =>
  h('li', {}, h('div', { className: 'how-title' }, title), detail ? h('p', { className: 'dim' }, detail) : null, action ?? null)));

const MARKS = {
  youtube: '<path d="M9 7l8 5-8 5z" fill="currentColor" stroke="none"/>',
  facebook: '<path d="M13.6 21v-7.3h2.5l.4-3h-2.900V8.800c0-.9.3-1.500 1.600-1.500h1.500V4.700c-.3 0-1.200-.1-2.300-.1-2.300 0-3.800 1.400-3.800 3.900v2.200H8.100v3h2.500V21z" fill="currentColor" stroke="none"/>',
  instagram: '<rect x="4.500" y="4.500" width="15" height="15" rx="4.500"/><circle cx="12" cy="12" r="3.400"/><circle cx="16.400" cy="7.600" r=".9" fill="currentColor" stroke="none"/>',
};
const mark = (id, size = '') => h('span', { className: `sq ${size}`, title: PLATFORMS[id], html: `<svg viewBox="0 0 24 24" aria-hidden="true">${MARKS[id]}</svg>` });

/** Steps stay folded until asked for, so the page opens calm instead of as three long lists. */
function collapsible(label, content) {
  content.hidden = true;
  const toggle = h('button', { className: 'btn primary big', 'aria-expanded': 'false', onclick: () => {
    content.hidden = !content.hidden;
    toggle.setAttribute('aria-expanded', String(!content.hidden));
    toggle.textContent = content.hidden ? label : 'Hide the steps';
  } }, label);
  return h('div', { className: 'account-body' }, toggle, content);
}

const ACCOUNT_KIND = { youtube: 'YouTube channel', facebook: 'Facebook Page', instagram: 'Instagram account' };
function accountCard(id, name, status, tone, actions, body) {
  const on = tone === 'good' && status.startsWith('Connected');
  const who = status.replace(/^Connected( as|:)?\s*/, '');
  return h('section', { className: 'account' },
    h('div', { className: 'gate' }, mark(id, 'lg'),
      h('div', { className: 'gate-name' }, h('h2', {}, name), h('span', { className: `status ${tone}` }, on ? 'Connected' : status)),
      arrow(),
      h('div', { className: 'tiles' }, h('div', { className: `tile${on ? '' : ' off'}`, 'data-state': on ? 'live' : '' },
        h('b', {}, on ? who || name : 'Not connected yet'), h('span', {}, ACCOUNT_KIND[id]), on ? tick() : null))),
    actions ? h('div', { className: 'row wrap account-actions' }, actions) : null,
    body);
}

// While someone is signing in, in their own browser, the card for that platform waits here.
const waiting = {};
let waitTimer = null;
const isLinked = (platform) => (platform === 'youtube' ? state.settings.google.connected : state.settings.meta.connected);

async function startSignIn(platform, body) {
  if (body) await api('PATCH', '/api/settings', body);
  const { address, opened } = await api('POST', `/api/connect/${platform}`);
  if (!opened) window.open(address, '_blank', 'noopener');
  waiting[platform] = address;
  await refresh();
  accountsView();
}

/** While a sign-in is open in the browser, look every moment or two for it to finish. */
function watchSignIn() {
  if (waitTimer) return;
  waitTimer = setInterval(async () => {
    if (!location.hash.startsWith('#/accounts') || !Object.keys(waiting).length) { clearInterval(waitTimer); waitTimer = null; return; }
    try { await refresh(); } catch { return; }
    let changed = false;
    for (const p of Object.keys(waiting)) {
      if (!isLinked(p) && !state.settings.authError[p]) continue;
      if (isLinked(p)) toast(p === 'youtube' ? 'YouTube is connected' : 'Facebook is connected');
      delete waiting[p];
      changed = true;
    }
    if (changed) accountsView();
  }, 1500);
}

/** What the sign-in grants and what Sixcut never does, shown before the button, not after. */
const permissions = (can, never) => h('div', { className: 'perms' },
  h('div', {}, h('div', { className: 'perm-h' }, 'Sixcut asks to'), h('ul', { className: 'can' }, can.map((t) => h('li', { html: icon('check') }, t)))),
  h('div', {}, h('div', { className: 'perm-h' }, 'It never'), h('ul', { className: 'never' }, never.map((t) => h('li', { html: icon('x') }, t)))));
const ASKS = {
  youtube: [['Upload videos to your channel', 'See your channel\'s name'], ['Sees your Google password', 'Deletes or changes videos you already have', 'Reads Gmail, Drive or anything else']],
  meta: [['See which Pages you manage', 'Publish videos and Reels to the Page you pick', 'Find the Instagram account linked to it, and publish there'], ['Sees your Facebook password', 'Reads your messages or friends list', 'Posts anything you did not ask it to']],
};
const SITE = { youtube: 'google.com', meta: 'facebook.com' };
const REVOKE = { youtube: ['https://myaccount.google.com/connections', 'Remove access at Google'], meta: ['https://www.facebook.com/settings/?tab=business_tools', 'Remove access at Facebook'] };

async function accountsView() {
  const s = state.settings;
  // A sign-in that already finished (or failed) while the person was on another page is settled here.
  for (const p of Object.keys(waiting)) if (isLinked(p) || s.authError[p]) delete waiting[p];
  if (Object.keys(waiting).length) watchSignIn();
  const again = async () => { await refresh(); accountsView(); };
  const page = s.meta.pages.find((p) => p.id === s.meta.pageId);
  const disconnect = (platform) => h('button', { className: 'btn', onclick: guard(async () => {
    if (!confirm('Disconnect? Sixcut forgets this sign-in on this computer. Posts already published stay where they are.')) return;
    await api('POST', `/api/disconnect/${platform === 'youtube' ? 'youtube' : 'meta'}`);
    await again();
  }) }, 'Disconnect');
  const revoke = (platform) => h('a', { className: 'btn quiet', href: REVOKE[platform][0], target: '_blank', rel: 'noopener', html: icon('open') }, REVOKE[platform][1]);
  const connectBtn = (label, platform, body) => h('button', { className: 'btn primary big', onclick: guard(() => startSignIn(platform, body?.())) }, label);
  const own = (summary, content) => h('details', { className: 'how' }, h('summary', {}, summary), h('div', { className: 'how-body' }, content));
  const secretField = (has) => h('input', { type: 'password', placeholder: has ? 'Saved. Type to replace' : '', autocomplete: 'off' });
  // The part every "not connected" card shares: what is asked, where you sign in, then the button.
  const offer = (platform, label, extra) => h('div', { className: 'account-body' },
    permissions(...ASKS[platform]),
    h('p', { className: 'signin-note', html: icon('lock') }, `You sign in on ${SITE[platform]}, in your own browser. Check the address bar there before you type anything. You can remove Sixcut's access at any time, here or at ${SITE[platform]}.`),
    connectBtn(label, platform), extra ?? null);
  const pending = (platform, name) => h('div', { className: 'account-body' },
    h('span', { className: 'status busy' }, `Waiting for you to finish signing in to ${name} in your browser`),
    h('div', { className: 'row wrap' },
      h('button', { className: 'btn', onclick: () => openOutside(waiting[platform]) }, 'Open the sign-in page again'),
      h('button', { className: 'btn quiet', onclick: () => { delete waiting[platform]; accountsView(); } }, 'Cancel')));
  const problem = (platform) => (s.authError[platform] ? h('div', { className: 'note bad' }, h('p', {}, `The last sign-in did not finish: ${s.authError[platform]}`)) : null);

  // ---- YouTube ----
  const gId = h('input', { type: 'text', value: s.google.clientId, autocomplete: 'off', 'aria-label': 'Client ID' });
  const gSecret = secretField(s.google.hasSecret);
  const gBody = () => ({ google: { clientId: gId.value.trim(), ...(gSecret.value && { clientSecret: gSecret.value.trim() }) } });
  const pasted = h('div', {});
  const readKeyFile = guard(async (file) => {
    let key;
    try { const j = JSON.parse(await file.text()); key = j.installed ?? j.web; } catch { /* handled below */ }
    if (!key?.client_id) throw new Error('That does not look like the key file from Google. It is a .json file that starts with "client_secret".');
    const body = { google: { clientId: key.client_id, clientSecret: key.client_secret ?? '' } };
    if (key.redirect_uris) {
      // A Web-type key only accepts the addresses listed on it, so Sixcut's must be added first.
      await api('PATCH', '/api/settings', body);
      pasted.replaceChildren(h('div', { className: 'note' },
        h('p', {}, 'This key is the "Web application" type. Add this address to its Authorised redirect URIs in Google Cloud, then press Connect.'),
        copyChip(`${location.origin}/oauth/google/callback`), connectBtn('Connect YouTube', 'youtube')));
      return;
    }
    await startSignIn('youtube', body);
  });
  const drop = h('label', { className: 'dropzone' },
    h('input', { type: 'file', accept: '.json,application/json', onchange: (e) => e.target.files[0] && readKeyFile(e.target.files[0]) }),
    h('strong', {}, 'Drop the downloaded .json file here'), h('span', { className: 'dim' }, 'or click to choose it. Sixcut reads it and opens Google\'s sign-in.'));
  for (const type of ['dragover', 'dragenter']) drop.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); document.body.classList.remove('dragging'); if (e.dataTransfer.files[0]) readKeyFile(e.dataTransfer.files[0]); });
  const youtubeSetup = h('div', { className: 'how-body' },
    h('p', { className: 'dim' }, 'One time, about 10 minutes, free. Google asks each person to create their own key, so nobody else can post to their channel.'),
    stepList([
      ['Create a Google project', 'Name it anything, for example Sixcut.', openLink('https://console.cloud.google.com/projectcreate', 'Open Google Cloud')],
      ['Turn on the YouTube API', 'Press the blue Enable button.', openLink('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'Open the YouTube API page')],
      ['Set up the sign-in screen', 'Choose External. Enter the name Sixcut and your email. Add your own Google email as a test user.', openLink('https://console.cloud.google.com/apis/credentials/consent', 'Open the sign-in screen')],
      ['Create a Desktop app key', 'Choose Create credentials, then OAuth client ID, then Application type: Desktop app. After it is created, press Download JSON.', openLink('https://console.cloud.google.com/apis/credentials/oauthclient', 'Create the key')],
      ['Give Sixcut the file', null, drop],
    ]),
    pasted,
    h('details', { className: 'how' }, h('summary', {}, 'Enter the ID and secret by hand instead'),
      h('div', { className: 'how-body' },
        h('div', { className: 'two' }, h('label', { className: 'field' }, h('span', {}, 'Client ID'), gId), h('label', { className: 'field' }, h('span', {}, 'Client secret'), gSecret)),
        h('button', { className: 'btn primary', onclick: guard(() => startSignIn('youtube', gBody())) }, 'Connect YouTube'))));
  const youtube = s.google.connected
    ? accountCard('youtube', 'YouTube', `Connected${s.google.channel ? ` as ${s.google.channel.title}` : ''}`, 'good', [revoke('youtube'), disconnect('youtube')],
      h('p', { className: 'dim' }, 'Sixcut can upload videos to this channel and see its name. Nothing else.'))
    : waiting.youtube ? accountCard('youtube', 'YouTube', 'Signing in', 'busy', null, pending('youtube', 'Google'))
      // A key that is already saved (shipped with the build, or the person's own) needs only the button.
      : s.google.oneClick || (s.google.clientId && s.google.hasSecret)
        ? accountCard('youtube', 'YouTube', 'Not connected', '', null, h('div', {}, problem('youtube'), offer('youtube', 'Connect YouTube', own(s.google.clientId ? 'Use a different Google key' : 'Use my own Google key instead', youtubeSetup))))
        : accountCard('youtube', 'YouTube', 'Needs a one-time setup', '', null, h('div', {}, problem('youtube'),
          h('div', { className: 'account-body' }, permissions(...ASKS.youtube)), collapsible('Set up YouTube', youtubeSetup)));

  // ---- Facebook and Instagram share one sign-in ----
  const mId = h('input', { type: 'text', value: s.meta.appId, autocomplete: 'off', 'aria-label': 'App ID' });
  const mSecret = secretField(s.meta.hasSecret);
  const mBody = () => ({ meta: { appId: mId.value.trim(), ...(mSecret.value && { appSecret: mSecret.value.trim() }) } });
  const metaSetup = h('div', { className: 'how-body' },
    h('p', { className: 'dim' }, 'One time, about 15 minutes, free. You need a Facebook Page. For Instagram you also need a Business or Creator account linked to that Page.'),
    stepList([
      ['Create a Meta app', 'Choose the option for managing a Page, and Instagram if it is offered. Name it Sixcut.', openLink('https://developers.facebook.com/apps/creation/', 'Open Meta for Developers')],
      ['Add Facebook Login', 'In your app, add the Facebook Login for Business product.', null],
      ['Allow Sixcut\'s sign-in address', 'Under Facebook Login settings, paste this into Valid OAuth Redirect URIs and save.', copyChip(`${location.origin}/oauth/meta/callback`)],
      ['Copy the App ID and App secret', 'Both are on the app\'s Basic settings page.', openLink('https://developers.facebook.com/apps/', 'Open my apps')],
    ]),
    h('div', { className: 'two' }, h('label', { className: 'field' }, h('span', {}, 'App ID'), mId), h('label', { className: 'field' }, h('span', {}, 'App secret'), mSecret)),
    h('button', { className: 'btn primary', onclick: guard(() => startSignIn('meta', mBody())) }, 'Connect Facebook and Instagram'));
  const metaOn = s.meta.connected;
  const expiry = metaOn && s.meta.expiresAt ? ` Facebook asks you to sign in again about every 60 days; this sign-in lasts until ${new Date(s.meta.expiresAt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}.` : '';
  const ending = metaOn && s.meta.daysLeft !== null && s.meta.daysLeft <= 7
    ? h('div', { className: 'note' }, h('p', {}, `This sign-in ends ${s.meta.daysLeft <= 0 ? 'today' : `in ${plural(s.meta.daysLeft, 'day')}`}. Sign in again now and nothing scheduled is missed.`), h('button', { className: 'btn primary', onclick: guard(() => startSignIn('meta')) }, 'Sign in to Facebook again')) : null;
  const lapsed = !metaOn && s.meta.daysLeft !== null && s.meta.daysLeft < 0
    ? h('div', { className: 'note bad' }, h('p', {}, 'The Facebook sign-in has ended, as it does about every 60 days. Sign in again to keep posting to Facebook and Instagram.')) : null;
  const pageSelect = s.meta.pages.length > 1 ? h('label', { className: 'field', style: 'max-width:420px;margin-top:12px' }, h('span', {}, 'Post to this Page'),
    h('select', { onchange: guard(async (e) => { await api('PATCH', '/api/settings', { meta: { pageId: e.target.value } }); await again(); }) },
      s.meta.pages.map((p) => h('option', { value: p.id, selected: p.id === s.meta.pageId }, p.ig ? `${p.name}, Instagram @${p.ig.username}` : p.name)))) : null;

  const facebook = metaOn
    ? accountCard('facebook', 'Facebook', `Connected${page ? `: ${page.name}` : ''}`, 'good', [revoke('meta'), disconnect('meta')],
      h('div', {}, ending, h('p', { className: 'dim' }, `Sixcut can publish videos and Reels to this Page.${expiry}`), pageSelect))
    : waiting.meta ? accountCard('facebook', 'Facebook', 'Signing in', 'busy', null, pending('meta', 'Facebook'))
      : s.meta.oneClick || (s.meta.appId && s.meta.hasSecret)
        ? accountCard('facebook', 'Facebook', 'Not connected', '', null, h('div', {}, lapsed, problem('meta'), offer('meta', 'Connect Facebook and Instagram', own(s.meta.appId ? 'Use a different Meta app' : 'Use my own Meta app instead', metaSetup))))
        : accountCard('facebook', 'Facebook', 'Needs a one-time setup', '', null, h('div', {}, problem('meta'),
          h('div', { className: 'account-body' }, permissions(...ASKS.meta)), collapsible('Set up Facebook and Instagram', metaSetup)));

  const recheck = h('button', { className: 'btn', onclick: guard(async () => { await api('POST', '/api/meta/refresh'); await again(); }) }, 'Check again');
  const instagram = !metaOn
    ? accountCard('instagram', 'Instagram', 'Connects together with Facebook', '', null,
      h('p', { className: 'dim' }, 'Instagram posts go through your Facebook Page, so there is no separate sign-in and Sixcut never sees an Instagram password. Connect Facebook above and Sixcut finds the linked Instagram account.'))
    : page?.ig
      ? accountCard('instagram', 'Instagram', `Connected: @${page.ig.username}`, 'good', null,
        h('p', { className: 'dim' }, 'Sixcut can publish Reels and videos to this account, through your Facebook Page.'))
      : accountCard('instagram', 'Instagram', 'One more step', 'bad', recheck, stepList([
        ['Use a Business or Creator account', 'In the Instagram app, open Settings and switch your account to a professional account. Creator is fine and free.', null],
        ['Link it to your Facebook Page', `Instagram then asks which Facebook Page to connect. Choose ${page ? `"${page.name}"` : 'the Page you connected here'}.`, null],
        ['Come back and press Check again', null, null],
      ]));

  view.replaceChildren(
    h('div', { className: 'page-head' }, h('h1', {}, 'Accounts')),
    h('p', { className: 'lede' }, 'Connect once. The sign-in is kept in a folder on this computer and is used only to post what you choose.'),
    h('div', { className: 'stack' }, youtube, facebook, instagram),
    h('p', { className: 'hint', style: 'margin-top:16px' }, 'Posting to YouTube has been tested on a real channel. Posting to Facebook and Instagram follows Meta\'s documented steps but has not yet been tested against live accounts in this version. If a post fails, the reason is shown next to it.'));
}

// --- privacy: what leaves this computer ---
async function privacyView() {
  const { log, dataDir } = await api('GET', '/api/privacy');
  const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : n ? `${n} B` : 'a few bytes');
  const days = [...new Set(log.map((r) => r.day))].sort((x, y) => y - x);
  const fact = (title, text) => h('div', { className: 'fact' }, h('b', {}, title), h('p', { className: 'dim' }, text));
  view.replaceChildren(
    h('div', { className: 'page-head' }, h('h1', {}, 'Privacy')),
    h('p', { className: 'lede' }, 'Sixcut runs on this computer. There is no Sixcut account, no Sixcut server and no tracking. Do not take our word for it: below is every connection the program has made, so you can check.'),
    h('div', { className: 'facts' },
      fact('Your videos', 'Go straight from this computer to the platforms you post to, and nowhere else.'),
      h('div', { className: 'fact' }, h('b', {}, 'Your library and sign-ins'), h('p', { className: 'dim' }, 'Kept in ', h('code', {}, dataDir), ' and never uploaded.'),
        h('button', { className: 'btn', style: 'margin-top:12px', onclick: guard(() => api('POST', '/api/reveal-data')) }, 'Open that folder')),
      fact('Other computers', state.relayHost ? `One: a sign-in relay at ${state.relayHost}, run by whoever published this build. It sees the one-time sign-in code and the key that comes back, and never a video.` : 'None. This build talks only to the platforms you connect.')),
    h('section', { className: 'card' },
      h('h2', {}, 'Connections made by Sixcut'),
      days.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'Where'), h('th', { className: 'num' }, 'Requests'), h('th', { className: 'num' }, 'Sent'))),
        h('tbody', {}, days.flatMap((day) => log.filter((r) => r.day === day).map((r, i) => h('tr', {},
          h('td', { className: 'tight dim' }, i === 0 ? new Date(day).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''),
          h('td', {}, r.to, r.to !== r.host ? h('span', { className: 'mono muted', style: 'margin-left:8px' }, r.host) : null),
          h('td', { className: 'num mono' }, String(r.requests)),
          h('td', { className: 'num mono' }, kb(r.bytes)))))))
        : h('p', { className: 'muted' }, 'Nothing yet. Sixcut has not contacted any other computer.'),
      h('p', { className: 'hint', style: 'margin-top:16px' }, 'This lists what the Sixcut program itself sends. The sign-in pages of Google and Facebook are opened in your browser window, so they are not counted here. Only the destination, a count and the size are recorded: never a password, a token or the text of a post.')));
}

// --- settings ---
function settingsView() {
  const s = state.settings;
  const save = (body, message = 'Saved') => guard(async () => { await api('PATCH', '/api/settings', body()); toast(message); await refresh(); settingsView(); });
  const secret = (has) => h('input', { type: 'password', placeholder: has ? 'Saved. Type to replace' : '', autocomplete: 'off' });

  const d = s.defaults;
  const dDesc = h('textarea', { rows: 3, value: d.description });
  const dTags = h('input', { type: 'text', value: d.tags.join(', ') });
  const dPrivacy = h('select', {}, ['public', 'unlisted', 'private'].map((v) => h('option', { value: v, selected: d.privacy === v }, v[0].toUpperCase() + v.slice(1))));
  const model = h('select', {}, Object.entries(state.models).map(([name, mb]) => h('option', { value: name, selected: s.whisperModel === name }, `${name}, ${mb} MB download`)));
  const folders = h('div', { className: 'card' },
    h('div', { className: 'card-head' }, h('h2', {}, 'Watched folders'), h('button', { className: 'btn', html: icon('plus'), onclick: () => picker('folder') }, 'Watch a folder')),
    state.folders.length ? h('div', { className: 'lanes' }, state.folders.map((f) => h('div', { className: 'lane' },
      sq('folder', 'sm open'),
      h('div', { className: 'lane-main' }, h('div', { className: 'lane-name' }, f.path.split(/[\\/]/).filter(Boolean).pop() || f.path), h('div', { className: 'mono muted' }, f.path), h('div', { className: 'dim' }, AUTOPILOT[f.autopilot])),
      h('button', { className: 'btn', onclick: guard(async () => { await api('DELETE', `/api/folders/${f.id}`); await refresh(); settingsView(); }) }, 'Stop watching'))))
      : h('p', { className: 'dim' }, 'Point Sixcut at the folder you record into and every new video is picked up by itself.'));
  const defaults = h('div', { className: 'card' },
    h('h2', {}, 'Defaults for new videos'),
    h('label', { className: 'field' }, h('span', {}, 'Description every video starts with'), dDesc),
    h('div', { className: 'two' },
      h('label', { className: 'field' }, h('span', {}, 'Tags every video starts with'), dTags),
      h('label', { className: 'field' }, h('span', {}, 'YouTube visibility'), dPrivacy)),
    h('label', { className: 'field' }, h('span', {}, 'Caption accuracy'), model,
      h('p', { className: 'hint' }, 'Bigger models hear more accurately and take longer. The model is downloaded once, the first time captions are made, and then runs on this computer.')),
    h('p', { className: 'hint', style: 'margin-bottom:12px' }, 'Watched folders use these defaults, along with the format and platforms of the last video you set up by hand.'),
    h('button', { className: 'btn primary', onclick: save(() => ({ whisperModel: model.value, defaults: { description: dDesc.value, tags: dTags.value.split(',').map((t) => t.trim()).filter(Boolean), privacy: dPrivacy.value } })) }, 'Save'));

  const storage = h('div', { className: 'card' }, h('h2', {}, 'Storage'), h('p', { className: 'dim' }, 'Adding up what Sixcut keeps on this disk'));
  const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.max(n ? 1 : 0, Math.round(n / 1048576))} MB`);
  api('GET', '/api/storage').then((u) => {
    if (!storage.isConnected) return;
    const keep = h('select', { onchange: guard(async (e) => { await api('PATCH', '/api/settings', { keepRenders: Number(e.target.value) }); toast('Saved'); await refresh(); }) },
      [[0, 'Until I remove them'], [7, 'For 7 days'], [30, 'For 30 days']].map(([v, name]) => h('option', { value: v, selected: s.keepRenders === v }, name)));
    storage.replaceChildren(h('h2', {}, 'Storage'),
      h('p', { className: 'dim', style: 'margin-bottom:16px' }, `Sixcut is using ${mb(u.total)} on this computer: ${mb(u.renders)} of rendered files, ${mb(u.copies)} of videos dragged into the window, and ${mb(u.models)} for the caption model. Your original videos are not counted and are never touched.`),
      h('div', { className: 'two' },
        h('label', { className: 'field' }, h('span', {}, 'Keep rendered files'), keep),
        h('div', { className: 'field' }, h('span', {}, `Rendered files nothing is waiting for: ${mb(u.reclaim)}`),
          h('button', { className: 'btn', disabled: !u.reclaim, onclick: guard(async () => {
            const { freed } = await api('POST', '/api/storage/clean');
            toast(freed ? `Freed ${mb(freed)}` : 'Nothing could be removed right now');
            settingsView();
          }) }, 'Remove them now'))),
      h('p', { className: 'hint' }, 'A rendered file can be made again from the original video at any time, so removing one loses nothing.'));
  }).catch(() => {});

  const lic = h('input', { type: 'password', placeholder: s.hasLicenseKey ? 'Saved. Type to replace' : 'SIXCUT-…', autocomplete: 'off' });
  const aKey = secret(s.hasAnthropicKey);
  const pro = h('div', { className: 'card' },
    h('h2', {}, 'Sixcut Pro', h('span', { className: `side status ${s.license.valid ? 'good' : ''}` }, s.license.valid ? `Active${s.license.expires ? ` until ${s.license.expires}` : ''}` : 'Not active')),
    h('p', { className: 'dim', style: 'margin-bottom:12px' }, 'Everything that cuts, renders and publishes is free and open source. Pro adds a proof-of-posting page you can send to a sponsor or client, and title, description and tag suggestions written from what is said in your video.'),
    h('div', { className: 'two' },
      h('label', { className: 'field' }, h('span', {}, 'Licence key'), lic),
      h('label', { className: 'field' }, h('span', {}, 'Anthropic API key'), aKey)),
    s.hasLicenseKey && !s.license.valid ? h('p', { className: 'error-text', style: 'margin-bottom:12px' }, s.license.reason) : null,
    h('p', { className: 'hint', style: 'margin-bottom:12px' }, 'Suggestions send the transcript text of your video to the Claude API under your own key, only when you press Suggest. Nothing else in Sixcut contacts any service except the platforms you publish to.'),
    h('button', { className: 'btn primary', onclick: save(() => ({ ...(lic.value && { licenseKey: lic.value }), ...(aKey.value && { anthropicApiKey: aKey.value }) })) }, 'Save'));

  const about = h('div', { className: 'card' },
    h('h2', {}, 'About this copy'),
    h('p', { className: 'dim', style: 'margin-bottom:12px' }, [`Sixcut ${state.version}. Your library, rendered files and sign-ins are stored in `, h('code', {}, state.dataDir), ' on this computer, with a copy of the library kept for each of the last seven days.']),
    h('p', { className: 'dim', style: 'margin-bottom:16px' }, state.tray
      ? 'Closing the window does not stop Sixcut. It stays near the clock so scheduled posts and watched folders keep working; right-click its icon there to start it with Windows or to quit.'
      : 'Scheduled posts and watched folders only work while Sixcut is running.'),
    h('div', { className: 'row wrap' },
      h('button', { className: 'btn', onclick: guard(() => api('POST', '/api/reveal-data')) }, 'Open the data folder'),
      state.repo ? h('a', { className: 'btn', href: `${state.repo}/releases`, target: '_blank', rel: 'noopener', html: icon('open') }, 'See if there is a newer version') : null,
      h('button', { className: 'btn', onclick: guard(async () => {
        if (!confirm('Quit Sixcut? Scheduled posts and watched folders only work while it is running.')) return;
        await api('POST', '/api/quit');
        $('#action').replaceChildren();
        view.replaceChildren(h('p', { className: 'lede', style: 'margin-top:24px' }, 'Sixcut has stopped. Open it again from the Start menu, the desktop or the applications folder. You can close this window.'));
      }) }, 'Quit Sixcut')),
    h('p', { className: 'hint', style: 'margin-top:12px' }, 'Sixcut never checks for updates by itself, because that would mean contacting a server. The button opens the downloads page in your browser.'));

  view.replaceChildren(h('div', { className: 'page-head' }, h('h1', {}, 'Settings')),
    h('div', { className: 'settings' }, folders, defaults, storage, pro, about));
}

guard(route)();
