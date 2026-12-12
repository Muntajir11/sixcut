// Sixcut Pro: title, description and hashtag suggestions written from the video's own transcript.
// This is the one feature that sends anything off this computer: the transcript text goes to the
// Claude API, with the user's own Anthropic credentials, only when they click "Suggest".
import { db } from '../store.mjs';
import { checkLicense } from './license.mjs';
import { record } from '../privacy.mjs';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'description', 'tags', 'shortTitles', 'instagramCaption'],
  properties: {
    title: { type: 'string', description: 'Title for the full video, at most 70 characters' },
    description: { type: 'string', description: 'Description for the full video: 2 to 4 short paragraphs, no hashtags' },
    tags: { type: 'array', items: { type: 'string' }, description: '8 to 15 search tags, lower case, no # sign' },
    shortTitles: { type: 'array', items: { type: 'string' }, description: 'One title per short clip, in order, at most 60 characters each' },
    instagramCaption: { type: 'string', description: 'A caption for Instagram, conversational, without hashtags' },
  },
};

export async function suggest({ transcript, clipTranscripts, notes }) {
  const license = checkLicense(db.settings.licenseKey);
  if (!license.valid) throw Object.assign(new Error('Suggestions are part of Sixcut Pro. Add a licence key in Settings.'), { status: 402 });

  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    throw new Error('Run "npm install" in the Sixcut folder once to enable suggestions.');
  }
  // With no key in Settings the SDK falls back to ANTHROPIC_API_KEY or an `ant auth login` profile.
  const client = new Anthropic(db.settings.anthropicApiKey ? { apiKey: db.settings.anthropicApiKey } : {});

  const prompt = [
    'You write titles and descriptions for a video creator. Below is the transcript of their raw video',
    'and of the short clips cut from it. Write in the language the creator speaks in the transcript.',
    'Be specific to what is actually said. Do not invent facts, numbers or claims that are not in the transcript.',
    'Avoid clickbait the video does not deliver on, and avoid emoji.',
    notes ? `\nThe creator's notes about this video:\n${notes}` : '',
    `\n<transcript>\n${transcript}\n</transcript>`,
    ...clipTranscripts.map((t, i) => `\n<clip number="${i + 1}">\n${t}\n</clip>`),
    clipTranscripts.length ? '' : '\nThere are no short clips, so return an empty shortTitles list.',
  ].join('\n');

  record('https://api.anthropic.com/v1/messages', Buffer.byteLength(prompt));
  let response;
  try {
    response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      // If a safety classifier declines the request, the API retries it on its recommended fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || /authentication method/i.test(e.message)) {
      throw new Error('Suggestions need an Anthropic API key. Add one in Settings under Sixcut Pro.');
    }
    if (e instanceof Anthropic.RateLimitError) throw new Error('The Claude API is rate limiting this key. Try again in a minute.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the Claude API. Check your internet connection.');
    throw e;
  }
  if (response.stop_reason === 'refusal') throw new Error('The AI declined to write suggestions for this video.');
  if (response.stop_reason === 'max_tokens') throw new Error('The suggestion was cut off. Try again.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  return JSON.parse(text);
}
