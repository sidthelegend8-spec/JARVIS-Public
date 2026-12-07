import { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Loader2, ExternalLink, Plus, BookOpen } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { JarvisSettings } from '../hooks/use-settings';
import type { ApiProviderInfo, ApiToolConfig } from '../hooks/use-apis';
import { MAX_BACKUP_KEYS, geminiKeys } from '../lib/key-ring';
import { canvasOrigin } from '../../server/canvas';

interface Props {
  settings: JarvisSettings;
  onSave: (next: JarvisSettings) => Promise<void>;
  apiTools: ApiToolConfig[];
  apiProviders: ApiProviderInfo[];
  onSaveApiTool: (tool: ApiToolConfig) => Promise<void>;
}

const FIELD =
  'flex-1 min-w-0 bg-black/60 border border-white/20 rounded px-3 py-2 text-[11px] font-mono text-white/90 ' +
  'placeholder:text-white/25 focus:outline-none focus:border-white/60 transition-colors';
const BUTTON =
  'shrink-0 px-3 py-2 border border-white/30 rounded text-[10px] tracking-widest font-display uppercase text-white/70 ' +
  'hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40 flex items-center gap-2';
const LABEL = 'text-[9px] text-white/50 tracking-widest font-display uppercase mb-1.5 flex items-center gap-2';

type Status = { ok: boolean; text: string } | null;

/** "AIza...f3Qk": enough to tell keys apart, never the key itself. */
export function masked(key: string): string {
  const k = key.trim();
  if (!k) return 'not set';
  return k.length <= 8 ? '••••' : `${k.slice(0, 4)}…${k.slice(-4)}`;
}

function KeyField({
  label, value, placeholder, required, plain, help, onSave, onTest
}: {
  label: string;
  value: string;
  placeholder: string;
  required?: boolean;
  /** Not a secret (an address): shown as typed, no masking. */
  plain?: boolean;
  help: React.ReactNode;
  onSave: (key: string) => Promise<void>;
  onTest?: (key: string) => Promise<string>;
}) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(value), [value]);
  const changed = draft.trim() !== value.trim();

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await onSave(draft.trim());
      setStatus({ ok: true, text: draft.trim() ? 'Saved.' : 'Removed.' });
    } catch (e: any) {
      setStatus({ ok: false, text: e?.message || 'That could not be saved.' });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    if (!onTest) return;
    setBusy(true);
    setStatus(null);
    try {
      setStatus({ ok: true, text: await onTest(draft.trim()) });
    } catch (e: any) {
      setStatus({ ok: false, text: e?.message || 'That key did not work.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-white/15 rounded-lg bg-black/40 px-4 py-4">
      <div className={LABEL}>
        <KeyRound className="w-3 h-3" aria-hidden="true" />
        {label}
        <span className={required ? 'text-amber-300/80' : 'text-white/30'}>{required ? 'required' : 'optional'}</span>
        <span className="ml-auto font-mono normal-case tracking-normal text-white/40">{plain ? value || 'not set' : masked(value)}</span>
      </div>
      <div className="flex gap-2">
        <input
          type={shown || plain ? 'text' : 'password'}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setStatus(null); }}
          placeholder={placeholder}
          className={FIELD}
          spellCheck={false}
          autoComplete="off"
          aria-label={label}
        />
        {!plain && (
          <button onClick={() => setShown(!shown)} className={BUTTON} aria-label={shown ? 'Hide key' : 'Show key'}>
            {shown ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          </button>
        )}
        {onTest && (
          <button onClick={test} disabled={busy || !draft.trim()} className={BUTTON}>
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : null}Test
          </button>
        )}
        <button onClick={save} disabled={busy || !changed} className={BUTTON}>
          <Check className="w-3 h-3" />Save
        </button>
      </div>
      {status && (
        <p role="status" className={`text-[10px] font-mono mt-2 ${status.ok ? 'text-emerald-300/90' : 'text-red-300/90'}`}>
          {status.text}
        </p>
      )}
      <div className="text-[9px] text-white/35 font-mono mt-2 leading-relaxed">{help}</div>
    </div>
  );
}

async function testGeminiKey(key: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: key });
  const pager = await ai.models.list({ config: { pageSize: 50 } });
  const names = pager.page.map((m: any) => String(m.name || ''));
  const live = names.some((n) => n.includes('live') || n.includes('native-audio'));
  return `This key works${live ? ', and it can use the Live voice models' : ''}. Save it to use it.`;
}

async function testMem0Key(key: string): Promise<string> {
  const res = await fetch('/api/mem0/ping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey: key })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'mem0 did not accept that key.');
  return 'This key works. Save it to use it.';
}

/** READ ONLY: asks the app's own server, which reads the Canvas profile with a GET (server/canvas.ts). */
async function testCanvas(url: string, token: string): Promise<string> {
  if (!url.trim()) throw new Error('Save your Canvas address first.');
  const res = await fetch('/api/canvas/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ what: 'profile', url, token })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Canvas did not accept that token.');
  return `This token works${data.result?.name ? `: Canvas knows you as ${data.result.name}` : ''}. Read only. Save it to use it.`;
}

export default function KeysTab({ settings, onSave, apiTools, apiProviders, onSaveApiTool }: Props) {
  const keyed = apiTools.filter((tool) => apiProviders.find((p) => p.id === tool.provider)?.requiresKey !== false);
  const backups = settings.backupKeys;
  const [adding, setAdding] = useState(false);

  /** Saves backup `i` (a new one past the end); an empty key removes it. */
  const saveBackup = (i: number) => async (key: string) => {
    const next = [...backups];
    if (i >= next.length) {
      if (key) next.push(key);
      setAdding(false);
    } else if (key) next[i] = key;
    else next.splice(i, 1);
    await onSave({ ...settings, backupKeys: next.slice(0, MAX_BACKUP_KEYS) });
  };

  return (
    <div className="w-full max-w-3xl h-full max-h-[70vh] px-4 flex flex-col">
      <div className="border border-white/20 bg-black/50 backdrop-blur-sm rounded-lg shadow-[0_0_15px_rgba(255,255,255,0.05)] flex flex-col overflow-hidden h-full">
        <div className="text-[10px] text-white/70 tracking-widest px-4 py-3 border-b border-white/20 font-display flex justify-between items-center shrink-0">
          <span>SYS // KEYS</span>
          <span className="text-white/40">
            {geminiKeys(settings).length ? `GEMINI READY · ${geminiKeys(settings).length} KEY${geminiKeys(settings).length === 1 ? '' : 'S'}` : 'GEMINI KEY NEEDED'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar px-4 py-4 space-y-4">
          <KeyField
            label="Gemini API Key"
            value={settings.geminiKey}
            placeholder="Paste your Gemini key"
            required
            onSave={(key) => onSave({ ...settings, geminiKey: key })}
            onTest={testGeminiKey}
            help={
              <>
                Powers the voice, screen reading, memory and research. Free from Google AI Studio:{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white inline-flex items-center gap-1">
                  aistudio.google.com/apikey <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                </a>
              </>
            }
          />

          <div className="border border-white/15 rounded-lg bg-black/40 px-4 py-4">
            <div className={LABEL}>
              <KeyRound className="w-3 h-3" aria-hidden="true" />
              Backup Gemini keys
              <span className="text-white/30">optional</span>
              <span className="ml-auto font-mono normal-case tracking-normal text-white/40">
                {backups.length} of {MAX_BACKUP_KEYS}
              </span>
            </div>
            <p className="text-[9px] text-white/35 font-mono leading-relaxed">
              When a key runs out of quota, or Google refuses it, the next one takes over by itself: the main key first,
              then these in order. A key that ran out rests 15 minutes. Keys made in different Google Cloud projects
              each have their own quota; keys in the same project share one.
            </p>
            <div className="space-y-3 mt-3">
              {backups.map((key, i) => (
                <KeyField
                  key={i}
                  label={`Backup key ${i + 1}`}
                  value={key}
                  placeholder="Paste another Gemini key"
                  onSave={saveBackup(i)}
                  onTest={testGeminiKey}
                  help="Clear it and Save to remove it."
                />
              ))}
              {adding && (
                <KeyField
                  label={`Backup key ${backups.length + 1}`}
                  value=""
                  placeholder="Paste another Gemini key"
                  onSave={saveBackup(backups.length)}
                  onTest={testGeminiKey}
                  help="From aistudio.google.com/apikey, like the main key."
                />
              )}
            </div>
            {!adding && backups.length < MAX_BACKUP_KEYS && (
              <button onClick={() => setAdding(true)} className={`${BUTTON} mt-3`}>
                <Plus className="w-3 h-3" />Add backup key
              </button>
            )}
          </div>

          <div className="border border-white/15 rounded-lg bg-black/40 px-4 py-4 space-y-3">
            <div className={LABEL}>
              <BookOpen className="w-3 h-3" aria-hidden="true" />
              Canvas
              <span className="text-emerald-300/80">read only</span>
              <span className="text-white/30">optional</span>
            </div>
            <p className="text-[9px] text-white/50 font-mono leading-relaxed">
              Lets the assistant read your school's Canvas: courses and grades, what's due, missing work and announcements.
              It can only read. Every request the app sends to Canvas is a read, the assistant has no tool that can
              send anything, and its browser cannot open Canvas at all, so nothing is ever submitted, posted or changed.
            </p>
            <KeyField
              label="Canvas address"
              plain
              value={settings.canvasUrl}
              placeholder="https://yourschool.instructure.com"
              onSave={async (url) => onSave({ ...settings, canvasUrl: url ? canvasOrigin(url) : '' })}
              help="Your school's Canvas web address. Pasting any Canvas page from your browser works too."
            />
            <KeyField
              label="Canvas access token"
              value={settings.canvasToken}
              placeholder="Paste a Canvas access token"
              onSave={(token) => onSave({ ...settings, canvasToken: token })}
              onTest={(token) => testCanvas(settings.canvasUrl, token)}
              help="In Canvas: Account, Settings, then + New access token. Canvas tokens can't be limited to reading, so keep it private like a password; the app itself only ever reads."
            />
          </div>

          <KeyField
            label="mem0 API Key"
            value={settings.mem0Key}
            placeholder="m0-... (leave blank for local memory only)"
            onSave={(key) => onSave({ ...settings, mem0Key: key })}
            onTest={testMem0Key}
            help="Adds cloud recall on top of the local memory. Memory works without it."
          />

          <div className="border border-white/15 rounded-lg bg-black/40 px-4 py-4">
            <div className={LABEL}>
              <KeyRound className="w-3 h-3" aria-hidden="true" />
              Connected API keys
              <span className="ml-auto font-mono normal-case tracking-normal text-white/40">{keyed.length}</span>
            </div>
            {keyed.length === 0 ? (
              <p className="text-[10px] text-white/40 font-mono leading-relaxed">
                Services you connect in the API tab (weather, web search and so on) keep their keys here too.
              </p>
            ) : (
              <div className="space-y-3">
                {keyed.map((tool) => {
                  const provider = apiProviders.find((p) => p.id === tool.provider);
                  return (
                    <KeyField
                      key={tool.id}
                      label={`${tool.name}${provider ? ` · ${provider.label}` : ''}`}
                      value={tool.apiKey || ''}
                      placeholder={provider?.keyHint || 'API key'}
                      onSave={(key) => onSaveApiTool({ ...tool, apiKey: key })}
                      help="Used only for this connection's requests."
                    />
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[9px] text-white/35 font-mono leading-relaxed">
            Keys are saved only on this PC, in your Windows profile folder (%APPDATA%\JARVIS-Public), and are sent only to
            their own service. Nothing is built into the app: every user brings their own.
          </p>
        </div>
      </div>
    </div>
  );
}
