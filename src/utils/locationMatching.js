const DIRECTION_ALIASES = [
  ["northeast", ["northeast", "north east", "ne"]],
  ["northwest", ["northwest", "north west", "nw"]],
  ["southeast", ["southeast", "south east", "se"]],
  ["southwest", ["southwest", "south west", "sw"]],
  ["north", ["north", "n"]],
  ["south", ["south", "s"]],
  ["east", ["east", "e"]],
  ["west", ["west", "w"]],
  ["central", ["central", "downtown", "center"]],
];

const STATE_WORDS = new Set([
  "texas",
  "tx",
  "state",
  "city",
  "area",
  "metro",
  "metropolitan",
]);

const DEFAULT_NEARBY_RADIUS_MILES = 25;

export function buildLocationSearchContext(properties = [], query = "", options = {}) {
  const normalizedQuery = normalizeLocationText(query);
  const cityProfiles = buildCityProfiles(properties);
  const cityNames = [...cityProfiles.keys()].sort((left, right) => right.length - left.length);
  const cityName = cityNames
    .map((name) => ({ name, index: getWholePhraseIndex(normalizedQuery, name) }))
    .filter(({ index }) => index >= 0)
    .sort((left, right) => left.index - right.index || right.name.length - left.name.length)[0]?.name || "";
  const direction = findDirection(normalizedQuery);
  const nearCity = cityName
    ? new RegExp(`\\b(?:near|around|close to|within)\\s+${escapeRegExp(cityName)}\\b`, "i")
      .test(normalizedQuery)
    : false;
  const namedAreaTerms = getNamedAreaTerms(normalizedQuery, cityNames, direction);
  const cityProfile = cityName ? cityProfiles.get(cityName) : null;
  const type = direction
    ? "directional"
    : nearCity
      ? "nearby"
      : namedAreaTerms
        ? "namedArea"
        : cityName
          ? "city"
          : "text";

  return {
    city: cityProfile?.label || titleCase(cityName),
    cityKey: cityName,
    cityProfile,
    direction,
    isLocationQuery: Boolean(cityName || direction),
    namedAreaTerms,
    normalizedQuery,
    query: String(query || "").trim(),
    radiusMiles: Number(options.radiusMiles) || DEFAULT_NEARBY_RADIUS_MILES,
    type,
  };
}

export function matchPropertyToLocation(property, context) {
  if (!context?.normalizedQuery) {
    return createLocationMatch(true, "flexible", 1, "No location restriction");
  }

  const propertyCity = normalizeLocationText(property?.city);
  const propertyText = normalizeLocationText([
    property?.area,
    property?.marketArea,
    property?.neighborhood,
    property?.address,
    property?.city,
    property?.state,
    property?.zipcode || property?.zip,
  ].filter(Boolean).join(" "));

  if (!context.cityKey) {
    const matchesText = propertyText.includes(context.normalizedQuery);
    return createLocationMatch(
      matchesText,
      matchesText ? "exact" : "none",
      matchesText ? 1 : 0,
      matchesText ? "Location text matches" : "Outside requested location"
    );
  }

  const sameCity = propertyCity === context.cityKey;

  if (context.type === "nearby") {
    const distanceMiles = getDistanceFromCityCenter(property, context.cityProfile);
    const matches = sameCity || (distanceMiles !== null && distanceMiles <= context.radiusMiles);

    return {
      ...createLocationMatch(
        matches,
        sameCity ? "exact" : matches ? "nearby" : "none",
        sameCity ? 1 : matches ? 0.7 : 0,
        sameCity
          ? `In ${context.city}`
          : matches
            ? `${formatDistance(distanceMiles)} from ${context.city}`
            : `Outside ${context.radiusMiles}-mile search area`
      ),
      distanceMiles,
    };
  }

  if (!sameCity) {
    return createLocationMatch(false, "none", 0, `Outside ${context.city}`);
  }

  if (context.type === "namedArea") {
    const matchesArea = propertyText.includes(context.namedAreaTerms);
    return createLocationMatch(
      matchesArea,
      matchesArea ? "exact" : "none",
      matchesArea ? 1 : 0,
      matchesArea ? `Matches ${titleCase(context.namedAreaTerms)}` : `Different part of ${context.city}`
    );
  }

  if (context.type === "directional") {
    const coordinateMatch = matchDirectionalCoordinates(
      getPropertyCoordinates(property),
      context.cityProfile,
      context.direction
    );

    if (coordinateMatch !== null) {
      return createLocationMatch(
        coordinateMatch,
        coordinateMatch ? "regional" : "none",
        coordinateMatch ? 1 : 0,
        coordinateMatch
          ? `${titleCase(context.direction)} ${context.city}`
          : `Outside ${context.direction} ${context.city}`
      );
    }

    const directionTextMatch = propertyText.includes(context.direction);
    return createLocationMatch(
      true,
      "approximate",
      directionTextMatch ? 0.6 : 0.45,
      directionTextMatch
        ? `Area name suggests ${context.direction} ${context.city}`
        : `Approximate ${context.direction} ${context.city}; more mapped properties are needed for a precise boundary`
    );
  }

  return createLocationMatch(true, "exact", 1, `In ${context.city}`);
}

export function getLocationInterpretation(context) {
  if (!context?.query) return "";

  if (context.type === "directional" && context.city) {
    const regionDescription = context.cityProfile?.hasDirectionalCoverage
      ? "a mapped directional region"
      : "an approximate directional region";
    return `${titleCase(context.direction)} ${context.city} interpreted as ${regionDescription}.`;
  }

  if (context.type === "nearby" && context.city) {
    return `Searching ${context.city} and properties within ${context.radiusMiles} miles.`;
  }

  if (context.type === "namedArea" && context.city) {
    return `Searching ${titleCase(context.namedAreaTerms)} within ${context.city}.`;
  }

  if (context.type === "city" && context.city) {
    return `Searching properties located in ${context.city}.`;
  }

  return "Location will be matched by city, neighborhood, or mapped area.";
}

export function getLocationEntryHelperText(value) {
  const normalized = normalizeLocationText(value);
  if (!normalized) {
    return "You can enter a city, suburb, neighborhood, or a broad area like East Dallas.";
  }

  const direction = findDirection(normalized);
  if (direction) {
    const remainingLocation = getGenericDirectionalPlace(normalized, direction);
    return remainingLocation
      ? `We will interpret this as the ${direction} side of ${titleCase(remainingLocation)} and show the locator the mapped area used.`
      : "Add a city after the direction, such as North Plano or West Houston.";
  }

  if (/^(near|around|close to|within)\b/.test(normalized)) {
    return "We will search the named city plus nearby properties within the mapped radius.";
  }

  return "We will treat this as a city, suburb, or neighborhood and keep other metros separate.";
}

export function normalizeLocationText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCityProfiles(properties) {
  const profiles = new Map();

  properties.forEach((property) => {
    const cityKey = normalizeLocationText(property?.city);
    if (!cityKey) return;

    const current = profiles.get(cityKey) || {
      coordinates: [],
      label: String(property.city).trim(),
    };
    const coordinates = getPropertyCoordinates(property);
    if (coordinates) current.coordinates.push(coordinates);
    profiles.set(cityKey, current);
  });

  profiles.forEach((profile, cityKey) => {
    const latitudes = profile.coordinates.map(({ latitude }) => latitude);
    const longitudes = profile.coordinates.map(({ longitude }) => longitude);
    profile.cityKey = cityKey;
    profile.center = profile.coordinates.length > 0
      ? {
          latitude: average(latitudes),
          longitude: average(longitudes),
        }
      : null;
    profile.bounds = profile.coordinates.length > 0
      ? {
          maxLatitude: Math.max(...latitudes),
          maxLongitude: Math.max(...longitudes),
          minLatitude: Math.min(...latitudes),
          minLongitude: Math.min(...longitudes),
        }
      : null;
    profile.hasDirectionalCoverage = profile.coordinates.length >= 3;
  });

  return profiles;
}

function getNamedAreaTerms(query, cityNames, direction) {
  let remainder = ` ${query} `;

  cityNames.forEach((cityName) => {
    remainder = remainder.replace(new RegExp(`\\b${escapeRegExp(cityName)}\\b`, "g"), " ");
  });
  DIRECTION_ALIASES.flatMap(([, aliases]) => aliases).forEach((alias) => {
    remainder = remainder.replace(new RegExp(`\\b${escapeRegExp(alias)}\\b`, "g"), " ");
  });
  remainder = remainder
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !STATE_WORDS.has(word))
    .filter((word) => !["near", "around", "close", "to", "within", "of"].includes(word))
    .join(" ")
    .trim();

  return direction ? "" : remainder;
}

function findDirection(value) {
  for (const [direction, aliases] of DIRECTION_ALIASES) {
    if (aliases.some((alias) => new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i").test(value))) {
      return direction;
    }
  }
  return "";
}

function getGenericDirectionalPlace(value, direction) {
  let result = value;
  const aliases = DIRECTION_ALIASES.find(([name]) => name === direction)?.[1] || [];
  aliases.forEach((alias) => {
    result = result.replace(new RegExp(`\\b${escapeRegExp(alias)}\\b`, "g"), " ");
  });
  return result
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !STATE_WORDS.has(word))
    .join(" ");
}

function matchDirectionalCoordinates(coordinates, cityProfile, direction) {
  if (!coordinates || !cityProfile?.center || !cityProfile.hasDirectionalCoverage) return null;

  const latitudeSpan = Math.max(
    0.01,
    cityProfile.bounds.maxLatitude - cityProfile.bounds.minLatitude
  );
  const longitudeSpan = Math.max(
    0.01,
    cityProfile.bounds.maxLongitude - cityProfile.bounds.minLongitude
  );
  const verticalPosition = (coordinates.latitude - cityProfile.center.latitude) / (latitudeSpan / 2);
  const horizontalPosition = (coordinates.longitude - cityProfile.center.longitude) / (longitudeSpan / 2);
  const east = horizontalPosition >= 0 && Math.abs(horizontalPosition) >= Math.abs(verticalPosition) * 0.35;
  const west = horizontalPosition <= 0 && Math.abs(horizontalPosition) >= Math.abs(verticalPosition) * 0.35;
  const north = verticalPosition >= 0 && Math.abs(verticalPosition) >= Math.abs(horizontalPosition) * 0.35;
  const south = verticalPosition <= 0 && Math.abs(verticalPosition) >= Math.abs(horizontalPosition) * 0.35;

  if (direction === "north") return north;
  if (direction === "south") return south;
  if (direction === "east") return east;
  if (direction === "west") return west;
  if (direction === "northeast") return north && east;
  if (direction === "northwest") return north && west;
  if (direction === "southeast") return south && east;
  if (direction === "southwest") return south && west;
  if (direction === "central") {
    return Math.abs(coordinates.latitude - cityProfile.center.latitude) <= latitudeSpan * 0.2
      && Math.abs(coordinates.longitude - cityProfile.center.longitude) <= longitudeSpan * 0.2;
  }
  return null;
}

function getPropertyCoordinates(property) {
  const coordinateArray = Array.isArray(property?.coordinates) ? property.coordinates : null;
  const latitude = Number(
    property?.latitude
      ?? property?.lat
      ?? property?.coordinates?.latitude
      ?? property?.coordinates?.lat
      ?? coordinateArray?.[1]
  );
  const longitude = Number(
    property?.longitude
      ?? property?.lng
      ?? property?.lon
      ?? property?.coordinates?.longitude
      ?? property?.coordinates?.lng
      ?? coordinateArray?.[0]
  );

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

function getDistanceFromCityCenter(property, cityProfile) {
  const propertyCoordinates = getPropertyCoordinates(property);
  if (!propertyCoordinates || !cityProfile?.center) return null;
  return getDistanceMiles(propertyCoordinates, cityProfile.center);
}

function getDistanceMiles(first, second) {
  const earthRadiusMiles = 3958.8;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusMiles * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function createLocationMatch(matches, confidence, score, reason) {
  return { confidence, matches, reason, score };
}

function getWholePhraseIndex(value, phrase) {
  const match = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "i").exec(value);
  return match?.index ?? -1;
}

function average(values) {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function formatDistance(value) {
  return `${Number(value).toFixed(value < 10 ? 1 : 0)} mi`;
}

function titleCase(value) {
  return String(value || "").replace(/\b\w/g, (character) => character.toUpperCase());
}

function toRadians(value) {
  return value * (Math.PI / 180);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
