import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { PERSONAS, PersonaId } from '../lib/persona';

interface Props {
  /** The current choice; empty on first launch. */
  current: PersonaId | '';
  onPick: (id: PersonaId) => void;
  /** Absent on first launch: a choice has to be made. */
  onClose?: () => void;
}

/** "Who should answer?" JARVIS (male voice) or FRIDAY (female voice). Asked once; switchable any time after. */
export default function PersonaPicker({ current, onPick, onClose }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="persona-title"
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.15 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl border border-white/20 bg-black/90 rounded-lg shadow-[0_0_40px_rgba(255,255,255,0.08)] p-6"
      >
        <div className="flex justify-between items-center border-b border-white/20 pb-2 mb-5">
          <span id="persona-title" className="text-[10px] text-white/70 tracking-widest font-display uppercase">
            SYS // WHO SHOULD ANSWER?
          </span>
          {onClose && (
            <button onClick={onClose} aria-label="Close" className="text-white/40 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div role="radiogroup" aria-label="Assistant" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {PERSONAS.map((p) => {
            const selected = current === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onPick(p.id)}
                className={`text-left rounded-lg border px-5 py-5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                  selected ? 'border-white/80 bg-white/10' : 'border-white/20 hover:border-white/50 hover:bg-white/5'
                }`}
              >
                <span className="block text-xl tracking-[0.3em] font-display font-bold text-white">{p.name.replace(/\.$/, '')}</span>
                <span className="block text-[9px] tracking-widest font-display uppercase text-white/50 mt-2">
                  {p.pronoun === 'he' ? 'Male voice' : 'Female voice'}
                </span>
                <span className="block text-[10px] font-mono text-white/60 mt-3 leading-relaxed">{p.blurb}</span>
                <span className="block text-[9px] font-mono text-white/35 mt-3">Wake word: "Hey {p.wakeWord}"</span>
              </button>
            );
          })}
        </div>

        <p className="text-[9px] text-white/35 font-mono mt-4 leading-relaxed">
          You can switch any time: click the name at the top left, or open Settings.
        </p>
      </motion.div>
    </motion.div>
  );
}
