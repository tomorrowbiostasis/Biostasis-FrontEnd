import {
  automatedEmergencyActiveTimeSlots,
  automatedEmergencyPausedTimesSelector,
} from '~/redux/automatedEmergency/selectors';
import {selectContactsInfo} from '~/redux/emergencyContacts/selectors';
import {automatedEmergencySettingsSelector} from '~/redux/user/selectors';

const slot = (id: string, isActive: boolean) => ({
  id,
  isActive,
  startDay: [1],
  endDay: [1],
  startTime: 1000,
  endTime: 2000,
});

const state: any = {
  user: {user: {automatedEmergency: true, positiveInfoPeriod: 60}},
  emergencyContacts: {emergencyContacts: [{id: '1', active: true}]},
  automatedEmergency: {
    specificPausedTimes: [slot('a', true), slot('b', false)],
  },
  documents: {},
};
const unrelatedChange = {...state, documents: {}};

describe('memoized selectors', () => {
  it.each([
    ['selectContactsInfo', selectContactsInfo],
    ['automatedEmergencySettingsSelector', automatedEmergencySettingsSelector],
    ['automatedEmergencyActiveTimeSlots', automatedEmergencyActiveTimeSlots],
  ])('%s keeps its result on an unrelated change', (_name, selector: any) => {
    expect(selector(unrelatedChange)).toBe(selector(state));
  });

  it('selectContactsInfo follows the contacts', () => {
    expect(selectContactsInfo(state)).toEqual({
      hasContacts: true,
      areContactsEnabled: true,
    });
    const with_ = (emergencyContacts: any[]): any => ({
      ...state,
      emergencyContacts: {emergencyContacts},
    });
    expect(selectContactsInfo(with_([{id: '1', active: false}]))).toEqual({
      hasContacts: true,
      areContactsEnabled: false,
    });
    expect(selectContactsInfo(with_([]))).toEqual({
      hasContacts: false,
      areContactsEnabled: false,
    });
  });

  it('automatedEmergencySettingsSelector follows the user', () => {
    expect(automatedEmergencySettingsSelector(state).automatedEmergency).toBe(
      true,
    );
    expect(
      automatedEmergencySettingsSelector({
        ...state,
        user: {user: {automatedEmergency: false}},
      }).automatedEmergency,
    ).toBe(false);
  });

  it('automatedEmergencyActiveTimeSlots returns active slots with dates', () => {
    const slots = automatedEmergencyActiveTimeSlots(state);
    expect(slots.map(s => s.id)).toEqual(['a']);
    expect(slots[0].startTime).toEqual(new Date(1000));
  });
});

// AutomatedSystemListener depends on this to notice that a pause began or ended.
it('automatedEmergencyPausedTimesSelector returns a new array per call', () => {
  expect(automatedEmergencyPausedTimesSelector(unrelatedChange)).not.toBe(
    automatedEmergencyPausedTimesSelector(state),
  );
});
