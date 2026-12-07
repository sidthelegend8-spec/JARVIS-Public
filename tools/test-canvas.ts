/**
 * Canvas is READ ONLY. These checks are the guarantee: every request the app can make to Canvas is a GET to a fixed
 * list of read addresses, the model gets only fixed read tools, and the automated browser cannot reach Canvas at all.
 *
 *   npx tsx tools/test-canvas.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CANVAS_READS, browserBlockArgs, canvasOrigin, isCanvasHost, readCanvas, rememberCanvasHost
} from '../server/canvas';
import { CANVAS_TOOLS } from '../src/lib/canvas-tools';

let passed = 0;
let failed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}\n         expected ${JSON.stringify(expected)}\n         actual   ${JSON.stringify(actual)}`);
  }
}

async function throws(label: string, fn: () => unknown, pattern: RegExp) {
  try {
    await fn();
    check(`${label} (should have been refused)`, 'no error', 'an error');
  } catch (e: any) {
    check(label, pattern.test(String(e?.message)), true);
  }
}

const ROOT = process.cwd(); // run from the project folder, like the other checks
const ORIGIN = 'https://school.instructure.com';
const TOKEN = 'secret-token-1234';

type Call = { url: string; init: RequestInit };
function fakeCanvas(routes: Record<string, unknown>, links: Record<string, string> = {}) {
  const calls: Call[] = [];
  const impl = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const u = new URL(url);
    const body = routes[u.pathname];
    if (body === undefined) return new Response('{"errors":[{"message":"not found"}]}', { status: 404 });
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (links[u.pathname + u.search]) headers.Link = `<${links[u.pathname + u.search]}>; rel="next"`;
    return new Response(JSON.stringify(body), { status: 200, headers });
  };
  return { calls, impl: impl as unknown as typeof fetch };
}

const COURSES = [
  { id: 11, name: 'Chemistry', course_code: 'CHEM', enrollments: [{ computed_current_score: 93.4, computed_current_grade: 'A' }] },
  { id: 12, name: 'English', course_code: 'ENG', enrollments: [{ computed_current_score: null }] },
];
const PLANNER = [
  { plannable_type: 'assignment', context_name: 'Chemistry', plannable: { title: 'Lab report 6', due_at: '2026-12-08T07:59:00Z' },
    submissions: { submitted: false, missing: false, graded: false } },
  { plannable_type: 'quiz', context_name: 'English', plannable: { title: 'Vocab quiz', due_at: '2026-12-09T16:00:00Z' },
    submissions: { submitted: true } },
  { plannable_type: 'announcement', context_name: 'English', plannable: { title: 'Room change' } },
];

(async () => {
  // -- the address he pastes ---------------------------------------------------------------------------------------
  check('a bare host', canvasOrigin('school.instructure.com'), ORIGIN);
  check('a course page pasted from the browser', canvasOrigin('https://school.instructure.com/courses/11/assignments'), ORIGIN);
  check('a school domain', canvasOrigin(' https://canvas.myschool.edu/ '), 'https://canvas.myschool.edu');
  await throws('plain http is refused (the token would travel in clear)', () => canvasOrigin('http://school.instructure.com'), /https/i);
  await throws('a user:password address is refused', () => canvasOrigin('https://a:b@school.instructure.com'), /address/i);
  await throws('empty is refused', () => canvasOrigin(''), /address/i);
  await throws('a port is refused', () => canvasOrigin('https://school.instructure.com:8443'), /address/i);

  // -- every request is a GET, with the token, to a read address ---------------------------------------------------
  const all = fakeCanvas({
    '/api/v1/users/self/profile': { name: 'Sam Student', primary_email: 'x@y.z' },
    '/api/v1/courses': COURSES,
    '/api/v1/planner/items': PLANNER,
    '/api/v1/users/self/missing_submissions': [{ name: 'Vocab set 9', due_at: '2026-12-01T07:59:00Z', course: { name: 'Spanish' } }],
    '/api/v1/announcements': [{ title: 'Room change', context_code: 'course_12', posted_at: '2026-12-05T18:00:00Z',
      message: '<p>Class is in <b>room 4</b> tomorrow.</p>' }],
    '/api/v1/courses/11/assignments': [{ name: 'Lab report 7', due_at: '2026-12-15T07:59:00Z', points_possible: 20,
      submission: { submitted_at: null, score: null } }],
  });
  const opts = { url: ORIGIN, token: TOKEN };
  const now = () => new Date('2026-12-06T12:00:00Z');
  check('reads: exactly five, all of them reading', CANVAS_READS, ['profile', 'courses', 'due', 'missing', 'announcements']);
  check('profile: the name only', await readCanvas('profile', opts, all.impl, now), { name: 'Sam Student' });
  check('courses with current grades', await readCanvas('courses', opts, all.impl, now), [
    { id: 11, name: 'Chemistry', code: 'CHEM', score: 93.4, grade: 'A' },
    { id: 12, name: 'English', code: 'ENG', score: null, grade: null },
  ]);
  check('due in the next two weeks (no announcements)', await readCanvas('due', opts, all.impl, now), [
    { title: 'Lab report 6', course: 'Chemistry', type: 'assignment', due: '2026-12-08T07:59:00Z', submitted: false, missing: false },
    { title: 'Vocab quiz', course: 'English', type: 'quiz', due: '2026-12-09T16:00:00Z', submitted: true, missing: false },
  ]);
  check('missing work', await readCanvas('missing', opts, all.impl, now),
    [{ title: 'Vocab set 9', course: 'Spanish', due: '2026-12-01T07:59:00Z' }]);
  check('announcements, as plain text', await readCanvas('announcements', opts, all.impl, now),
    [{ title: 'Room change', course: 'English', posted: '2026-12-05T18:00:00Z', text: 'Class is in room 4 tomorrow.' }]);
  check('one course\'s assignments', await readCanvas('due', { ...opts, course: '11' }, all.impl, now),
    [{ title: 'Lab report 7', course: 'Chemistry', type: 'assignment', due: '2026-12-15T07:59:00Z', submitted: false, missing: false }]);

  check('every request was a GET', all.calls.map((c) => c.init.method), all.calls.map(() => 'GET'));
  check('no request carried a body', all.calls.some((c) => c.init.body !== undefined), false);
  check('redirects are refused, so the token never follows one elsewhere', all.calls.every((c) => c.init.redirect === 'error'), true);
  check('the token went only to the school', all.calls.every((c) => c.url.startsWith(`${ORIGIN}/api/v1/`)), true);
  check('as a bearer token', (all.calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${TOKEN}`);

  // -- nothing else gets through -----------------------------------------------------------------------------------
  await throws('an unknown read is refused', () => readCanvas('submit' as any, opts, all.impl, now), /read/i);
  await throws('a course id must be a number (no path tricks)', () => readCanvas('due', { ...opts, course: '11/../../users' }, all.impl, now), /course/i);
  const before = all.calls.length;
  await throws('no token, no request', () => readCanvas('courses', { url: ORIGIN, token: '' }, all.impl, now), /token/i);
  check('...and nothing was sent', all.calls.length, before);

  const paged = fakeCanvas({ '/api/v1/courses': COURSES, '/api/v1/users/self/profile': {} }, {
    '/api/v1/courses?enrollment_state=active&include[]=total_scores&per_page=50': 'https://evil.example.com/api/v1/courses?page=2',
  });
  await readCanvas('courses', opts, paged.impl, now);
  check('a next page on another site is not followed (the token stays home)', paged.calls.length, 1);
  const sideways = fakeCanvas({ '/api/v1/courses': COURSES }, {
    '/api/v1/courses?enrollment_state=active&include[]=total_scores&per_page=50': `${ORIGIN}/api/v1/users/self/files?page=2`,
  });
  await readCanvas('courses', opts, sideways.impl, now);
  check('a next page outside the read list is not followed', sideways.calls.length, 1);

  const failing = (async () => new Response('{"errors":[{"message":"Invalid access token."}]}', { status: 401 })) as unknown as typeof fetch;
  try {
    await readCanvas('courses', opts, failing, now);
  } catch (e: any) {
    check('a refused token says so', /token/i.test(e.message), true);
    check('errors never contain the token', e.message.includes(TOKEN), false);
  }

  const offline = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  await throws('an unreachable address says so in words', () => readCanvas('profile', opts, offline, now), /could not reach canvas/i);

  // -- the source itself: no write verb anywhere in the Canvas code ------------------------------------------------
  const source = readFileSync(join(ROOT, 'server/canvas.ts'), 'utf8');
  check('server/canvas.ts never names POST, PUT, PATCH or DELETE', /\b(POST|PUT|PATCH|DELETE)\b/i.test(source), false);
  check('server/canvas.ts makes exactly one fetch call', (source.match(/\bfetchImpl\(/g) || []).length, 1);
  const renderer = ['src/hooks/use-live-api.ts', 'src/components/KeysTab.tsx', 'src/components/VoiceInterface.tsx']
    .map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
  check('the renderer never asks Canvas\'s API itself', /\/api\/v1\//.test(renderer), false);
  check('the renderer never fetches the Canvas address', /fetch\(\s*[^'"`\s]*canvas(Url|Origin)/i.test(renderer), false);
  check('Canvas reads go only through the app\'s own read route',
    (renderer.match(/fetch\('\/api\/canvas\/[a-z]+'/g) || []).sort(), ["fetch('/api/canvas/host'", "fetch('/api/canvas/read'", "fetch('/api/canvas/read'"]);

  // -- the model's tools: reads only -------------------------------------------------------------------------------
  check('the model gets four Canvas tools', CANVAS_TOOLS.map((t) => t.name),
    ['canvas_courses', 'canvas_due', 'canvas_missing', 'canvas_announcements']);
  check('each one maps to a read', CANVAS_TOOLS.every((t) => CANVAS_READS.includes(t.read)), true);
  check('none of them takes a free address or text to send', CANVAS_TOOLS.every((t) =>
    Object.keys((t.parameters as any).properties || {}).every((p) => p === 'course')), true);

  // -- the automated browser cannot reach Canvas -------------------------------------------------------------------
  check('any instructure.com school', isCanvasHost('school.instructure.com'), true);
  check('canvaslms.com', isCanvasHost('x.canvaslms.com'), true);
  check('a look-alike is not Canvas', isCanvasHost('notinstructure.com'), false);
  check('an ordinary site is not Canvas', isCanvasHost('www.youtube.com'), false);
  check('a school\'s own Canvas address once he sets it', isCanvasHost('canvas.myschool.edu'), false);
  rememberCanvasHost('https://canvas.myschool.edu');
  check('...is Canvas after', [isCanvasHost('canvas.myschool.edu'), isCanvasHost('CANVAS.MYSCHOOL.EDU')], [true, true]);
  const args = browserBlockArgs().join(' ');
  check('the browser cannot even look the Canvas address up',
    ['MAP *.instructure.com ~NOTFOUND', 'MAP *.canvaslms.com ~NOTFOUND', 'MAP canvas.myschool.edu ~NOTFOUND'].every((r) => args.includes(r)), true);
  const browser = readFileSync(join(ROOT, 'server/computer-use/browser.ts'), 'utf8');
  check('both ways the browser starts carry the block', (browser.match(/browserBlockArgs\(\)/g) || []).length >= 2, true);
  check('and a request filter guards every browser context too', /guardCanvas\(context\)/.test(browser), true);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
