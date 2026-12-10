import { isValidCoordinates, type Coordinates } from "./coordinates";

export interface CurrentLocation extends Coordinates {
  accuracy: number;
}

/**
 * Performs a one-shot browser geolocation lookup with strict error messaging.
 */
export function getCurrentLocation(): Promise<CurrentLocation> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && !window.isSecureContext) {
      reject(
        new Error(
          "Current location requires a secure (HTTPS) connection."
        )
      );
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
        if (!isValidCoordinates(location)) {
          reject(new Error("Current location is unavailable. Select the stop manually on the map."));
          return;
        }
        resolve(location);
      },
      (error) => {
        const messages: Record<number, string> = {
          1: "Location permission denied. Allow location access or select manually on the map.",
          2: "Current location is unavailable. Check GPS or network connectivity.",
          3: "Location request timed out. Try again or pan the map manually.",
        };

        reject(
          new Error(
            messages[error.code] ?? "Unable to retrieve current location."
          )
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  });
}
