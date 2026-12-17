import {useCallback, useState} from 'react';

interface IUseHealthConnectAuthStatusResult {
  authorizeHealthConnect: () => Promise<boolean>;
  authorizeHealthConnectDetailed: () => Promise<{
    success: false;
    message: string;
  }>;
  isHealthConnectAuthorized: boolean;
  resetHealthConnect: () => Promise<void>;
}

// Health Connect is Android only; iOS reads HealthKit instead.
export const useHealthConnectAuthStatus =
  (): IUseHealthConnectAuthStatusResult => {
    const [status] = useState(false);
    const authorizeHealthConnect = useCallback(async () => false, []);
    const authorizeHealthConnectDetailed = useCallback(
      async () => ({success: false as const, message: 'Unavailable on iOS'}),
      [],
    );
    const resetHealthConnect = useCallback(async () => undefined, []);

    return {
      authorizeHealthConnect,
      authorizeHealthConnectDetailed,
      isHealthConnectAuthorized: status,
      resetHealthConnect,
    };
  };
