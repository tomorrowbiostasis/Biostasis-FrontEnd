import {createSelector} from '@reduxjs/toolkit';

import {ISpecificDateComponentItem} from '~/screens/SpecificTimePausedScreen/components/SpecificDateComponent/SpecificDateComponent';
import {convertTimestampToDate} from '~/services/Date.service';
import {RootState} from '../store';
import {IAutomatedEmergencyState} from './automatedEmergency.slice';

export const automatedEmergencySelector = (
  state: RootState,
): IAutomatedEmergencyState => state.automatedEmergency;

export const automatedEmergencyPausedDateSelector = (
  state: RootState,
): IAutomatedEmergencyState['pausedDate'] =>
  state.automatedEmergency.pausedDate;

export const smartDeviceSelector = (
  state: RootState,
): IAutomatedEmergencyState['smartDevice'] =>
  state.automatedEmergency.smartDevice;

// Deliberately not memoized: AutomatedSystemListener re-evaluates whether
// monitoring is paused right now each time this returns a new array.
export const automatedEmergencyPausedTimesSelector = (
  state: RootState,
): ISpecificDateComponentItem[] =>
  state.automatedEmergency.specificPausedTimes.map(i => ({
    ...i,
    startTime: convertTimestampToDate(i.startTime),
    endTime: convertTimestampToDate(i.endTime),
  }));

export const automatedEmergencyPendingSelector = (state: RootState): boolean =>
  state.automatedEmergency.emergencyPending;

export const automatedEmergencyLastSucceededSelector = (
  state: RootState,
): string | null => state.automatedEmergency.lastSucceededEmergencyInternalId;

export const automatedEmergencyLastFailedESelector = (
  state: RootState,
): string | null => state.automatedEmergency.lastFailedEmergencyInternalId;

// Memoized: a new array per call would re-render its users on every store change.
export const automatedEmergencyActiveTimeSlots = createSelector(
  (state: RootState) => state.automatedEmergency.specificPausedTimes,
  (specificPausedTimes): ISpecificDateComponentItem[] =>
    specificPausedTimes
      .filter(i => i.isActive)
      .map(slot => ({
        ...slot,
        startTime: convertTimestampToDate(slot.startTime),
        endTime: convertTimestampToDate(slot.endTime),
      })),
);

export const timeSlotPatchLoading = (state: RootState): boolean =>
  state.automatedEmergency.patchLoading;

export const automatedEmergencyLoading = (state: RootState): boolean =>
  state.automatedEmergency.emergencyPending;
