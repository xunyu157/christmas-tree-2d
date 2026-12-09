/** A sprig of holly: two leaves and three berries. */
export function Holly() {
  const leaf = 'M0,0 C6,-10 14,-8 18,-16 C22,-8 32,-10 36,0 C32,10 22,8 18,16 C14,8 6,10 0,0 Z';
  return (
    <svg className="holly" viewBox="-44 -30 88 52" aria-hidden="true">
      <g fill="#2f7d4f" stroke="#1f5a37" strokeWidth="1.5" strokeLinejoin="round">
        <path d={leaf} transform="translate(-4 4) rotate(200)" />
        <path d={leaf} transform="translate(4 4) rotate(-20)" />
      </g>
      <g fill="#c8242f" stroke="#8f1620" strokeWidth="1.2">
        <circle cx="-6" cy="2" r="6.5" />
        <circle cx="6" cy="2" r="6.5" />
        <circle cx="0" cy="-7" r="6.5" />
      </g>
      <g fill="#fff" opacity="0.7">
        <circle cx="-8" cy="0" r="1.6" />
        <circle cx="4" cy="0" r="1.6" />
        <circle cx="-2" cy="-9" r="1.6" />
      </g>
    </svg>
  );
}

/** A six-armed snowflake, for the corners. */
export function Flake({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="-12 -12 24 24" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none">
        {[0, 60, 120].map((turn) => (
          <g key={turn} transform={`rotate(${turn})`}>
            <path d="M0,-10 V10 M-3,-7 L0,-4 L3,-7 M-3,7 L0,4 L3,7" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/**
 * The words found inside an ornament, shown as a small Christmas card: cream
 * paper edged in red and gold, holly at the top, a candy-striped foot.
 */
export function NoteCard({ text }: { text: string }) {
  return (
    <div className="note" role="status">
      <Holly />
      <Flake className="flake a" />
      <Flake className="flake b" />
      <p className="note-title">藏在这里的话</p>
      <p className="note-text">{text}</p>
      <p className="note-hint">点画面任意处收起</p>
      <div className="note-foot" />
    </div>
  );
}
