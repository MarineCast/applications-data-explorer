import { colorForScale, createColorScale, palettes } from './colorScale';

export const seasonalPalettes = {
  teal: { name: 'Teal', colors: ['#e4f0f1','#d2e8eb','#badce0','#9ecfd6','#7fc0c9','#5cabb7','#4299a6','#308794','#217582','#16616d'] },
  ocean: palettes.ocean,
  viridis: palettes.viridis,
  warm: palettes.warm,
  coast: { name: 'Orange to teal', colors: ['#9d5119','#b86523','#d08342','#e8ab74','#f6e4d5','#dceff0','#8fced3','#55a8b3','#308793','#16616d'] },
  balance: palettes.balance,
};
export type SeasonalPalette = keyof typeof seasonalPalettes;
export const seasonalScaleModes = {
  year: 'Forecast-year range',
  period: 'Period min–max',
  quantile: 'Period quantiles',
  log: 'Log (forecast-year range)',
  custom: 'Custom limits',
} as const;
export type SeasonalScaleMode = keyof typeof seasonalScaleModes;
export interface SeasonalColorSettings {
  palette: SeasonalPalette;
  mode: SeasonalScaleMode;
  limits?: [number, number];
}

const unitRange = createColorScale(new Map([['lower',0],['upper',1]]), 'ocean', 'minmax');
const missing = '#a9adb0';

export function seasonalMapScale(values: ReadonlyMap<string, number | null>, year: [number, number], difference: boolean, settings: SeasonalColorSettings) {
  const { colors } = seasonalPalettes[settings.palette];
  const ramp = { ...unitRange, colors };
  const distribution = createColorScale(values, 'ocean', 'minmax');
  const min = distribution.edges[0];
  const max = distribution.edges.at(-1)!;
  const extent = Math.max(Math.abs(min), Math.abs(max));
  const period: [number, number] = difference ? [-extent,extent] : [min,max];
  const {mode,limits:custom} = settings;
  const limits = mode==='period'||mode==='quantile' ? period : mode==='custom'&&custom ? custom : year;
  const transform = (value: number) => mode==='log' ? Math.sign(value)*Math.log1p(Math.abs(value)) : value;
  const [lower, upper] = limits.map(transform);

  // Difference maps classify magnitudes with mirrored thresholds, so the same
  // change in either direction receives the same color strength.
  const quantiles = mode==='quantile' ? createColorScale(
    difference ? new Map([...values].map(([key,value])=>[key,value===null?null:Math.abs(value)])) : values,
    'ocean','quantile',
  ).edges : [];
  const breaks = difference ? quantiles.filter((_,index)=>index%2===0) : quantiles;
  const binCount = difference ? 5 : 10;

  const color = (value?: number | null) => {
    if (value==null || !Number.isFinite(value) || !distribution.count) return missing;
    if (difference && value===0) return colorForScale(.5,ramp);
    if (mode==='quantile') {
      const search = breaks.slice(1,-1).findIndex(edge=>(difference?Math.abs(value):value)<=edge);
      const bin = breaks[0]===breaks.at(-1) ? Math.floor(binCount/2) : search<0 ? binCount-1 : search;
      return colors[difference ? value<0 ? 4-bin : 5+bin : bin];
    }
    const fraction = lower===upper ? difference ? .5 : min===0 ? 0 : .5 : (transform(value)-lower)/(upper-lower);
    return colorForScale(fraction,ramp);
  };

  const stops = mode==='quantile'
    ? colors.map((swatch, index)=>`${swatch} ${index*10}% ${(index+1)*10}%`)
    : colors;
  return {
    color, limits, count:distribution.count,
    gradient:`linear-gradient(to right, ${stops.join(', ')})`,
  };
}
