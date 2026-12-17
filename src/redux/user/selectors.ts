import {createSelector} from '@reduxjs/toolkit';

import {RootState} from '../store';
import {IUser, IUserState} from './user.slice';

export type EmergencyButtonSettings = Pick<
  IUser,
  | 'emergencyEmailAndSms'
  | 'locationAccess'
  | 'uploadedDocumentsAccess'
  | 'emergencyMessage'
>;

export type AccountSettings = Pick<
  IUser,
  'allowNotifications' | 'tipsAndTricks'
>;

export type AutomatedEmergencySettings = Pick<
  IUser,
  | 'automatedEmergency'
  | 'readManual'
  | 'regularPushNotification'
  | 'pulseBasedTriggerGoogleFitAuthenticated'
  | 'pulseBasedTriggerConnectedToGoogleFit'
  | 'pulseBasedTriggerBackgroundModesEnabled'
  | 'frequencyOfRegularNotification'
  | 'positiveInfoPeriod'
>;

export const userSelector = (state: RootState): IUserState => state.user;

export const userInitializedSelector = (state: RootState): boolean =>
  checkIfInitialized(state.user) && !state.user.setupCompletePending;

export const setupCompletePendingSelector = (state: RootState): boolean =>
  state.user.setupCompletePending;

const checkIfInitialized = (userState: IUserState): boolean => {
  const {
    user: {name, surname, phone, dateOfBirth, address},
  } = userState;
  return !!name && !!surname && !!phone && !!dateOfBirth && !!address;
};

export const selectEmergencyButtonSettings = (
  state: RootState,
): EmergencyButtonSettings => {
  const {
    emergencyEmailAndSms,
    locationAccess,
    uploadedDocumentsAccess,
    emergencyMessage,
  } = state.user.user;
  return {
    emergencyEmailAndSms,
    locationAccess,
    uploadedDocumentsAccess,
    emergencyMessage,
  };
};

export const testMessageSelector = (
  state: RootState,
): IUserState['testMessage'] => state.user.testMessage;

// Memoized: a new object per call would re-render its users on every store change.
export const automatedEmergencySettingsSelector = createSelector(
  (state: RootState): IUser => state.user.user,
  ({
    automatedEmergency,
    regularPushNotification,
    readManual,
    positiveInfoPeriod,
    frequencyOfRegularNotification,
  }): AutomatedEmergencySettings => ({
    frequencyOfRegularNotification,
    positiveInfoPeriod,
    automatedEmergency,
    regularPushNotification,
    readManual,
  }),
);

export const accountSettingsSelector = (state: RootState): AccountSettings => {
  const {allowNotifications, tipsAndTricks} = state.user.user;
  return {allowNotifications, tipsAndTricks};
};

export const userLoading = (state: RootState): boolean => {
  const {pending} = state.user;
  return pending;
};
