import { describe, expect, it } from 'vitest';
import { dateNumber as day, dateText, timeSlice } from './imputationTime';
const bounds = [day('2020-01-30'), day('2021-01-02')] as const;
describe('optional calendar stepping',()=>{
  it('preserves the full range when disabled',()=>expect(timeSlice(day('2020-04-01'),'range',...bounds)).toEqual(bounds));
  it('uses leap-month boundaries and clips partial periods',()=>{
    expect(timeSlice(day('2020-02-01'),'monthly',...bounds).map(dateText)).toEqual(['2020-02-01','2020-02-29']);
    expect(timeSlice(bounds[0],'monthly',...bounds).map(dateText)).toEqual(['2020-01-30','2020-01-31']);
    expect(timeSlice(bounds[1],'yearly',...bounds).map(dateText)).toEqual(['2021-01-01','2021-01-02']);
  });
  it('uses Monday weeks and clamps a cursor after range changes',()=>{
    expect(timeSlice(day('2020-02-09'),'weekly',...bounds).map(dateText)).toEqual(['2020-02-03','2020-02-09']);
    expect(timeSlice(day('2025-01-01'),'daily',...bounds)).toEqual([bounds[1],bounds[1]]);
  });
});
