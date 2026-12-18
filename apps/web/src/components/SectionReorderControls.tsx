import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";

interface SectionReorderControlsProps {
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  dragTitle: string;
  moveUpTitle: string;
  moveDownTitle: string;
  label?: string;
}

export function SectionReorderControls({
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  dragTitle,
  moveUpTitle,
  moveDownTitle,
  label,
}: SectionReorderControlsProps) {
  return (
    <div className="section-reorder-controls" title={dragTitle}>
      <span className="section-drag-grip" aria-hidden="true">
        <GripVertical size={15} />
      </span>
      {label && <span className="section-reorder-label">{label}</span>}
      <button
        type="button"
        className="m3-btn m3-icon-btn"
        style={{ width: 28, height: 28, minHeight: 28 }}
        disabled={!canMoveUp}
        onClick={onMoveUp}
        title={moveUpTitle}
        aria-label={moveUpTitle}
      >
        <ArrowUp size={13} />
      </button>
      <button
        type="button"
        className="m3-btn m3-icon-btn"
        style={{ width: 28, height: 28, minHeight: 28 }}
        disabled={!canMoveDown}
        onClick={onMoveDown}
        title={moveDownTitle}
        aria-label={moveDownTitle}
      >
        <ArrowDown size={13} />
      </button>
    </div>
  );
}
