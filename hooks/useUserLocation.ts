import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { MapCoordinate } from '@/lib/events';

export interface UserLocationState {
  /** Short uppercase label displayed in the header (e.g. "BUCHAREST, RO"). */
  locationLabel: string;
  coordinate: MapCoordinate | null;
  isLoading: boolean;
  permissionDenied: boolean;
  /** Re-requests permission and refreshes the detected city. */
  refreshLocation: () => Promise<void>;
}

const FALLBACK_LOCATION = 'LOCATE ME';
const LOCATION_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Location request timed out.')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function formatCityCountry(city?: string | null, countryCode?: string | null): string | null {
  if (!city) return null;
  const cleanCity = city.trim().toUpperCase();
  const cleanCode = countryCode?.trim().toUpperCase();
  return cleanCode ? `${cleanCity}, ${cleanCode}` : cleanCity;
}

async function reverseGeocodeWeb(latitude: number, longitude: number): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return null;

  const data = (await response.json()) as {
    address?: {
      city?: string;
      town?: string;
      village?: string;
      municipality?: string;
      country_code?: string;
    };
  };

  const addr = data.address;
  const city = addr?.city || addr?.town || addr?.municipality || addr?.village;
  return formatCityCountry(city, addr?.country_code);
}

/**
 * Requests foreground location permission and resolves the user's real city.
 */
export function useUserLocation(): UserLocationState {
  const [locationLabel, setLocationLabel] = useState<string>('LOCATING...');
  const [coordinate, setCoordinate] = useState<MapCoordinate | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);

  const refreshLocation = useCallback(async () => {
    setIsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== Location.PermissionStatus.GRANTED) {
        setPermissionDenied(true);
        setLocationLabel(FALLBACK_LOCATION);
        setCoordinate(null);
        return;
      }

      setPermissionDenied(false);

      // getCurrentPositionAsync can hang for a long time on Android when there is no recent fix
      // (typically the first launch). Cap it and fall back to the last known position.
      let position: Location.LocationObject;
      try {
        position = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          LOCATION_TIMEOUT_MS,
        );
      } catch (locationError) {
        const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!lastKnown) throw locationError;
        position = lastKnown;
      }

      const { latitude, longitude } = position.coords;
      setCoordinate({ latitude, longitude });
      let resolvedLabel: string | null = null;

      try {
        if (Platform.OS !== 'web') {
          const addresses = await withTimeout(
            Location.reverseGeocodeAsync({ latitude, longitude }),
            LOCATION_TIMEOUT_MS,
          );
          const first = addresses[0];
          resolvedLabel = formatCityCountry(
            first?.city || first?.subregion || first?.region,
            first?.isoCountryCode,
          );
        } else {
          resolvedLabel = await withTimeout(reverseGeocodeWeb(latitude, longitude), LOCATION_TIMEOUT_MS);
        }
      } catch {
        resolvedLabel = null;
      }

      setLocationLabel(resolvedLabel ?? FALLBACK_LOCATION);
    } catch {
      setLocationLabel(FALLBACK_LOCATION);
      setCoordinate(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshLocation();
  }, [refreshLocation]);

  return { locationLabel, coordinate, isLoading, permissionDenied, refreshLocation };
}
