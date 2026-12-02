import { describe, expect, it } from 'vitest';
import { seasonalMapScale, seasonalPalettes } from './seasonalMapScale';

const values = (...rows: (number | null)[]) => new Map(rows.map((value,index)=>[String(index),value]));

describe('Seasonal map color scales', ()=>{
  it('keeps forecast-year colors stable and excludes missing observations',()=>{
    const data = values(null, 0, 5, 20);
    const year = seasonalMapScale(data,[0,40],false,{palette:'teal',mode:'year'});
    const next = seasonalMapScale(values(1, 5, 35),[0,40],false,{palette:'teal',mode:'year'});
    expect(year.color(5)).toBe(next.color(5));
    expect(year.color(0)).toBe(seasonalPalettes.teal.colors[0]);
    expect(year.color(null)).toBe('#a9adb0');
    expect(year.count).toBe(3);
    expect(seasonalMapScale(values(null),[0,40],false,{palette:'teal',mode:'year'}).count).toBe(0);
  });

  it('applies actual period bounds and clips custom colors at both ends',()=>{
    const data = values(5,10,20);
    const period = seasonalMapScale(data,[0,40],false,{palette:'ocean',mode:'period'});
    expect(period.limits).toEqual([5,20]);
    const custom = seasonalMapScale(data,[0,40],false,{palette:'ocean',mode:'custom',limits:[8,12]});
    expect(custom.color(5)).toBe(seasonalPalettes.ocean.colors[0]);
    expect(custom.color(20)).toBe(seasonalPalettes.ocean.colors.at(-1));
  });

  it('keeps tied quantiles together and uses distinct diverging colors around zero',()=>{
    const sequential=seasonalMapScale(values(0,0,2,3,5,30),[0,40],false,{palette:'viridis',mode:'quantile'});
    expect(sequential.color(0)).toBe(seasonalPalettes.viridis.colors[0]);
    expect(sequential.color(30)).toBe(seasonalPalettes.viridis.colors.at(-1));
    expect(sequential.gradient).toContain('0% 10%');
    const difference=seasonalMapScale(values(-8,-2,0,2,8),[-10,10],true,{palette:'coast',mode:'quantile'});
    expect(difference.limits).toEqual([-8,8]);
    const negativeColor = seasonalPalettes.coast.colors.indexOf(difference.color(-8));
    const positiveColor = seasonalPalettes.coast.colors.indexOf(difference.color(8));
    expect(negativeColor).toBeGreaterThanOrEqual(0);
    expect(negativeColor + positiveColor).toBe(9);
    expect(difference.color(-2)).not.toBe(difference.color(2));
    expect(difference.color(0)).not.toBe(difference.color(2));
  });

  it('uses log magnitude for signed data while preserving zero and endpoints',()=>{
    const data=values(-100,-5,0,5,100);
    const linear=seasonalMapScale(data,[-100,100],true,{palette:'balance',mode:'year'});
    const log=seasonalMapScale(data,[-100,100],true,{palette:'balance',mode:'log'});
    expect(log.color(0)).toBe(linear.color(0));
    expect(log.color(5)).not.toBe(linear.color(5));
    expect(log.color(-5)).not.toBe(log.color(5));
    expect(log.color(100)).toBe(linear.color(100));
    expect(log.color(-100)).toBe(linear.color(-100));
    expect(log.limits).toEqual([-100,100]);
  });
});
