import { useState } from 'react';

export default function SeasonalScaleLimits({ limits, difference, onApply }: {
  limits: [number, number]; difference: boolean; onApply: (limits: [number, number])=>void;
}) {
  const [lower, setLower] = useState(String(limits[0]));
  const [upper, setUpper] = useState(String(limits[1]));
  const [invalid, setInvalid] = useState(false);

  return <form className="seasonal-scale-limits" onSubmit={event=>{
    event.preventDefault();
    const min = difference ? -Number(upper) : Number(lower);
    const max = Number(upper);
    const valid = upper.trim()!=='' && (difference||lower.trim()!=='') && Number.isFinite(min) &&
      Number.isFinite(max) && (difference||min>=0) && min<max;
    setInvalid(!valid);
    if (valid) onApply([min,max]);
  }}>
    {!difference&&<label>Minimum<input type="number" step="any" min="0" required value={lower}
      onChange={event=>{setLower(event.target.value);setInvalid(false);}}/></label>}
    <label>{difference?'Maximum magnitude (±)':'Maximum'}<input type="number" step="any" min="0" required value={upper}
      onChange={event=>{setUpper(event.target.value);setInvalid(false);}}/></label>
    {invalid&&<p role="alert">{difference?'Enter a maximum magnitude greater than zero.':'Enter a minimum below the maximum.'}</p>}
    <button type="submit">Apply limits</button>
  </form>;
}
