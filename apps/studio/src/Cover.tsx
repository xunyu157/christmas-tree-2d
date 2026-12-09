import { Flake, Holly } from './NoteCard';

interface Props {
  /** Who the card is for; empty when the maker did not say. */
  to: string;
  /** Who it is from; empty when the maker did not say. */
  from: string;
  onOpen: () => void;
}

/**
 * The front of the card, which is what whoever receives it sees first. Nothing
 * is painted until they open it, so the tree is drawn before their eyes and not
 * while they are still finding the page.
 */
export function Cover({ to, from, onOpen }: Props) {
  return (
    <button type="button" className="cover" onClick={onOpen}>
      <span className="cover-card">
        <Holly />
        <Flake className="flake a" />
        <Flake className="flake b" />
        <span className="cover-title">圣诞快乐</span>
        <span className="cover-to">{to ? `送给 ${to}` : '有人送了你一棵圣诞树'}</span>
        <span className="cover-open">点一下拆开</span>
        <span className="cover-hint">看它一笔一笔画出来</span>
        {from && <span className="cover-from">—— {from}</span>}
        <span className="cover-foot" />
      </span>
    </button>
  );
}
