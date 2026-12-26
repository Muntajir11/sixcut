// Things worth telling the person while the window is closed: a post went live, or did not go out.
// Kept in memory only. The Windows notification-area icon asks for the ones it has not shown yet.
const list = [];
let last = 0;

export function notify(title, text = '') {
  const clean = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 180);
  list.push({ id: ++last, title: clean(title), text: clean(text) });
  if (list.length > 50) list.shift();
}

export const noticesAfter = (id) => list.filter((n) => n.id > id);
