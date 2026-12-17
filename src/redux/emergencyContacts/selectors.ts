import {createSelector} from '@reduxjs/toolkit';

import {RootState} from '../store';
import {IEmergencyContactsState} from './emergencyContacts.slice';

interface IContactsInfo {
  hasContacts: boolean;
  areContactsEnabled: boolean;
}

export const selectEmergencyContacts = (
  state: RootState,
): IEmergencyContactsState['emergencyContacts'] =>
  state.emergencyContacts.emergencyContacts;

// Memoized: a new object per call would re-render its users on every store change.
export const selectContactsInfo = createSelector(
  selectEmergencyContacts,
  (emergencyContacts): IContactsInfo => ({
    areContactsEnabled: !!emergencyContacts.find(contact => contact.active),
    hasContacts: !!emergencyContacts?.length,
  }),
);
