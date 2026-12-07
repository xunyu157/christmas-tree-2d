/** The colour each sticker has when none is chosen; mirrors the engine's own defaults closely enough for a thumbnail. */
const DEFAULT_COLOR: Readonly<Record<string, string>> = {
  light: '#fffaf0',
  star: '#f5dfae',
  bow: '#f08fb8',
  bell: '#f2c867',
  gift: '#9db8f2',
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
    </svg>
  );
}
