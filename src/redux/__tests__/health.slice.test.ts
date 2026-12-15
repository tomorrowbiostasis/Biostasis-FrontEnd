import reducer, {
  HealthData,
  setHealthData,
  setAllHealthData,
} from '~/redux/health/health.slice';

const BASE = 1700000000000;
const entry = (minute: number, steps = minute): HealthData => ({
  heartRate: 60,
  restingHeartRate: 55,
  steps,
  totalSteps: steps,
  heartRateEndDate: BASE + minute * 60000,
  restingHeartRateEndDate: null,
  stepsEndDate: null,
});
const withHistory = (entries: HealthData[]) =>
  reducer(undefined, setAllHealthData(entries));

describe('health history', () => {
  it('adds a reading to an empty history', () => {
    const state = reducer(undefined, setHealthData(entry(1)));
    expect(state).toEqual({data: entry(1), allData: [entry(1)]});
  });

  it('keeps readings in time order when one arrives late', () => {
    const state = reducer(
      withHistory([entry(1), entry(3)]),
      setHealthData(entry(2)),
    );
    expect(state.allData).toEqual([entry(1), entry(2), entry(3)]);
    expect(state.data).toEqual(entry(2));
  });

  it('replaces a reading with the same time', () => {
    const before = withHistory([entry(1), entry(2)]);
    const state = reducer(before, setHealthData(entry(2, 999)));
    expect(state.allData).toEqual([entry(1), entry(2, 999)]);
    expect(before.allData).toEqual([entry(1), entry(2)]);
  });

  it('drops the oldest reading past 1000', () => {
    const full = withHistory(Array.from({length: 1000}, (_, i) => entry(i)));
    const state = reducer(full, setHealthData(entry(1000)));
    expect(state.allData).toHaveLength(1000);
    expect(state.allData[0]).toEqual(entry(1));
    expect(state.allData[999]).toEqual(entry(1000));
  });
});
