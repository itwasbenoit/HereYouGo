import type { Action } from '../lib/planner.ts'

export function ChipDeck({ actions, onPick, compact }: { actions: Action[]; onPick: (a: Action) => void; compact?: boolean }) {
  return (
    <ul className={`deck${compact ? ' deck-s' : ''}`}>
      {actions.map((a) => {
        const live = a.status === 'ready'
        return (
          <li key={a.id}>
            <button
              type="button"
              className={`chip ${a.status === 'ready' ? a.tone : 'off'}${a.recommended ? ' rec' : ''}`}
              disabled={!live}
              onClick={() => onPick(a)}
              aria-label={`${a.eyebrow} ${a.title}. ${a.headline}. ${a.detail}${a.recommended ? '. Best pick' : ''}`}
            >
              <span className="sw">
                <small>{a.eyebrow}</small>
                <b>{a.title}</b>
                {a.recommended && <span className="tag">Best pick</span>}
              </span>
              <span className="lab"><b>{a.headline}</b>{a.detail}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
