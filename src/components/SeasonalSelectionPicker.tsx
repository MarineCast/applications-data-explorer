import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  options: { id: string; name: string; content: ReactNode; description?: ReactNode }[];
  selected: string[];
  summary: string;
  labelId: string;
  groupLabel: string;
  selectAllLabel: string;
  allowEmpty?: boolean;
  controls?: ReactNode;
  className?: string;
  onChange: (ids: string[]) => void;
}

export default function SeasonalSelectionPicker({ options, selected, summary, labelId, groupLabel, selectAllLabel, allowEmpty, controls, className = '', onChange }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const summaryId = useId();
  const allSelected = selected.length === options.length;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return <div className={`seasonal-year-picker ${className}`} ref={root} onKeyDown={event=>{
    if (open && event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }}>
    <button type="button" ref={trigger} aria-labelledby={labelId}
      aria-describedby={summaryId} aria-expanded={open} aria-controls={open?optionsId:undefined}
      onClick={()=>setOpen(!open)}>
      <span id={summaryId}>{summary}</span>
      <ChevronDown size={14} aria-hidden="true"/>
    </button>
    {open&&<div id={optionsId} className="seasonal-year-options" role="group" aria-label={groupLabel}>
      <div className="seasonal-year-options-heading">
        <span>{selected.length} of {options.length} selected</span>
        <button type="button" aria-disabled={allSelected} onClick={()=>{
          if (!allSelected) onChange([...selected,...options.filter(option=>!selected.includes(option.id)).map(option=>option.id)]);
        }}>{selectAllLabel}</button>
        {allowEmpty&&<button type="button" disabled={!selected.length} onClick={()=>onChange([])}>Deselect all</button>}
      </div>
      {controls}
      <div className="seasonal-year-list">
        {options.map(({id,name,content,description}, index)=>{
          const active = selected.includes(id);
          const descriptionId = description ? `${optionsId}-description-${index}` : undefined;
          return <label key={id} data-selected={active}>
            <input type="checkbox" aria-label={name} aria-describedby={descriptionId}
              checked={active} disabled={!allowEmpty&&active&&selected.length===1}
              onChange={event=>onChange(event.target.checked?[...selected,id]:selected.filter(value=>value!==id))}/>
            {description ? <span className="seasonal-option-copy">
              {content}<span id={descriptionId}>{description}</span>
            </span> : content}
          </label>;
        })}
      </div>
      <div className="seasonal-year-options-footer"><button type="button" onClick={close}>Done</button></div>
    </div>}
  </div>;
}
