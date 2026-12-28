export const CM_PER_INCH = 2.54;

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function cmToInches(cm: number, decimals = 1): number {
  return roundTo(cm / CM_PER_INCH, decimals);
}

export function inchesToCm(inches: number, decimals = 1): number {
  return roundTo(inches * CM_PER_INCH, decimals);
}

/** Round dress-shirt collar to nearest 0.5 inch (standard global convention). */
export function roundHalfInch(inches: number): number {
  return Math.round(inches * 2) / 2;
}

export function formatDualMeasurement(valueCm: number): { inText: string; cmText: string } {
  return {
    inText: `${cmToInches(valueCm, 1).toFixed(1)}"`,
    cmText: `${roundTo(valueCm, 1).toFixed(1)} cm`,
  };
}
