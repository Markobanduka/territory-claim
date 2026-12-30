import { metresBetween, type LngLat } from '@/features/map/followCamera';
import type { Place } from './places';

const API = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query';
const RADIUS_M = 6000;
const NEAR_M = 150;
const ALIKE = 0.75;
const LONGEST = 280;
const SHORTEST = 60;
const BATCH = 20; // the most Wikipedia summarises at once

type Article = { pageid: number; title: string; lat: number; lon: number };

const SMALL = new Set('the of and in at de la le des du'.split(' '));
const words = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\(.*?\)|,.*$/g, '') // "Dragon Bridge (Ljubljana)", "Stadtpark, Vienna"
    .replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((w) => w && !SMALL.has(w));

/** 1 when two names use the same words, 0 when they share none. */
export function alike(a: string, b: string) {
  const [x, y] = [words(a), words(b)];
  return x.length && y.length ? x.filter((w) => y.includes(w)).length / Math.max(x.length, y.length) : 0;
}

/** The article about this exact place, if there is one. A wrong story is worse than none. */
export function articleFor(place: Place, articles: Article[]) {
  let best: { article: Article; score: number } | null = null;
  for (const article of articles) {
    if (metresBetween(place.at, [article.lon, article.lat]) > NEAR_M) continue;
    const score = alike(place.name, article.title);
    if (score >= ALIKE && score > (best?.score ?? 0)) best = { article, score };
  }
  return best?.article ?? null;
}

/** One or two sentences, without the pronunciation and translations Wikipedia puts in brackets. */
export function shorten(extract: string) {
  let plain = extract;
  for (let last = ''; last !== plain; ) [last, plain] = [plain, plain.replace(/\s*\([^()]*\)/g, '')]; // brackets inside brackets
  const cut = plain.search(/\s*\(/); // Wikipedia can end the text at an abbreviation inside brackets
  if (cut >= 0) plain = cut > SHORTEST ? `${plain.slice(0, cut)}.` : '';
  plain = plain.replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim();
  if (plain.length <= LONGEST) return plain;
  const start = plain.slice(0, LONGEST);
  const end = [...start.matchAll(/[\p{L}\p{N}]{3}[.!?](?=\s)/gu)].at(-1)?.index ?? 0; // not "St."
  return end > SHORTEST ? start.slice(0, end + 4) : `${start.replace(/\s+\S*$/, '')}…`;
}

async function ask<T>(query: string): Promise<T> {
  const response = await fetch(`${API}&${query}`, { headers: { 'Api-User-Agent': 'WalkingGame/1.0' } });
  if (!response.ok) throw new Error(`Wikipedia: ${response.status}`);
  return (await response.json()) as T;
}

export type Story = { about: string; page: number };

/** Descriptions by place id, for the places Wikipedia knows. `center` should not be the player's exact spot. */
export async function describe(places: Place[], center: LngLat): Promise<Map<string, Story>> {
  const found = await ask<{ query: { geosearch: Article[] } }>(
    `list=geosearch&gscoord=${center[1].toFixed(4)}%7C${center[0].toFixed(4)}&gsradius=${RADIUS_M}&gslimit=500`);
  const byPage = new Map<number, string[]>();
  for (const place of places) {
    const article = articleFor(place, found.query.geosearch);
    if (article) byPage.set(article.pageid, [...(byPage.get(article.pageid) ?? []), place.id]);
  }
  const stories = new Map<string, Story>();
  const pages = [...byPage.keys()];
  for (let i = 0; i < pages.length; i += BATCH) {
    const batch = pages.slice(i, i + BATCH);
    const { query } = await ask<{ query: { pages: Record<string, { pageid: number; extract?: string }> } }>(
      `prop=extracts&exintro=1&explaintext=1&exsentences=3&exlimit=${BATCH}&pageids=${batch.join('%7C')}`);
    for (const page of Object.values(query.pages)) {
      const story = shorten(page.extract ?? '');
      if (story) for (const id of byPage.get(page.pageid) ?? []) stories.set(id, { about: story, page: page.pageid });
    }
  }
  return stories;
}
