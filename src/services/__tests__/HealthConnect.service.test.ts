import AsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';
import {AppState, NativeModules, Platform} from 'react-native';
import {AsyncStorageEnum} from '../AsyncStorage.service/AsyncStorage.types';
import {
  authenticateHealthConnectDetailed,
  BACKGROUND_READ_UNSUPPORTED_MESSAGE,
  migrateFromGoogleFit,
  recentBioDataResult,
} from '../HealthConnect.service';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockGetUserPersistedSettings = jest.fn();
jest.mock('../AsyncStorage.service/helpers', () => ({
  getUserPersistedSettings: (...args: any[]) =>
    mockGetUserPersistedSettings(...args),
}));

const mockGetSdkStatus = jest.fn();
const mockInitialize = jest.fn();
const mockGetGrantedPermissions = jest.fn();
const mockRequestPermission = jest.fn();
const mockReadRecords = jest.fn();

jest.mock('react-native-health-connect', () => ({
  getSdkStatus: (...args: any[]) => mockGetSdkStatus(...args),
  initialize: (...args: any[]) => mockInitialize(...args),
  getGrantedPermissions: (...args: any[]) => mockGetGrantedPermissions(...args),
  requestPermission: (...args: any[]) => mockRequestPermission(...args),
  readRecords: (...args: any[]) => mockReadRecords(...args),
  openHealthConnectSettings: jest.fn(),
  SdkAvailabilityStatus: {
    SDK_UNAVAILABLE: 1,
    SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
    SDK_AVAILABLE: 3,
  },
}));

const mockDispatch = jest.fn();
jest.mock('../../redux/store', () => ({
  store: {dispatch: (...args: any[]) => mockDispatch(...args)},
}));

jest.mock('../../redux/health/health.slice', () => ({
  setHealthData: jest.fn(data => data),
}));

const HR = {accessType: 'read', recordType: 'HeartRate'};
const RHR = {accessType: 'read', recordType: 'RestingHeartRate'};
const STEPS = {accessType: 'read', recordType: 'Steps'};
const BG = {accessType: 'read', recordType: 'BackgroundAccessPermission'};

type Records = {
  HeartRate?: any[];
  RestingHeartRate?: any[];
  Steps?: any[];
};

const serveRecords = (records: Records) => {
  mockReadRecords.mockImplementation(async (type: keyof Records) => ({
    records: records[type] || [],
  }));
};

const minutesAgo = (m: number) =>
  new Date(Date.now() - m * 60000).toISOString();

const setAppState = (state: string) => {
  Object.defineProperty(AppState, 'currentState', {
    value: state,
    configurable: true,
  });
};

const authorizeLocally = () =>
  AsyncStorage.setItem(
    AsyncStorageEnum.HealthConnectAuthorized,
    JSON.stringify(true),
  );

beforeAll(() => {
  Platform.OS = 'android';
  Object.defineProperty(Platform, 'Version', {value: 34, configurable: true});
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  setAppState('active');
  NativeModules.DeviceSignalsModule = {
    isHealthConnectBackgroundReadAvailable: jest.fn().mockResolvedValue(true),
  };
  mockGetUserPersistedSettings.mockResolvedValue({positiveInfoPeriod: 60});
  mockGetSdkStatus.mockResolvedValue(3);
  mockInitialize.mockResolvedValue(true);
  mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS, BG]);
  mockRequestPermission.mockResolvedValue([HR, RHR, STEPS, BG]);
  serveRecords({});
});

describe('recentBioDataResult', () => {
  it('reports a missing local grant as unavailable without reading', async () => {
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'not-authorized',
    });
    expect(mockReadRecords).not.toHaveBeenCalled();
  });

  it('reports a corrupt grant cache as unavailable', async () => {
    await AsyncStorage.setItem(AsyncStorageEnum.HealthConnectAuthorized, '{');
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'invalid-authorization-cache',
    });
  });

  it('reports a missing positive info period as unavailable', async () => {
    await authorizeLocally();
    mockGetUserPersistedSettings.mockResolvedValue({});
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'missing-positive-info-period',
    });
  });

  it('reports a grant revoked in Health Connect as unavailable', async () => {
    await authorizeLocally();
    mockGetGrantedPermissions.mockResolvedValue([STEPS]);
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'native-authorization-failed',
    });
    expect(mockReadRecords).not.toHaveBeenCalled();
  });

  it('reports Health Connect being uninstalled as unavailable', async () => {
    await authorizeLocally();
    mockGetSdkStatus.mockResolvedValue(1);
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'native-authorization-failed',
    });
  });

  it('reads exactly the positiveInfoPeriod window', async () => {
    await authorizeLocally();
    mockGetUserPersistedSettings.mockResolvedValue({positiveInfoPeriod: 120});
    await recentBioDataResult();
    const [, options] = mockReadRecords.mock.calls[0];
    const span =
      Date.parse(options.timeRangeFilter.endTime) -
      Date.parse(options.timeRangeFilter.startTime);
    expect(options.timeRangeFilter.operator).toBe('between');
    expect(span).toBe(120 * 60 * 1000);
  });

  it('returns an all-zero success when every read completed empty', async () => {
    await authorizeLocally();
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'success',
      data: {
        pulseData: {value: 0, time: ''},
        restingPulseData: {value: 0, time: ''},
        movementData: {value: 0, time: ''},
      },
    });
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('takes the latest heart-rate sample across records', async () => {
    await authorizeLocally();
    const latest = minutesAgo(5);
    serveRecords({
      HeartRate: [
        {samples: [{time: minutesAgo(30), beatsPerMinute: 60}]},
        {
          samples: [
            {time: minutesAgo(10), beatsPerMinute: 70},
            {time: latest, beatsPerMinute: 72},
          ],
        },
      ],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({
      status: 'success',
      data: {pulseData: {value: 72, time: new Date(latest)}},
    });
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({heartRate: 72}),
    );
  });

  it('ignores heart-rate samples outside the window', async () => {
    await authorizeLocally();
    serveRecords({
      HeartRate: [
        {
          samples: [
            {time: minutesAgo(90), beatsPerMinute: 80},
            {time: minutesAgo(20), beatsPerMinute: 66},
          ],
        },
      ],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({data: {pulseData: {value: 66}}});
  });

  it('drops a latest heart rate of 10 bpm or less, like the Fit reader', async () => {
    await authorizeLocally();
    serveRecords({
      HeartRate: [{samples: [{time: minutesAgo(1), beatsPerMinute: 10}]}],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({data: {pulseData: {value: 0, time: ''}}});
  });

  it('rounds the latest resting heart rate', async () => {
    await authorizeLocally();
    serveRecords({
      RestingHeartRate: [
        {time: minutesAgo(40), beatsPerMinute: 50.2},
        {time: minutesAgo(15), beatsPerMinute: 54.6},
      ],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({data: {restingPulseData: {value: 55}}});
  });

  it('skips resting heart rate when that optional permission is missing', async () => {
    await authorizeLocally();
    mockGetGrantedPermissions.mockResolvedValue([HR, STEPS, BG]);
    await recentBioDataResult();
    const types = mockReadRecords.mock.calls.map(([type]) => type);
    expect(types).toEqual(['HeartRate', 'Steps']);
  });

  it('uses the largest single step source instead of summing sources', async () => {
    await authorizeLocally();
    const watchEnd = minutesAgo(3);
    serveRecords({
      Steps: [
        {count: 300, endTime: minutesAgo(30), metadata: {dataOrigin: 'phone'}},
        {count: 200, endTime: minutesAgo(40), metadata: {dataOrigin: 'watch'}},
        {count: 250, endTime: watchEnd, metadata: {dataOrigin: 'watch'}},
      ],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({
      data: {movementData: {value: 450, time: new Date(watchEnd)}},
    });
  });

  it('drops a step total of 10 or less, like the Fit reader', async () => {
    await authorizeLocally();
    serveRecords({
      Steps: [{count: 10, endTime: minutesAgo(3), metadata: {dataOrigin: 'p'}}],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({data: {movementData: {value: 0}}});
  });

  it('follows page tokens so a later page is not lost', async () => {
    await authorizeLocally();
    const late = minutesAgo(2);
    mockReadRecords.mockImplementation(async (type: string, options: any) => {
      if (type !== 'HeartRate') {
        return {records: []};
      }
      return options.pageToken
        ? {records: [{samples: [{time: late, beatsPerMinute: 90}]}]}
        : {
            records: [{samples: [{time: minutesAgo(30), beatsPerMinute: 60}]}],
            pageToken: 'next',
          };
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({data: {pulseData: {value: 90}}});
  });

  it('classifies a read error as unavailable, not as empty data', async () => {
    await authorizeLocally();
    mockReadRecords.mockRejectedValue(new Error('boom'));
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'query-failed',
    });
  });

  it('names a refused background read when the background grant is missing', async () => {
    await authorizeLocally();
    setAppState('background');
    mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS]);
    mockReadRecords.mockRejectedValue(new Error('SecurityException'));
    await expect(recentBioDataResult()).resolves.toEqual({
      status: 'unavailable',
      reason: 'background-read-not-granted',
    });
  });

  it('still reads in the background when the platform allows it', async () => {
    await authorizeLocally();
    setAppState('background');
    mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS]);
    serveRecords({
      Steps: [
        {count: 500, endTime: minutesAgo(3), metadata: {dataOrigin: 'p'}},
      ],
    });
    const result = await recentBioDataResult();
    expect(result).toMatchObject({
      status: 'success',
      data: {movementData: {value: 500}},
    });
  });
});

describe('authenticateHealthConnectDetailed', () => {
  it('requests the three reads plus background access', async () => {
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: true,
      backgroundReadGranted: true,
    });
    expect(mockRequestPermission).toHaveBeenCalledWith([HR, STEPS, RHR, BG]);
  });

  it('fails when heart rate or steps is not granted', async () => {
    mockGetGrantedPermissions.mockResolvedValue([STEPS, BG]);
    const result = await authenticateHealthConnectDetailed();
    expect(result.success).toBe(false);
  });

  it('fails when background read is supported but refused', async () => {
    mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS]);
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: false,
      message: 'Background read access is required',
    });
  });

  it('refuses setup where the device cannot read in the background', async () => {
    NativeModules.DeviceSignalsModule.isHealthConnectBackgroundReadAvailable.mockResolvedValue(
      false,
    );
    mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS]);
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: false,
      message: BACKGROUND_READ_UNSUPPORTED_MESSAGE,
    });
    expect(mockRequestPermission).not.toHaveBeenCalled();
  });

  it('fails when the background feature check is unavailable and background read is refused', async () => {
    delete NativeModules.DeviceSignalsModule
      .isHealthConnectBackgroundReadAvailable;
    mockGetGrantedPermissions.mockResolvedValue([HR, RHR, STEPS]);
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: false,
      message: 'Background read access is required',
    });
  });

  it('reports Health Connect missing without opening a dialog', async () => {
    mockGetSdkStatus.mockResolvedValue(1);
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: false,
      message: 'healthConnectMissing',
    });
    expect(mockRequestPermission).not.toHaveBeenCalled();
  });

  it('reports an outdated Health Connect separately', async () => {
    mockGetSdkStatus.mockResolvedValue(2);
    await expect(authenticateHealthConnectDetailed()).resolves.toEqual({
      success: false,
      message: 'healthConnectUpdateRequired',
    });
  });
});

describe('migrateFromGoogleFit', () => {
  it('drops the Fit cache and clears the server flag when there is no Health Connect grant', async () => {
    await AsyncStorage.setItem(
      AsyncStorageEnum.LegacyGoogleFitAuthorized,
      JSON.stringify(true),
    );
    await expect(migrateFromGoogleFit(true)).resolves.toEqual({
      clearServerAuthenticatedFlag: true,
    });
    await expect(
      AsyncStorage.getItem(AsyncStorageEnum.LegacyGoogleFitAuthorized),
    ).resolves.toBeNull();
  });

  it('keeps the server flag once Health Connect is granted on this device', async () => {
    await authorizeLocally();
    await expect(migrateFromGoogleFit(true)).resolves.toEqual({
      clearServerAuthenticatedFlag: false,
    });
  });

  it('leaves an already-false server flag alone', async () => {
    await expect(migrateFromGoogleFit(false)).resolves.toEqual({
      clearServerAuthenticatedFlag: false,
    });
  });
});
