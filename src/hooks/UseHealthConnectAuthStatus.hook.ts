import {useState, useEffect, useCallback} from 'react';
import {
  authenticateHealthConnectDetailed,
  HealthConnectAuthResult,
} from '~/services/HealthConnect.service';
import {AsyncStorageEnum} from '~/services/AsyncStorage.service/AsyncStorage.types';
import {AsyncStorageService} from '~/services/AsyncStorage.service/AsyncStorage.service';

interface IUseHealthConnectAuthStatusResult {
  authorizeHealthConnect: () => Promise<boolean>;
  authorizeHealthConnectDetailed: () => Promise<HealthConnectAuthResult>;
  isHealthConnectAuthorized: boolean;
  resetHealthConnect: () => Promise<void>;
}

export const useHealthConnectAuthStatus =
  (): IUseHealthConnectAuthStatusResult => {
    const [isAuthorized, setIsAuthorized] = useState(false);

    useEffect(() => {
      AsyncStorageService.getItem(
        AsyncStorageEnum.HealthConnectAuthorized,
      ).then(value => {
        if (value) {
          try {
            setIsAuthorized(Boolean(JSON.parse(value)));
          } catch (error) {
            console.warn(
              'Invalid Health Connect authorization status value',
              error,
            );
            setIsAuthorized(false);
          }
        }
      });
    }, []);

    const authorizeDetailedWithStorage = useCallback(async () => {
      const authResult = await authenticateHealthConnectDetailed();
      setIsAuthorized(authResult.success);
      await AsyncStorageService.setItem(
        AsyncStorageEnum.HealthConnectAuthorized,
        JSON.stringify(authResult.success),
      );
      return authResult;
    }, [setIsAuthorized]);

    const authorizeHealthConnect = useCallback(async () => {
      const authResult = await authorizeDetailedWithStorage();
      return authResult.success;
    }, [authorizeDetailedWithStorage]);

    const resetHealthConnect = useCallback(async () => {
      await AsyncStorageService.setItem(
        AsyncStorageEnum.HealthConnectAuthorized,
        JSON.stringify(false),
      );
      setIsAuthorized(false);
    }, [setIsAuthorized]);

    return {
      authorizeHealthConnect,
      authorizeHealthConnectDetailed: authorizeDetailedWithStorage,
      isHealthConnectAuthorized: isAuthorized,
      resetHealthConnect,
    };
  };
