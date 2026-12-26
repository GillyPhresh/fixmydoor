export const MAX_JOB_SITE_DISTANCE_METERS = 50;
export const MAX_PHONE_LOCATION_ACCURACY_METERS = 30;

export function siteDistanceMeters(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number },
) {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(second.latitude - first.latitude);
  const dLon = radians(second.longitude - first.longitude);
  const lat1 = radians(first.latitude);
  const lat2 = radians(second.latitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function verifyJobSiteLocation(input: {
  siteLatitude: number | null;
  siteLongitude: number | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
}) {
  if (input.siteLatitude === null || input.siteLongitude === null) {
    return { ok: false as const, reason: "SITE_PIN_REQUIRED" as const, distanceMeters: null };
  }
  if (![input.latitude,input.longitude,input.siteLatitude,input.siteLongitude].every(Number.isFinite)
      || Math.abs(input.latitude)>90 || Math.abs(input.longitude)>180
      || Math.abs(input.siteLatitude)>90 || Math.abs(input.siteLongitude)>180
      || !Number.isFinite(input.accuracyMeters) || input.accuracyMeters <= 0 || input.accuracyMeters > MAX_PHONE_LOCATION_ACCURACY_METERS) {
    return { ok: false as const, reason: "LOCATION_ACCURACY_TOO_LOW" as const, distanceMeters: null };
  }
  const distanceMeters = siteDistanceMeters(
    { latitude: input.siteLatitude, longitude: input.siteLongitude },
    { latitude: input.latitude, longitude: input.longitude },
  );
  if (distanceMeters > MAX_JOB_SITE_DISTANCE_METERS) {
    return { ok: false as const, reason: "OUTSIDE_JOB_SITE" as const, distanceMeters };
  }
  return { ok: true as const, reason: "VERIFIED" as const, distanceMeters };
}
