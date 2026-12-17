import React from 'react';
import {AppState} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import {useTimeSlotPauseStatus} from '../UseTimeSlotPauseStatus.hook';

const at = (hour: number, minute: number) =>
  new Date(2026, 5, 15, hour, minute, 0);

let mockSlots: any[] = [];
jest.mock('../../redux/store/hooks', () => ({useAppSelector: () => mockSlots}));
jest.mock('../../redux/automatedEmergency/selectors', () => ({
  automatedEmergencyActiveTimeSlots: jest.fn(),
}));

describe('useTimeSlotPauseStatus', () => {
  let paused: boolean;
  let renderer: ReactTestRenderer;
  let onAppState: (state: string) => void;

  const Probe = () => {
    paused = !!useTimeSlotPauseStatus().isSlotPause;
    return null;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(at(9, 59));
    const day = at(9, 59).getDay();
    mockSlots = [
      {
        startDay: [day],
        endDay: [day],
        startTime: at(10, 0),
        endTime: at(11, 0),
      },
    ];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _event: string,
      listener: any,
    ) => {
      onAppState = listener;
      return {remove: jest.fn()};
    }) as any);
    act(() => {
      renderer = create(<Probe />);
    });
  });

  afterEach(() => {
    act(() => renderer.unmount());
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('notices a pause starting and ending without a store change', () => {
    expect(paused).toBe(false);
    act(() => {
      jest.advanceTimersByTime(2 * 60000);
    });
    expect(paused).toBe(true);
    act(() => {
      jest.advanceTimersByTime(60 * 60000);
    });
    expect(paused).toBe(false);
  });

  it('checks again when the app returns to the foreground', () => {
    jest.setSystemTime(at(10, 30));
    act(() => onAppState('active'));
    expect(paused).toBe(true);
  });
});
