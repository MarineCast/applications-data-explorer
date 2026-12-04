import { useState } from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ImputationTimeStepper from './ImputationTimeStepper';
import { timeSlice } from '../data/imputationTime';
afterEach(()=>{cleanup();vi.useRealTimers();});
function Player(){const [day,setDay]=useState(0);return <ImputationTimeStepper grain="daily" window={[0,3]} slice={timeSlice(day,'daily',0,3)} onGrain={()=>{}} onCursor={setDay}/>;}
it('plays at selected speed, pauses, stops at end and restarts',()=>{
  vi.useFakeTimers();render(<Player/>);
  fireEvent.change(screen.getByLabelText('Playback speed'),{target:{value:'500'}});
  fireEvent.click(screen.getByRole('button',{name:'Play animation'}));
  act(()=>vi.advanceTimersByTime(500));expect(screen.getByText('1970-01-02')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Pause animation'}));
  act(()=>vi.advanceTimersByTime(1000));expect(screen.getByText('1970-01-02')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Play animation'}));
  act(()=>vi.advanceTimersByTime(500));act(()=>vi.advanceTimersByTime(500));
  expect(screen.getByText('1970-01-04')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Play animation'})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Play animation'}));expect(screen.getByText('1970-01-01')).toBeInTheDocument();
});
it('disables animation for a window containing only one calendar period',()=>{
 render(<ImputationTimeStepper grain="monthly" window={[0,5]} slice={[0,5]} onGrain={()=>{}} onCursor={()=>{}}/>);
 expect(screen.getByRole('button',{name:'Play animation'})).toBeDisabled();
});
