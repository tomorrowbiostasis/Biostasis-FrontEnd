import dayjs from 'dayjs';
import {useCallback, useEffect, useState} from 'react';
import {AppState} from 'react-native';
import {automatedEmergencyActiveTimeSlots} from '~/redux/automatedEmergency/selectors';
import {useAppSelector} from '~/redux/store/hooks';
import useInterval from './UseInterval.hook';
import {
  isBetweenStartAndEnd,
  parseTimeFromTimeSlotToToday,
} from '~/services/Date.service';

const PAUSE_STATUS_REFRESH_MS = 30000;

const isPauseSetToday = (days: number[]) => days.includes(dayjs().day());

export const useTimeSlotPauseStatus = () => {
  const activeTimeSlots = useAppSelector(automatedEmergencyActiveTimeSlots);
  const [isSlotPause, setIsSlotPause] = useState<number | undefined>();

  const isPauseTimeFromTimeSlot = useCallback((): number | undefined => {
    if (!activeTimeSlots.length) {
      return undefined;
    }

    const slotPause: number[] = [];
    activeTimeSlots.forEach(({endDay, startDay, startTime, endTime}) => {
      const pauseDay = isPauseSetToday(endDay) || isPauseSetToday(startDay);
      pauseDay &&
        isBetweenStartAndEnd(startTime, endTime) &&
        slotPause.push(parseTimeFromTimeSlotToToday(+endTime!));
    });
    return slotPause.length ? Math.max(...slotPause) : undefined;
  }, [activeTimeSlots]);

  const refreshPauseStatus = useCallback(() => {
    setIsSlotPause(isPauseTimeFromTimeSlot());
  }, [isPauseTimeFromTimeSlot]);

  useEffect(refreshPauseStatus, [refreshPauseStatus]);

  // A pause starts and ends with the clock, without any store change.
  useInterval(
    refreshPauseStatus,
    activeTimeSlots.length ? PAUSE_STATUS_REFRESH_MS : null,
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        refreshPauseStatus();
      }
    });
    return () => subscription.remove();
  }, [refreshPauseStatus]);

  return {isSlotPause};
};
