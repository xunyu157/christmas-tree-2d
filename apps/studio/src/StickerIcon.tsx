/** The colour each sticker has when none is chosen; mirrors the engine's own defaults closely enough for a thumbnail. */
const DEFAULT_COLOR: Readonly<Record<string, string>> = {
  light: '#fffaf0',
  star: '#f5dfae',
  bow: '#f08fb8',
  bell: '#f2c867',
  gift: '#9db8f2',
  cane: '#e0465a',
  stocking: '#d8404f',
  gingerbread: '#c98a52',
  snowflake: '#eaf3ff',
  pinecone: '#8a5a3c',
  candle: '#fff1d6',
};

interface Props {
  sticker: string;
  color?: string | undefined;
}

/**
 * A small flat picture of a sticker, for the tray and for the one being
 * carried. The real thing is painted by the engine in the theme's medium;
 * this only has to be recognisable.
 */
export function StickerIcon({ sticker, color }: Props) {
  const fill = color ?? DEFAULT_COLOR[sticker] ?? '#ffffff';
  return (
    <svg viewBox="-50 -50 100 100" className="sticker-icon" aria-hidden="true">
      {sticker === 'light' && (
        <>
          <circle r="46" fill={fill} opacity="0.28" />
          <circle r="30" fill={fill} opacity="0.55" />
          <circle r="19" fill="#ffffff" />
        </>
      )}
      {sticker === 'star' && (
        <polygon
          fill={fill}
          points="0,-46 12,-15 45,-14 19,6 28,38 0,20 -28,38 -19,6 -45,-14 -12,-15"
          strokeLinejoin="round"
        />
      )}
      {sticker === 'bow' && (
        <g fill={fill}>
          <polygon points="0,0 -20,-20 -46,-27 -52,-2 -44,22 -20,14" />
          <polygon points="0,0 20,-20 46,-27 52,-2 44,22 20,14" />
          <polygon points="-2,4 -14,8 -32,46 -20,40 -12,48" />
          <polygon points="2,4 14,8 32,46 20,40 12,48" />
          <circle r="10" />
        </g>
      )}
      {sticker === 'bell' && (
        <g fill={fill}>
          <circle cy="-42" r="8" />
          <circle cy="38" r="9" />
          <path d="M-7,-36 Q-22,-32 -24,-8 Q-25,10 -42,20 L42,20 Q25,10 24,-8 Q22,-32 7,-36 Z" />
          <rect x="-49" y="20" width="98" height="11" rx="4" />
        </g>
      )}
      {sticker === 'gift' && (
        <>
          <rect x="-38" y="-20" width="76" height="62" fill={fill} />
          <rect x="-45" y="-38" width="90" height="20" fill={fill} />
          <rect x="-8" y="-38" width="16" height="80" fill="#f5dfae" />
        </>
      )}
      {sticker === 'cane' && (
        <>
          <path d="M14,46 V-14 A20,20 0 0 0 -26,-14 V-6" fill="none" stroke="#fffaf0" strokeWidth="15" strokeLinecap="round" />
          <path d="M14,46 V-14 A20,20 0 0 0 -26,-14 V-6" fill="none" stroke={fill} strokeWidth="15" strokeDasharray="9 11" />
        </>
      )}
      {sticker === 'stocking' && (
        <>
          <path d="M-14,-30 H20 V14 L24,30 L14,46 L-30,47 L-47,40 L-46,22 L-30,13 L-14,8 Z" fill={fill} strokeLinejoin="round" />
          <rect x="-22" y="-47" width="51" height="20" rx="5" fill="#fffaf0" />
          <path d="M-26,13 L-22,46 L-34,46 L-46,39 L-45,23 L-33,15 Z" fill="#fffaf0" />
          <path d="M0,22 L22,20 L23,31 L13,45 L-2,45 Z" fill="#fffaf0" />
        </>
      )}
      {sticker === 'gingerbread' && (
        <>
          <g fill={fill}>
            <circle cy="-30" r="17" />
            <path d="M7,-16 L36,-20 L42,-8 L14,0 V12 L30,40 L16,48 L0,24 L-16,48 L-30,40 L-14,12 V0 L-42,-8 L-36,-20 L-7,-16 Z" strokeLinejoin="round" />
          </g>
          <g fill="#fffaf0">
            <circle cy="-5" r="3.5" />
            <circle cy="8" r="3.5" />
            <circle cx="-6.5" cy="-33" r="2.6" />
            <circle cx="6.5" cy="-33" r="2.6" />
          </g>
        </>
      )}
      {sticker === 'snowflake' && (
        <g stroke={fill} strokeWidth="7" strokeLinecap="round" fill="none">
          {[0, 60, 120].map((turn) => (
            <g key={turn} transform={`rotate(${turn})`}>
              <path d="M0,-46 V46" />
              <path d="M0,-28 L-13,-41 M0,-28 L13,-41 M0,28 L-13,41 M0,28 L13,41" strokeWidth="5.5" />
            </g>
          ))}
        </g>
      )}
      {sticker === 'pinecone' && (
        <>
          <path d="M0,-38 C26,-38 34,-12 28,10 C22,30 10,44 0,46 C-10,44 -22,30 -28,10 C-34,-12 -26,-38 0,-38 Z" fill={fill} />
          <g fill="#c79a6c">
            {[
              [-20, -20], [0, -20], [20, -20], [-10, -3], [10, -3], [-15, 13], [0, 13], [15, 13], [-7, 28], [7, 28],
            ].map(([x, y]) => (
              <path key={`${x},${y}`} d={`M${x! - 7.5},${y! - 5} H${x! + 7.5} L${x! + 6},${y! + 4} L${x},${y! + 8.5} L${x! - 6},${y! + 4} Z`} />
            ))}
          </g>
          <path d="M-20,-30 L-10,-42 H10 L20,-30 L10,-25 L0,-30 L-10,-25 Z" fill="#fffaf0" strokeLinejoin="round" />
        </>
      )}
      {sticker === 'candle' && (
        <>
          <circle cy="-31" r="17" fill="#ffc862" opacity="0.35" />
          <path d="M0,-42 C7,-33 8,-27 0,-22 C-8,-27 -7,-33 0,-42 Z" fill="#ffd98a" />
          <rect x="-10" y="-16" width="20" height="50" rx="3" fill={fill} />
          <path d="M-22,33 H22 L17,43 H-17 Z" fill="#f5dfae" />
        </>
      )}
    </svg>
  );
}
