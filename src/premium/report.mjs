// Sixcut Pro: a proof-of-posting page for sponsors and clients. Every line on it comes from
// reading the post back from the platform, so it is evidence, not a claim.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const at = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** @param posts post views for one video (with targetName, title, url, check, publishedAt) */
export function proofReport(project, posts, now = Date.now()) {
  const live = posts.filter((p) => p.status === 'published');
  const rows = live.map((p) => {
    const ok = p.check?.state === 'live';
    return `<tr>
      <td>${esc(p.targetName)}</td>
      <td>${esc(p.title)}</td>
      <td>${p.url ? `<a href="${esc(p.url)}">${esc(p.url)}</a>` : ''}</td>
      <td>${esc(at(p.publishedAt))}</td>
      <td class="${ok ? 'ok' : 'wait'}">${ok ? `Confirmed by the platform, ${esc(at(p.check.confirmedAt))}` : esc(p.check?.text ?? 'Not yet confirmed')}</td>
    </tr>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Proof of posting: ${esc(project.meta.title)}</title>
<style>
  body { font: 14px/1.5 "Segoe UI", system-ui, sans-serif; color: #171717; margin: 48px auto; max-width: 960px; padding: 0 24px; }
  h1 { font-size: 24px; font-weight: 500; margin: 0 0 4px; }
  .meta { color: #525252; margin-bottom: 32px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-weight: 400; font-size: 12px; color: #737373; border-bottom: 1px solid #d4d4d4; padding: 8px; }
  td { border-bottom: 1px solid #e5e5e5; padding: 8px; vertical-align: top; overflow-wrap: anywhere; }
  a { color: #171717; }
  .ok { color: #15803d; } .wait { color: #a16207; }
  .foot { color: #737373; font-size: 12px; margin-top: 32px; }
  @media print { body { margin: 0; } a { text-decoration: none; } }
</style></head><body>
<h1>${esc(project.meta.title)}</h1>
<div class="meta">Proof of posting &middot; ${live.length} post${live.length === 1 ? '' : 's'} &middot; generated ${esc(at(now))}</div>
${live.length ? `<table><thead><tr><th>Where</th><th>Title</th><th>Link</th><th>Posted</th><th>Status</th></tr></thead><tbody>
${rows}
</tbody></table>` : '<p>Nothing from this video has been posted yet.</p>'}
<p class="foot">"Confirmed by the platform" means Sixcut asked the platform's own API about this post after uploading and the platform reported it as published. Open any link to check it yourself. Made with Sixcut on the creator's own computer.</p>
</body></html>`;
}
