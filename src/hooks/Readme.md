## Custom Hooks:

1. **UseAppState**: Check the state of the application (active, background.. etc.).

2. **UseBioTriggerValid**: Check the conditions for the automated system (bio-based trigger):

- IOS: automated system, bio trigger and Apple watch connected switches all on
- Android: automated system, bio trigger, Health Connect authentication, wearable synced to Health Connect and Background mode switches all on.

3. **UseDidUpdateEffect**: Make sure to not render the useEffect hook multiple times on the same screen.

4. **UseGeoPosition**: Get the current location.

5. **UseHealthConnectAuthStatus**: There are two hooks:

- IOS: Health Connect is Android only, so it returns false values.
- Android: requests and caches the Health Connect read grant (heart rate, resting heart rate, steps, background read).

6. **UseInterval**: Hook used with the manual emergency process to manage the **_Starting an emergency_** counter.

7. **UseNavigateWithLogic**: Hook to manage the logic for adding new contacts.

8. **UseTimeSlotPauseStatus**: Make sure that the system is not paused using the specific times slots.
