import { describe, expect, it } from 'vitest';
import { category, type Observation } from './imputation';
const row: Observation = {event_id:'a',source:'TWM',native_date:'2010-01-01',ecotype_detail:'UNKNOWN',latitude:48,longitude:-123};
describe('imputation map semantics', () => {
  it('never overwrites observed labels with predictions', () => {
    expect(category({...row,ecotype_detail:'SRKW'}, {event_id:'a',srkw:.1,transient:.9})).toBe('srkw');
    expect(category({...row,ecotype_detail:'MIXED'})).toBe('other');
  });
  it('keeps missing weights unknown and mixed predictions distinct', () => {
    expect(category(row)).toBe('unknown');
    expect(category(row,{event_id:'a',srkw:.5,transient:.5})).toBe('uncertain');
    expect(category(row,{event_id:'a',srkw:.8,transient:.2})).toBe('srkw');
    expect(category(row,{event_id:'a',srkw:.1,transient:.9})).toBe('transient');
  });
  it('recognizes independent specialist conflicts without normalizing', () => {
    expect(category(row,{event_id:'a',srkw:.8,transient:.9})).toBe('uncertain');
    expect(category(row,{event_id:'a',srkw:.1,transient:.2})).toBe('uncertain');
  });
});
