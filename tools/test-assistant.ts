/**
 * Checks the assistant choice (JARVIS or FRIDAY), the backup Gemini keys and the settings that carry them.
 *
 *   npx tsx tools/test-assistant.ts
 */
import { PERSONAS, persona, wakes } from '../src/lib/persona';
import { KeyRing, MAX_BACKUP_KEYS, classify, geminiKeys } from '../src/lib/key-ring';
import { DEFAULT_SETTINGS, migrate } from '../src/hooks/use-settings';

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

// -- JARVIS or FRIDAY ----------------------------------------------------------------------------------------------
check('two assistants', PERSONAS.map((p) => p.id), ['jarvis', 'friday']);
check('JARVIS: deep male voice', [persona('jarvis').voice, persona('jarvis').name], ['Charon', 'J.A.R.V.I.S.']);
check('FRIDAY: female voice', [persona('friday').voice, persona('friday').name], ['Kore', 'F.R.I.D.A.Y.']);
check('FRIDAY speaks with a soft Irish accent', /Irish/.test(persona('friday').voicePersona), true);
check('JARVIS stays the British butler', /British/.test(persona('jarvis').voicePersona), true);
check('not chosen yet means JARVIS for now', persona('').id, 'jarvis');
check('an unknown id means JARVIS', persona('ultron' as any).id, 'jarvis');
check('"Hey Jarvis" wakes JARVIS', wakes('jarvis', 'hey jarvis what time is it'), true);
check('"Jarvis" misheard as "Jarvice" still wakes him', wakes('jarvis', 'okay jarvice'), true);
check('"Hey Friday" wakes FRIDAY', wakes('friday', 'Hey Friday, lights'), true);
check('"Friday" alone wakes FRIDAY', wakes('friday', 'friday?'), true);
check('"Jarvis" does not wake FRIDAY', wakes('friday', 'hey jarvis'), false);
check('"Friday" does not wake JARVIS', wakes('jarvis', 'hey friday'), false);
check('"Fridays" in passing does not wake her', wakes('friday', 'we have practice on fridays'), false);

// -- backup keys ---------------------------------------------------------------------------------------------------
check('10 backups at most', MAX_BACKUP_KEYS, 10);
check('main key first, then backups, blanks and repeats dropped',
  geminiKeys({ geminiKey: ' A ', backupKeys: ['B', '', 'A', ' C ', 'B'] }), ['A', 'B', 'C']);
check('no main key: the backups still count', geminiKeys({ geminiKey: '', backupKeys: ['B'] }), ['B']);
check('never more than main + 10',
  geminiKeys({ geminiKey: 'K', backupKeys: Array.from({ length: 15 }, (_, i) => `B${i}`) }).length, 11);

check('429 is quota', classify('429 Too Many Requests'), 'quota');
check('RESOURCE_EXHAUSTED is quota', classify('RESOURCE_EXHAUSTED: You exceeded your current quota'), 'quota');
check('a refused key', classify('API key not valid. Please pass a valid API key.'), 'refused');
check('403 is refused', classify('403 PERMISSION_DENIED'), 'refused');
check('a network drop is not the key', classify('WebSocket closed: network error'), null);
check('nothing is not the key', classify(''), null);

let t = 0;
const ring = new KeyRing(() => t);
check('every key usable at first, in order', ring.order(['A', 'B', 'C']), ['A', 'B', 'C']);
ring.rest('A', 'quota');
check('a key out of quota goes last', ring.order(['A', 'B', 'C']), ['B', 'C', 'A']);
check('and is resting', ring.resting('A'), true);
t += 15 * 60 * 1000;
check('back after 15 minutes', ring.order(['A', 'B', 'C']), ['A', 'B', 'C']);
ring.rest('B', 'refused');
t += 60 * 60 * 1000;
check('a refused key still rests an hour later', ring.order(['B', 'A']), ['A', 'B']);
t += 24 * 60 * 60 * 1000;
check('and comes back after it', ring.resting('B'), false);
check('all resting: still tried, oldest rest first', (() => {
  const r = new KeyRing(() => 0);
  r.rest('A', 'quota');
  r.rest('B', 'refused');
  return r.order(['A', 'B']);
})(), ['A', 'B']);
check('a fault that is not the key rests nothing', (() => {
  const r = new KeyRing(() => 0);
  r.rest('A', null);
  return r.resting('A');
})(), false);

// -- settings ------------------------------------------------------------------------------------------------------
check('new installs: no assistant chosen (the pop-up asks)', DEFAULT_SETTINGS.persona, '');
check('new installs: no backups, no Canvas', [DEFAULT_SETTINGS.backupKeys, DEFAULT_SETTINGS.canvasUrl, DEFAULT_SETTINGS.canvasToken], [[], '', '']);
const now = migrate({ schemaVersion: 2, geminiKey: 'K', voiceName: 'Charon' });
check('a 1.0 user is asked once', now.persona, '');
check('a 1.0 user keeps their key', now.geminiKey, 'K');
const kept = migrate({ schemaVersion: 2, geminiKey: 'K', persona: 'friday', backupKeys: ['B1', 'B2'],
  canvasUrl: 'https://school.instructure.com', canvasToken: 'T' });
check('the choice, backups and Canvas are kept', [kept.persona, kept.backupKeys, kept.canvasUrl, kept.canvasToken],
  ['friday', ['B1', 'B2'], 'https://school.instructure.com', 'T']);
check('a bad stored assistant is asked again', migrate({ schemaVersion: 2, persona: 'ultron' }).persona, '');
check('stored backups are capped at 10', migrate({ schemaVersion: 2, backupKeys: Array(14).fill('x').map((x, i) => x + i) }).backupKeys.length, 10);
check('non-text backups are dropped', migrate({ schemaVersion: 2, backupKeys: ['A', 3, null, 'B'] }).backupKeys, ['A', 'B']);
const old = migrate({ schemaVersion: 1, geminiKey: 'K', backupKeys: ['B'], canvasUrl: 'https://s.instructure.com', canvasToken: 'T' });
check('an old schema still keeps every key and Canvas', [old.geminiKey, old.backupKeys, old.canvasUrl, old.canvasToken],
  ['K', ['B'], 'https://s.instructure.com', 'T']);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
