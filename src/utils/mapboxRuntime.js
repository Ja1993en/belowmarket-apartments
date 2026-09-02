const MAPBOX_FALLBACK_MESSAGE =
  "The interactive map is unavailable on this device. You can still browse every property below.";

export function createMapboxMap(mapboxGl, options) {
  if (!mapboxGl?.Map) {
    throw new Error("Mapbox GL did not load correctly.");
  }

  if (typeof mapboxGl.supported === "function" && !mapboxGl.supported()) {
    throw new Error("This browser cannot create a WebGL map.");
  }

  try {
    return new mapboxGl.Map(options);
  } catch (error) {
    throw new Error("The browser could not initialize the interactive map.", {
      cause: error,
    });
  }
}

export function handleMapboxInitializationError(error, setMapError) {
  console.error(error);
  setMapError(MAPBOX_FALLBACK_MESSAGE);
}
