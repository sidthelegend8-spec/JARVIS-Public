/**
 * Canvas, READ ONLY. The assistant can see courses, grades, what is due, missing work and announcements, and can
 * never hand anything in, change anything or send anything to Canvas.
 *
 * A Canvas access token cannot be limited to reading (students cannot make scoped tokens), so the guarantee is
 * here, in three layers, each checked by tools/test-canvas.ts:
 *   1. This file makes exactly one kind of request to Canvas: a GET, with no body, that refuses redirects, to an
 *      address on the fixed list below. No other request method appears anywhere in it.
 *   2. The model is given four fixed read tools (src/lib/canvas-tools.ts), never a free address.
 *   3. The automated browser cannot resolve any Canvas address at all (browserBlockArgs), and every browser context
 *      also aborts any request to Canvas (guardCanvas in computer-use/browser.ts), so a click there goes nowhere.
 * The token is kept on this PC only and is sent only to the school's own Canvas address, over https.
 */

export const CANVAS_READS = ['profile', 'courses', 'due', 'missing', 'announcements'] as const;
export type CanvasRead = (typeof CANVAS_READS)[number];

/** The only Canvas addresses the app ever asks for: each one is a read in Canvas's API. */
const READ_PATHS = [
  /^\/api\/v1\/users\/self\/profile$/,
  /^\/api\/v1\/courses$/,
  /^\/api\/v1\/courses\/\d+\/assignments$/,
  /^\/api\/v1\/planner\/items$/,
  /^\/api\/v1\/users\/self\/missing_submissions$/,
  /^\/api\/v1\/announcements$/
];
const MAX_PAGES = 5;
const MAX_ITEMS = 25;
const DUE_DAYS = 14;
const NEWS_DAYS = 14;
const ADDRESS_HELP = "That isn't a Canvas address. Use your school's, like https://yourschool.instructure.com";

/** "school.instructure.com", "https://school.instructure.com/courses/1" -> "https://school.instructure.com". */
export function canvasOrigin(raw: string): string {
  let text = String(raw || '').trim();
  if (!text) throw new Error(ADDRESS_HELP);
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(ADDRESS_HELP);
  }
  if (url.protocol !== 'https:') throw new Error('Canvas must be an https:// address, so the token is never sent in clear.');
  if (url.username || url.password || url.port || !url.hostname.includes('.')) throw new Error(ADDRESS_HELP);
  return `https://${url.hostname.toLowerCase()}`;
}

function readable(url: URL, origin: string): boolean {
  return url.origin === origin && READ_PATHS.some((path) => path.test(url.pathname));
}

/** Canvas pages long lists with a Link header; a next page is only followed when it is another read on this school. */
function nextPage(link: string | null, origin: string): URL | null {
  const next = (link || '').split(',').find((part) => /rel="next"/.test(part));
  const address = next?.match(/<([^>]+)>/)?.[1];
  if (!address) return null;
  try {
    const url = new URL(address);
    return readable(url, origin) ? url : null;
  } catch {
    return null;
  }
}

function failure(status: number): Error {
  if (status === 401) return new Error('Canvas refused the token. Check it, or make a new one in Canvas: Account, Settings, New access token.');
  if (status === 403) return new Error('Canvas would not show that to this token (403).');
  if (status === 404) return new Error('Canvas has no such page for this account (404).');
  return new Error(`Canvas answered ${status}.`);
}

/**
 * The one way this app asks Canvas for anything. It is always a GET: callers cannot choose the method, add a body
 * or follow a redirect, and an address off the read list is refused before anything is sent.
 */
async function canvasGet(origin: string, token: string, pathAndQuery: string, fetchImpl: typeof fetch): Promise<any> {
  let url: URL | null = new URL(pathAndQuery, origin);
  const pages: any[] = [];
  for (let page = 0; url && page < MAX_PAGES; page++) {
    if (!readable(url, origin)) throw new Error('Only Canvas reads are allowed.');
    const res = await fetchImpl(url.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    }).catch(() => {
      // Offline, a wrong address, or Canvas tried to redirect (refused, so the token never follows it).
      throw new Error('Could not reach Canvas at that address. Check it, and that you are online.');
    });
    if (!res.ok) throw failure(res.status);
    const body = await res.json();
    if (!Array.isArray(body)) return body;
    pages.push(...body);
    url = nextPage(res.headers.get('Link'), origin);
  }
  return pages;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

function plain(html: unknown, max = 300): string {
  const text = String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

interface CanvasLogin {
  url: string;
  token: string;
  /** For "due": one course's assignments, by its number. */
  course?: string;
}

async function courses(origin: string, token: string, fetchImpl: typeof fetch) {
  const list = await canvasGet(origin, token, '/api/v1/courses?enrollment_state=active&include[]=total_scores&per_page=50', fetchImpl);
  return (list as any[]).filter((c) => c && c.id != null && c.name).map((c) => {
    const e = (c.enrollments || [])[0] || {};
    return { id: c.id, name: String(c.name), code: String(c.course_code || ''),
             score: e.computed_current_score ?? null, grade: e.computed_current_grade ?? null };
  });
}

/** One of the five reads, made small enough to speak from. */
export async function readCanvas(what: CanvasRead, login: CanvasLogin, fetchImpl: typeof fetch = fetch,
                                 now: () => Date = () => new Date()): Promise<any> {
  if (!CANVAS_READS.includes(what)) throw new Error('Unknown Canvas read.');
  const course = login.course == null ? '' : String(login.course).trim();
  if (course && !/^\d+$/.test(course)) throw new Error('A course is chosen by its number.');
  const token = String(login.token || '').trim();
  if (!token) throw new Error('No Canvas token set. Add one in the KEYS tab.');
  const origin = canvasOrigin(login.url);

  if (what === 'profile') {
    const me = await canvasGet(origin, token, '/api/v1/users/self/profile', fetchImpl);
    return { name: String(me?.name || '') };
  }
  if (what === 'courses') return courses(origin, token, fetchImpl);

  if (what === 'due' && course) {
    const names = new Map((await courses(origin, token, fetchImpl)).map((c) => [String(c.id), c.name]));
    const list = await canvasGet(origin, token,
      `/api/v1/courses/${course}/assignments?bucket=upcoming&order_by=due_at&include[]=submission&per_page=50`, fetchImpl);
    return (list as any[]).slice(0, MAX_ITEMS).map((a) => ({
      title: String(a.name || ''), course: names.get(course) || '', type: 'assignment', due: a.due_at ?? null,
      submitted: Boolean(a.submission?.submitted_at), missing: Boolean(a.submission?.missing)
    }));
  }
  if (what === 'due') {
    const today = now();
    const list = await canvasGet(origin, token,
      `/api/v1/planner/items?start_date=${day(today)}&end_date=${day(addDays(today, DUE_DAYS))}&per_page=50`, fetchImpl);
    return (list as any[])
      .filter((i) => i?.plannable_type !== 'announcement' && (i?.plannable?.due_at || i?.plannable_date))
      .slice(0, MAX_ITEMS)
      .map((i) => ({
        title: String(i.plannable?.title || ''), course: String(i.context_name || ''), type: String(i.plannable_type || ''),
        due: i.plannable?.due_at ?? i.plannable_date, submitted: Boolean(i.submissions?.submitted),
        missing: Boolean(i.submissions?.missing)
      }));
  }
  if (what === 'missing') {
    const list = await canvasGet(origin, token,
      '/api/v1/users/self/missing_submissions?include[]=course&filter[]=submittable&per_page=50', fetchImpl);
    return (list as any[]).slice(0, MAX_ITEMS).map((a) => ({
      title: String(a.name || ''), course: String(a.course?.name || ''), due: a.due_at ?? null
    }));
  }
  // announcements, from his active courses over the last two weeks
  const mine = await courses(origin, token, fetchImpl);
  if (!mine.length) return [];
  const names = new Map(mine.map((c) => [`course_${c.id}`, c.name]));
  const codes = mine.map((c) => `context_codes[]=course_${c.id}`).join('&');
  const today = now();
  const list = await canvasGet(origin, token,
    `/api/v1/announcements?${codes}&start_date=${day(addDays(today, -NEWS_DAYS))}&end_date=${day(addDays(today, 1))}&per_page=20`,
    fetchImpl);
  return (list as any[]).slice(0, MAX_ITEMS).map((a) => ({
    title: String(a.title || ''), course: names.get(String(a.context_code)) || '', posted: a.posted_at ?? null,
    text: plain(a.message)
  }));
}

// -- the automated browser: Canvas is out of its reach ----------------------------------------------------------------
const CANVAS_DOMAINS = ['instructure.com', 'canvaslms.com'];
const schoolHosts = new Set<string>();

/** His school's own Canvas address (a custom domain), so the browser blocks that too. */
export function rememberCanvasHost(url: string): void {
  try {
    schoolHosts.add(new URL(canvasOrigin(url)).hostname);
  } catch {
    /* not an address: nothing to block */
  }
}

export function isCanvasHost(hostname: string): boolean {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return CANVAS_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)) || schoolHosts.has(host);
}

/** Chromium flags: every Canvas address fails to resolve, for every request of every kind, service workers included. */
export function browserBlockArgs(): string[] {
  const hosts = [...CANVAS_DOMAINS.flatMap((d) => [`*.${d}`, d]), ...schoolHosts];
  return [`--host-resolver-rules=${hosts.map((h) => `MAP ${h} ~NOTFOUND`).join(', ')}`];
}
