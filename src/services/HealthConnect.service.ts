import {AppState, Linking, NativeModules, Platform} from 'react-native';
import {
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings as openHealthConnectSettingsNative,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';
import type {
  BackgroundAccessPermission,
  Permission,
} from 'react-native-health-connect';
import {AsyncStorageService} from '~/services/AsyncStorage.service/AsyncStorage.service';
import {AsyncStorageEnum} from '~/services/AsyncStorage.service/AsyncStorage.types';
import {getUserPersistedSettings} from '~/services/AsyncStorage.service/helpers';
import {store} from '~/redux/store';
import {setHealthData} from '~/redux/health/health.slice';
import {IBioData, IHealthData} from './BioCheck.types';

/**
 * Android health data source for the bio-based trigger.
 *
 * Replaces the Google Fit integration (Fit APIs are shut down at the end of
 * 2026). It returns the same IBioData shape and the same RecentBioDataResult
 * contract the bio check consumed from Google Fit, with the same read rules:
 * - window: now minus the user's positiveInfoPeriod (minutes), to now
 * - heart rate: the most recent sample in the window, kept only if > 10 bpm
 * - resting heart rate: the most recent record in the window, rounded, > 10
 * - steps: total per data source, the largest source wins (sources are not
 *   summed, so a phone and a watch counting the same walk do not double it),
 *   kept only if > 10, timed at that source's latest record end
 */

export const HEALTH_CONNECT_PROVIDER_PACKAGE =
  'com.google.android.apps.healthdata';

// Read permissions that must be granted for the bio check to run.
export const REQUIRED_READ_PERMISSIONS: Permission[] = [
  {accessType: 'read', recordType: 'HeartRate'},
  {accessType: 'read', recordType: 'Steps'},
];

// Requested too, but optional: many wearables never write resting heart rate.
export const OPTIONAL_READ_PERMISSIONS: Permission[] = [
  {accessType: 'read', recordType: 'RestingHeartRate'},
];

export const BACKGROUND_READ_PERMISSION: BackgroundAccessPermission = {
  accessType: 'read',
  recordType: 'BackgroundAccessPermission',
};

export type HealthConnectAvailability =
  | 'available'
  | 'healthConnectMissing'
  | 'healthConnectUpdateRequired'
  | 'unsupported';

export type HealthConnectAuthResult =
  | {success: true; backgroundReadGranted: boolean}
  | {success: false; message: string};

export type RecentBioDataUnavailableReason =
  | 'not-authorized'
  | 'invalid-authorization-cache'
  | 'missing-positive-info-period'
  | 'native-authorization-failed'
  | 'background-read-not-granted'
  | 'query-failed';

export type RecentBioDataResult =
  | {status: 'success'; data: IBioData}
  | {status: 'unavailable'; reason: RecentBioDataUnavailableReason};

type GrantedPermission = {accessType: string; recordType: string};

const hasPermission = (
  granted: GrantedPermission[],
  wanted: {accessType: string; recordType: string},
) =>
  granted.some(
    p =>
      p.accessType === wanted.accessType && p.recordType === wanted.recordType,
  );

const hasRequiredReadPermissions = (granted: GrantedPermission[]) =>
  REQUIRED_READ_PERMISSIONS.every(p => hasPermission(granted, p));

export const getHealthConnectAvailability =
  async (): Promise<HealthConnectAvailability> => {
    if (Platform.OS !== 'android' || Platform.Version < 26) {
      return 'unsupported';
    }
    try {
      const status = await getSdkStatus(HEALTH_CONNECT_PROVIDER_PACKAGE);
      if (status === SdkAvailabilityStatus.SDK_AVAILABLE) {
        return 'available';
      }
      if (
        status ===
        SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED
      ) {
        return 'healthConnectUpdateRequired';
      }
      return 'healthConnectMissing';
    } catch (e) {
      console.warn('Health Connect SDK status check failed', e);
      return 'healthConnectMissing';
    }
  };

/**
 * Whether this device's Health Connect supports reading while the app is in
 * the background (READ_HEALTH_DATA_IN_BACKGROUND). Without it the 15-minute
 * background check cannot read anything, so setup must say so.
 * Returns null when the native check is not available.
 */
export const BACKGROUND_READ_UNSUPPORTED_MESSAGE =
  'This phone does not let apps read health data in the background, so the pulse-based check cannot run. Please use the time-based check-in instead.';

export const isBackgroundReadSupported = async (): Promise<boolean | null> => {
  try {
    const fn =
      NativeModules.DeviceSignalsModule?.isHealthConnectBackgroundReadAvailable;
    if (!fn) {
      return null;
    }
    return Boolean(await fn());
  } catch (e) {
    console.warn('Health Connect background-read feature check failed', e);
    return null;
  }
};

const ensureInitialized = async (): Promise<boolean> => {
  const availability = await getHealthConnectAvailability();
  if (availability !== 'available') {
    return false;
  }
  return initialize(HEALTH_CONNECT_PROVIDER_PACKAGE);
};

export const authenticateHealthConnectDetailed =
  async (): Promise<HealthConnectAuthResult> => {
    try {
      const availability = await getHealthConnectAvailability();
      if (availability !== 'available') {
        return {success: false, message: availability};
      }
      if (!(await initialize(HEALTH_CONNECT_PROVIDER_PACKAGE))) {
        return {
          success: false,
          message: 'Health Connect initialization failed',
        };
      }

      // The pulse-based trigger runs in a background task, so it cannot work
      // where Health Connect never allows background reads. Refuse setup
      // instead of reporting success and then failing every check silently.
      const backgroundSupported = await isBackgroundReadSupported();
      if (backgroundSupported === false) {
        return {
          success: false,
          message: BACKGROUND_READ_UNSUPPORTED_MESSAGE,
        };
      }
      const toRequest: (Permission | BackgroundAccessPermission)[] = [
        ...REQUIRED_READ_PERMISSIONS,
        ...OPTIONAL_READ_PERMISSIONS,
      ];
      toRequest.push(BACKGROUND_READ_PERMISSION);

      await requestPermission(toRequest);
      // Re-read the grant rather than trusting the request result: the user
      // may have granted some of these earlier, outside this dialog.
      const granted = (await getGrantedPermissions()) as GrantedPermission[];

      if (!hasRequiredReadPermissions(granted)) {
        console.warn('Health Connect read permissions not granted', granted);
        return {
          success: false,
          message: 'Heart rate and steps read access is required',
        };
      }

      const backgroundReadGranted = hasPermission(
        granted,
        BACKGROUND_READ_PERMISSION,
      );
      if (!backgroundReadGranted) {
        return {
          success: false,
          message: 'Background read access is required',
        };
      }

      return {success: true, backgroundReadGranted};
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Authorization failed';
      console.warn('Health Connect authorization error', e);
      return {success: false, message};
    }
  };

export const authenticateHealthConnect = async () => {
  const result = await authenticateHealthConnectDetailed();
  return result.success;
};

export const openHealthConnectSettings = async (): Promise<boolean> => {
  try {
    if ((await getHealthConnectAvailability()) === 'available') {
      openHealthConnectSettingsNative();
      return true;
    }
    // Android 8 to 13 without Health Connect: send the user to the Play listing.
    await Linking.openURL(
      `market://details?id=${HEALTH_CONNECT_PROVIDER_PACKAGE}`,
    );
    return true;
  } catch (e) {
    console.warn('Could not open Health Connect', e);
    return false;
  }
};

export const recentBioDataResult = async (): Promise<RecentBioDataResult> => {
  try {
    const authStatusRaw = await AsyncStorageService.getItem(
      AsyncStorageEnum.HealthConnectAuthorized,
    );
    let authResult = false;
    if (authStatusRaw) {
      try {
        authResult = Boolean(JSON.parse(authStatusRaw));
      } catch (error) {
        console.warn('Invalid Health Connect authorization cache value', error);
        return {status: 'unavailable', reason: 'invalid-authorization-cache'};
      }
    }

    const {positiveInfoPeriod} = await getUserPersistedSettings();

    if (!authResult) {
      console.warn('Health Connect not authorized in this app');
      return {status: 'unavailable', reason: 'not-authorized'};
    }

    if (!positiveInfoPeriod) {
      console.warn(
        'Health Connect check skipped: positive info period is missing',
      );
      return {status: 'unavailable', reason: 'missing-positive-info-period'};
    }

    // The user can revoke access in Health Connect at any time, so check the
    // live grant on every run instead of trusting the cached flag.
    if (!(await ensureInitialized())) {
      return {status: 'unavailable', reason: 'native-authorization-failed'};
    }
    const granted = (await getGrantedPermissions()) as GrantedPermission[];
    if (!hasRequiredReadPermissions(granted)) {
      console.warn('Health Connect read permission no longer granted');
      return {status: 'unavailable', reason: 'native-authorization-failed'};
    }
    const endTime = new Date();
    const startTime = new Date(+endTime - 1000 * 60 * positiveInfoPeriod);
    const window = {
      operator: 'between' as const,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
    };

    let pulseData: IHealthData | null;
    let restingPulseData: IHealthData | null;
    let movementData: IHealthData | null;
    try {
      pulseData = await recentPulseData(window);
      restingPulseData = hasPermission(granted, OPTIONAL_READ_PERMISSIONS[0])
        ? await recentRestingPulseData(window)
        : null;
      movementData = await recentMovementData(window);
    } catch (e) {
      if (
        AppState.currentState !== 'active' &&
        !hasPermission(granted, BACKGROUND_READ_PERMISSION)
      ) {
        // Health Connect refuses reads from a backgrounded app without this
        // permission; name the cause instead of a generic query failure.
        console.warn('Health Connect background read refused', e);
        return {status: 'unavailable', reason: 'background-read-not-granted'};
      }
      throw e;
    }

    const bioData: IBioData = {
      pulseData: pulseData ?? {value: 0, time: ''},
      restingPulseData: restingPulseData ?? {value: 0, time: ''},
      movementData: movementData ?? {value: 0, time: ''},
    };

    // Push the values into the health slice the UI renders from. Only on a
    // positive read, so an empty window keeps the last displayed value.
    if (
      bioData.pulseData.value ||
      bioData.restingPulseData.value ||
      bioData.movementData.value
    ) {
      const toEndDate = (time: IHealthData['time']): number | null => {
        if (!time) {
          return null;
        }
        const ms = new Date(time).getTime();
        return Number.isNaN(ms) ? null : ms;
      };
      store.dispatch(
        setHealthData({
          heartRate: bioData.pulseData.value,
          restingHeartRate: bioData.restingPulseData.value,
          steps: bioData.movementData.value,
          totalSteps: bioData.movementData.value,
          heartRateEndDate: toEndDate(bioData.pulseData.time),
          restingHeartRateEndDate: toEndDate(bioData.restingPulseData.time),
          stepsEndDate: toEndDate(bioData.movementData.time),
        }),
      );
    }

    return {status: 'success', data: bioData};
  } catch (e) {
    console.warn('Health Connect health-data query failed', e);
    return {status: 'unavailable', reason: 'query-failed'};
  }
};

export const recentBioData = async (): Promise<IBioData | null> => {
  const result = await recentBioDataResult();
  return result.status === 'success' ? result.data : null;
};

type TimeWindow = {operator: 'between'; startTime: string; endTime: string};

// readRecords is paged; the window is at most a few hours, but follow the
// page token anyway so a chatty source cannot hide the latest sample.
const readAll = async <T>(
  recordType: 'HeartRate' | 'RestingHeartRate' | 'Steps',
  window: TimeWindow,
): Promise<T[]> => {
  const records: T[] = [];
  let pageToken: string | undefined;
  do {
    const page = await readRecords(recordType, {
      timeRangeFilter: window,
      ascendingOrder: true,
      ...(pageToken ? {pageToken} : {}),
    });
    records.push(...(page.records as unknown as T[]));
    pageToken = page.pageToken || undefined;
  } while (pageToken);
  return records;
};

type HeartRateRecordLike = {
  samples: {time: string; beatsPerMinute: number}[];
};
type RestingHeartRateRecordLike = {time: string; beatsPerMinute: number};
type StepsRecordLike = {
  count: number;
  endTime: string;
  metadata?: {dataOrigin?: string};
};

export const recentPulseData = async (
  window: TimeWindow,
): Promise<IHealthData | null> => {
  const records = await readAll<HeartRateRecordLike>('HeartRate', window);
  const windowStart = Date.parse(window.startTime);
  const windowEnd = Date.parse(window.endTime);
  let latest: {time: number; bpm: number} | null = null;
  records.forEach(record => {
    (record.samples || []).forEach(sample => {
      const t = Date.parse(sample.time);
      // A record overlapping the window can carry samples outside it.
      if (Number.isNaN(t) || t < windowStart || t > windowEnd) {
        return;
      }
      if (!latest || t >= latest.time) {
        latest = {time: t, bpm: sample.beatsPerMinute};
      }
    });
  });
  const found = latest as {time: number; bpm: number} | null;
  if (found && found.bpm > 10) {
    return {value: found.bpm, time: new Date(found.time)};
  }
  return null;
};

export const recentRestingPulseData = async (
  window: TimeWindow,
): Promise<IHealthData | null> => {
  const records = await readAll<RestingHeartRateRecordLike>(
    'RestingHeartRate',
    window,
  );
  let latest: {time: number; bpm: number} | null = null;
  records.forEach(record => {
    const t = Date.parse(record.time);
    if (Number.isNaN(t)) {
      return;
    }
    if (!latest || t >= latest.time) {
      latest = {time: t, bpm: record.beatsPerMinute};
    }
  });
  const found = latest as {time: number; bpm: number} | null;
  if (found && found.bpm > 10) {
    return {value: Math.round(found.bpm), time: new Date(found.time)};
  }
  return null;
};

export const recentMovementData = async (
  window: TimeWindow,
): Promise<IHealthData | null> => {
  const records = await readAll<StepsRecordLike>('Steps', window);
  const bySource = new Map<string, {steps: number; latest: number | null}>();
  records.forEach(record => {
    const source = record.metadata?.dataOrigin || 'unknown';
    const entry = bySource.get(source) || {steps: 0, latest: null};
    entry.steps += record.count || 0;
    const end = Date.parse(record.endTime);
    if (!Number.isNaN(end) && (!entry.latest || end > entry.latest)) {
      entry.latest = end;
    }
    bySource.set(source, entry);
  });

  let maxSteps = 0;
  let latestTime: number | null = null;
  bySource.forEach(({steps, latest}) => {
    if (steps > maxSteps) {
      maxSteps = steps;
      latestTime = latest;
    }
  });

  if (maxSteps > 10 && latestTime) {
    return {value: maxSteps, time: new Date(latestTime)};
  }
  return null;
};

/**
 * One-time move off Google Fit. The old Fit grant does not carry over to
 * Health Connect, so drop its cache and report whether the server-side
 * "authenticated" flag must be cleared, so the app asks the member to connect
 * Health Connect instead of showing monitoring as set up.
 */
export const migrateFromGoogleFit = async (
  serverSaysAuthenticated: boolean | undefined,
): Promise<{clearServerAuthenticatedFlag: boolean}> => {
  if (Platform.OS !== 'android') {
    return {clearServerAuthenticatedFlag: false};
  }
  await AsyncStorageService.removeItem(
    AsyncStorageEnum.LegacyGoogleFitAuthorized,
  );
  let localGrant = false;
  try {
    const raw = await AsyncStorageService.getItem(
      AsyncStorageEnum.HealthConnectAuthorized,
    );
    localGrant = raw ? Boolean(JSON.parse(raw)) : false;
  } catch {
    localGrant = false;
  }
  return {
    clearServerAuthenticatedFlag: !!serverSaysAuthenticated && !localGrant,
  };
};
