// The six places a video can go, and what each platform accepts.
// Limits verified against the platform docs in December 2026 (Graph API v27.0, YouTube Data API v3).

export const PROFILES = {
  landscape: { w: 1920, h: 1080, label: '16:9' },
  vertical: { w: 1080, h: 1920, label: '9:16' },
  portrait: { w: 1080, h: 1350, label: '4:5' },
};

// The parts of a 1080x1920 vertical frame that each app covers with its own buttons, captions
// and profile row, in pixels from each edge. YouTube's figures are Google's published Shorts
// safe zone. Meta publishes its zone as a diagram; these are the commonly cited readings of it
// (14% top, 35% bottom, 6% sides) and should be rechecked when Meta changes the Reels layout.
export const COVERED = {
  youtube: { top: 288, bottom: 672, left: 48, right: 192 },
  facebook: { top: 270, bottom: 672, left: 65, right: 65 },
  instagram: { top: 270, bottom: 672, left: 65, right: 65 },
};
/** One vertical file goes to all three, so it must clear the largest cover on every edge. */
export const COVERED_ALL = Object.fromEntries(['top', 'bottom', 'left', 'right']
  .map((edge) => [edge, Math.max(...Object.values(COVERED).map((c) => c[edge]))]));

const MB = 1024 * 1024;

export const TARGETS = {
  youtube_video: { platform: 'youtube', name: 'YouTube video', profile: 'landscape', kind: 'full', minSec: 1, maxSec: 12 * 3600 },
  youtube_short: { platform: 'youtube', name: 'YouTube Short', profile: 'vertical', kind: 'clip', minSec: 1, maxSec: 180 },
  facebook_video: { platform: 'facebook', name: 'Facebook video', profile: 'landscape', kind: 'full', minSec: 1, maxSec: 4 * 3600 },
  facebook_reel: { platform: 'facebook', name: 'Facebook Reel', profile: 'vertical', kind: 'clip', minSec: 3, maxSec: 90 },
  instagram_video: { platform: 'instagram', name: 'Instagram video', profile: 'portrait', kind: 'full', minSec: 3, maxSec: 900, maxBytes: 300 * MB },
  instagram_reel: { platform: 'instagram', name: 'Instagram Reel', profile: 'vertical', kind: 'clip', minSec: 3, maxSec: 900, maxBytes: 300 * MB },
};

/** Why this rendered file cannot go to this target, or null when it can. */
export function limitProblem(targetId, { duration, bytes }) {
  const t = TARGETS[targetId];
  const s = (n) => (n >= 120 ? `${Math.round(n / 60)} min` : `${Math.round(n)} s`);
  if (duration < t.minSec) return `${t.name} needs at least ${s(t.minSec)}; this is ${s(duration)}.`;
  if (duration > t.maxSec) return `${t.name} allows at most ${s(t.maxSec)}; this is ${s(duration)}. Shorten it and render again.`;
  if (t.maxBytes && bytes > t.maxBytes) return `${t.name} allows files up to ${t.maxBytes / MB} MB; this is ${Math.round(bytes / MB)} MB.`;
  return null;
}

/**
 * When each platform's posts go out. With a gap, YouTube goes first, then Facebook, then Instagram,
 * each a gap later, so the creator's audience on one is not hit by all three at once.
 * @returns {Record<string, number|null>} platform to time in ms, or null for "now"
 */
export function staggerTimes(platforms, base, gapMinutes, now = Date.now()) {
  const order = ['youtube', 'facebook', 'instagram'].filter((p) => platforms.includes(p));
  return Object.fromEntries(order.map((p, i) => {
    const gap = i * gapMinutes * 60_000;
    return [p, base ? base + gap : (gap ? now + gap : null)];
  }));
}

const clean = (s) => String(s ?? '').replace(/[<>]/g, '').trim();
/** Cut text to a number of characters without splitting an emoji or an accented letter in half. */
const chars = (s, max) => { const all = Array.from(s); return all.length > max ? all.slice(0, max).join('') : s; };
/** Cut text to a number of UTF-8 bytes, which is how YouTube counts a description. */
function bytes(s, max) {
  if (Buffer.byteLength(s) <= max) return s;
  let out = '';
  let used = 0;
  for (const ch of s) {
    used += Buffer.byteLength(ch);
    if (used > max) break;
    out += ch;
  }
  return out;
}
const hashtag = (t) => '#' + t.replace(/^#/, '').replace(/[^\p{L}\p{M}\p{N}_]/gu, '');

/** Title, description and tags for one post, in the shape its platform wants. */
export function postText(project, targetId, clip) {
  const t = TARGETS[targetId];
  const over = project.meta.overrides?.[targetId] ?? {};
  const baseTitle = t.kind === 'clip' && clip?.title ? clip.title : project.meta.title;
  const title = clean(over.title || baseTitle);
  const description = clean(over.description || project.meta.description);
  const tags = (over.tags ?? project.meta.tags ?? []).map((x) => clean(x).replace(/^#/, '')).filter(Boolean);
  const hashtags = tags.map(hashtag).filter((h) => h.length > 1);

  if (t.platform === 'youtube') {
    // YouTube counts every tag plus separators against 500 characters.
    const kept = [];
    let used = 0;
    for (const tag of tags) {
      const cost = tag.length + (tag.includes(' ') ? 2 : 0) + 1;
      if (used + cost > 500) break;
      kept.push(tag);
      used += cost;
    }
    return { title: chars(title, 100), description: bytes(description, 5000), tags: kept };
  }
  if (t.platform === 'facebook') {
    return { title: chars(title, 255), description: [description, hashtags.join(' ')].filter(Boolean).join('\n\n') };
  }
  // Instagram has one caption: 2200 characters and at most 30 hashtags.
  const tail = hashtags.slice(0, 30).join(' ');
  const body = [title, description].filter(Boolean).join('\n\n');
  const room = 2200 - (tail ? tail.length + 2 : 0);
  return { caption: [chars(body, room), tail].filter(Boolean).join('\n\n') };
}
