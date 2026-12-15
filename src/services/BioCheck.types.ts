export interface IHealthData {
  value: number;
  time: Date | string;
}

export interface IBioData {
  pulseData: IHealthData;
  restingPulseData: IHealthData;
  movementData: IHealthData;
}

export const TIME_FORMAT_OPTION: object = {
  hour12: false,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};
