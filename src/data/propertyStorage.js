import { supabase } from "./supabaseClient";
import { optimizePropertyImageUrl } from "./propertySearchData";
import { sanitizeRentValue } from "../utils/displayFormatters";

const PROPERTY_PHOTOS_BUCKET = "property-photos";
const DEFAULT_PROPERTY_IMAGE =
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=900&q=80";

export async function getAllProperties() {
  const { data, error } = await supabase
    .from("properties")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) throw error;

  return (data || []).map(mapSupabaseProperty);
}

export async function getPublicPropertySummaries({ includeFloorPlans = false } = {}) {
  const selectFields = [
    "id",
    "name",
    "status",
    "city",
    "state",
    "zipcode",
    "management_company_id",
    "area:data->area",
    "address:data->address",
    "manager:data->manager",
    "managementCompany:data->managementCompany",
    "image:data->image",
    "cardImage:data->cardImage",
    "thumbnailImage:data->thumbnailImage",
    "imageUrl:data->imageUrl",
    "photoUrl:data->photoUrl",
    "photos:data->photos",
    "rent:data->rent",
    "effectiveRent:data->effectiveRent",
    "marketRent:data->marketRent",
    "savings:data->savings",
    "belowMarketPercent:data->belowMarketPercent",
    "requiredMonthlyFees:data->requiredMonthlyFees",
    "totalMonthlyRent:data->totalMonthlyRent",
    "special:data->special",
    "bedrooms:data->bedrooms",
    "yearBuilt:data->yearBuilt",
    "latitude:data->latitude",
    "longitude:data->longitude",
    "coordinates:data->coordinates",
    "mapAccuracy:data->mapAccuracy",
  ];

  if (includeFloorPlans) {
    selectFields.push("floorPlans:data->floorPlans");
  }

  const { data, error } = await supabase
    .from("properties")
    .select(selectFields.join(","))
    .eq("status", "Live")
    .order("updated_at", { ascending: false });

  if (error) throw error;

  return (data || []).map(mapSupabasePropertySummary);
}

export async function getAnyPropertyById(propertyId) {
  if (!propertyId) return null;

  const { data, error } = await supabase
    .from("properties")
    .select("*")
    .eq("id", String(propertyId))
    .maybeSingle();

  if (error) throw error;

  return data ? mapSupabaseProperty(data) : null;
}

export async function createStoredProperty(propertyDraft) {
  const propertyId = await createUniquePropertyId(propertyDraft.name);
  const property = await ensureManagementCompanyForProperty(
    await preparePropertyForSupabase(propertyDraft, propertyId)
  );

  const { error } = await supabase
    .from("properties")
    .insert(toSupabasePropertyRow(property));

  if (error) throw error;

  return property;
}

export async function updateStoredProperty(propertyId, updates, options = {}) {
  const existingProperty = await getAnyPropertyById(propertyId);
  const mergedProperty = {
    ...(existingProperty || {}),
    ...updates,
    id: String(propertyId),
    updated: "Just now",
  };
  const property = await ensureManagementCompanyForProperty(
    await preparePropertyForSupabase(mergedProperty, propertyId, options)
  );

  const { error } = await supabase
    .from("properties")
    .upsert(toSupabasePropertyRow(property), { onConflict: "id" });

  if (error) throw error;

  return property;
}

export async function deleteStoredProperty(propertyId) {
  const { error } = await supabase
    .from("properties")
    .delete()
    .eq("id", String(propertyId));

  if (error) throw error;
}

export function getLegacyLocalPropertyCount(options = {}) {
  return getLegacyLocalProperties(options).length;
}

export async function migrateLegacyLocalPropertiesToSupabase(options = {}) {
  const legacyProperties = getLegacyLocalProperties(options);
  const migratedProperties = [];

  for (const property of legacyProperties) {
    const propertyId = property.id || slugify(property.name) || `property-${Date.now()}`;
    const savedProperty = await updateStoredProperty(propertyId, {
      ...property,
      id: propertyId,
      updated: "Migrated from browser storage",
    }, {
      uploadPhotos: true,
    });

    migratedProperties.push(savedProperty);
  }

  if (migratedProperties.length > 0) {
    const migratedIds = new Set(getMigratedLegacyPropertyIds());

    migratedProperties.forEach((property) => migratedIds.add(property.id));
    localStorage.setItem("belowMarketLegacyPropertiesMigrated", new Date().toISOString());
    localStorage.setItem(
      "belowMarketLegacyPropertiesMigratedIds",
      JSON.stringify([...migratedIds])
    );
  }

  return migratedProperties;
}

function getLegacyLocalProperties({ includeMigrated = false } = {}) {
  if (typeof localStorage === "undefined") return [];

  try {
    const customProperties = normalizeLegacyPropertyList(
      JSON.parse(localStorage.getItem("belowMarketCustomProperties") || "[]")
    );
    const propertyUpdates = normalizeLegacyPropertyUpdates(
      JSON.parse(localStorage.getItem("belowMarketProperties") || "{}")
    );
    const deletedPropertyIds = new Set(
      JSON.parse(localStorage.getItem("belowMarketDeletedProperties") || "[]")
    );
    const migratedPropertyIds = new Set(getMigratedLegacyPropertyIds());
    const propertiesById = new Map();

    customProperties.forEach((property) => {
      if (!property?.id) return;

      propertiesById.set(property.id, {
        ...property,
        ...(propertyUpdates[property.id] || {}),
      });
    });

    Object.entries(propertyUpdates).forEach(([propertyId, updates]) => {
      if (!propertiesById.has(propertyId) && updates?.name) {
        propertiesById.set(propertyId, {
          ...updates,
          id: propertyId,
        });
      }
    });

    return [...propertiesById.values()]
      .filter(
        (property) =>
          property?.id &&
          !deletedPropertyIds.has(property.id) &&
          (includeMigrated || !migratedPropertyIds.has(property.id))
      );
  } catch (error) {
    console.error("Could not read legacy local properties.", error);
    return [];
  }
}

function normalizeLegacyPropertyList(value) {
  if (Array.isArray(value)) return value;

  if (value && typeof value === "object") {
    return Object.entries(value).map(([propertyId, property]) => ({
      ...(property || {}),
      id: property?.id || propertyId,
    }));
  }

  return [];
}

function normalizeLegacyPropertyUpdates(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;

  return {};
}

function getMigratedLegacyPropertyIds() {
  if (typeof localStorage === "undefined") return [];

  try {
    return JSON.parse(localStorage.getItem("belowMarketLegacyPropertiesMigratedIds") || "[]");
  } catch {
    return [];
  }
}

async function preparePropertyForSupabase(
  propertyDraft,
  propertyId,
  { uploadPhotos = true } = {}
) {
  const photos = uploadPhotos
    ? await uploadPhotoList(propertyDraft.photos || [], {
      propertyId,
      folder: "gallery",
    })
    : sanitizeStoredPhotoList(propertyDraft.photos || []);
  const floorPlans = await Promise.all(
    (propertyDraft.floorPlans || []).map(async (floorPlan, index) => {
      const floorPlanId = floorPlan.id || `floor-plan-${index + 1}`;
      const floorPlanPhotos = uploadPhotos
        ? await uploadPhotoList(floorPlan.photos || [], {
          propertyId,
          folder: `floor-plans/${floorPlanId}`,
        })
        : sanitizeStoredPhotoList(floorPlan.photos || []);

      return {
        ...floorPlan,
        id: floorPlanId,
        photos: floorPlanPhotos,
        image:
          getPhotoImageUrl(floorPlanPhotos[0]) ||
          getStoredImageUrl(floorPlan.image) ||
          "",
        cardImage: getCardImageUrl(
          getPhotoCardUrl(floorPlanPhotos[0]) ||
          getPhotoImageUrl(floorPlanPhotos[0]) ||
          getStoredImageUrl(floorPlan.cardImage) ||
          getStoredImageUrl(floorPlan.thumbnailImage) ||
          getStoredImageUrl(floorPlan.image),
          700
        ),
        thumbnailImage: getCardImageUrl(
          getPhotoThumbnailUrl(floorPlanPhotos[0]) ||
          getPhotoCardUrl(floorPlanPhotos[0]) ||
          getPhotoImageUrl(floorPlanPhotos[0]) ||
          getStoredImageUrl(floorPlan.thumbnailImage) ||
          getStoredImageUrl(floorPlan.cardImage) ||
          getStoredImageUrl(floorPlan.image),
          480
        ),
      };
    })
  );
  const primaryPropertyImage =
    getPhotoImageUrl(photos[0]) ||
    getStoredImageUrl(propertyDraft.image) ||
    DEFAULT_PROPERTY_IMAGE;

  return sanitizePropertyRentData({
    id: String(propertyId),
    name: propertyDraft.name,
    area: propertyDraft.area,
    manager: propertyDraft.manager,
    managementCompanyId: propertyDraft.managementCompanyId,
    managementCompany: propertyDraft.managementCompany,
    address: propertyDraft.address,
    city: propertyDraft.city,
    state: propertyDraft.state,
    zipcode: propertyDraft.zipcode,
    yearBuilt: propertyDraft.yearBuilt,
    yearRenovated: propertyDraft.yearRenovated,
    propertyClass: propertyDraft.propertyClass,
    benchmarkClass: propertyDraft.benchmarkClass,
    assetClass: propertyDraft.assetClass,
    realPage: propertyDraft.realPage,
    amenities: propertyDraft.amenities || [],
    communityAmenities: propertyDraft.communityAmenities || [],
    apartmentAmenities: propertyDraft.apartmentAmenities || [],
    unitFeatures: propertyDraft.unitFeatures || [],
    rent: propertyDraft.rent,
    marketRent: propertyDraft.marketRent,
    requiredMonthlyFees: propertyDraft.requiredMonthlyFees,
    effectiveRent: propertyDraft.effectiveRent,
    monthlyConcession: propertyDraft.monthlyConcession,
    savings: propertyDraft.savings,
    belowMarketPercent: propertyDraft.belowMarketPercent,
    status: propertyDraft.status || "Draft",
    special: propertyDraft.special,
    image: primaryPropertyImage,
    cardImage: getCardImageUrl(
      getPhotoCardUrl(photos[0]) ||
      getPhotoImageUrl(photos[0]) ||
      getStoredImageUrl(propertyDraft.cardImage) ||
      getStoredImageUrl(propertyDraft.thumbnailImage) ||
      primaryPropertyImage,
      900
    ),
    thumbnailImage: getCardImageUrl(
      getPhotoThumbnailUrl(photos[0]) ||
      getPhotoCardUrl(photos[0]) ||
      getPhotoImageUrl(photos[0]) ||
      getStoredImageUrl(propertyDraft.thumbnailImage) ||
      getStoredImageUrl(propertyDraft.cardImage) ||
      primaryPropertyImage,
      480
    ),
    photos,
    floorPlans,
    bedrooms: propertyDraft.bedrooms || [],
    schoolDistrict: propertyDraft.schoolDistrict,
    schoolGrade: propertyDraft.schoolGrade,
    schoolNote: propertyDraft.schoolNote,
    schools: propertyDraft.schools || [],
    updated: "Just now",
  });
}

function toSupabasePropertyRow(property) {
  return {
    id: property.id,
    name: property.name || "",
    status: property.status || "Draft",
    city: property.city || "",
    state: property.state || "",
    zipcode: property.zipcode || "",
    management_company_id: property.managementCompanyId || null,
    data: property,
    updated_at: new Date().toISOString(),
  };
}

function mapSupabaseProperty(row) {
  const data = row.data || {};

  return sanitizePropertyRentData({
    ...data,
    id: row.id,
    name: data.name || row.name || "",
    status: data.status || row.status || "Draft",
    city: data.city || row.city || "",
    state: data.state || row.state || "",
    zipcode: data.zipcode || row.zipcode || "",
    managementCompanyId: data.managementCompanyId || row.management_company_id || "",
    updatedAt: data.updatedAt || row.updated_at || "",
  });
}

function mapSupabasePropertySummary(row) {
  return sanitizePropertyRentData({
    id: row.id,
    name: row.name || "",
    status: row.status || "Draft",
    city: row.city || "",
    state: row.state || "",
    zipcode: row.zipcode || "",
    managementCompanyId: row.management_company_id || "",
    area: row.area || "",
    address: row.address || "",
    manager: row.manager || "",
    managementCompany: row.managementCompany || "",
    image: row.image || "",
    cardImage: row.cardImage || "",
    thumbnailImage: row.thumbnailImage || "",
    imageUrl: row.imageUrl || "",
    photoUrl: row.photoUrl || "",
    photos: Array.isArray(row.photos) ? row.photos : [],
    rent: row.rent || "",
    effectiveRent: row.effectiveRent || "",
    marketRent: row.marketRent || "",
    savings: row.savings || "",
    belowMarketPercent: row.belowMarketPercent || "",
    requiredMonthlyFees: row.requiredMonthlyFees || "",
    totalMonthlyRent: row.totalMonthlyRent || "",
    special: row.special || "",
    bedrooms: Array.isArray(row.bedrooms) ? row.bedrooms : [],
    yearBuilt: row.yearBuilt || "",
    latitude: row.latitude || "",
    longitude: row.longitude || "",
    coordinates: Array.isArray(row.coordinates) ? row.coordinates : null,
    mapAccuracy: row.mapAccuracy || "",
    floorPlans: Array.isArray(row.floorPlans) ? row.floorPlans : [],
  });
}

function sanitizePropertyRentData(property) {
  const sanitizeFloorPlan = (floorPlan) => {
    if (!floorPlan || typeof floorPlan !== "object") return floorPlan;

    return {
      ...floorPlan,
      rent: sanitizeRentValue(floorPlan.rent),
      startingRent: sanitizeRentValue(floorPlan.startingRent),
      totalMonthlyRent: sanitizeRentValue(floorPlan.totalMonthlyRent),
      effectiveRent: sanitizeRentValue(floorPlan.effectiveRent),
      marketRent: sanitizeRentValue(floorPlan.marketRent),
      availableUnits: Array.isArray(floorPlan.availableUnits)
        ? floorPlan.availableUnits.map((unit) => ({
          ...unit,
          rent: sanitizeRentValue(unit?.rent),
          startingRent: sanitizeRentValue(unit?.startingRent),
          totalMonthlyRent: sanitizeRentValue(unit?.totalMonthlyRent),
          effectiveRent: sanitizeRentValue(unit?.effectiveRent),
        }))
        : floorPlan.availableUnits,
    };
  };

  return {
    ...property,
    rent: sanitizeRentValue(property?.rent),
    startingRent: sanitizeRentValue(property?.startingRent),
    totalMonthlyRent: sanitizeRentValue(property?.totalMonthlyRent),
    effectiveRent: sanitizeRentValue(property?.effectiveRent),
    marketRent: sanitizeRentValue(property?.marketRent),
    floorPlans: Array.isArray(property?.floorPlans)
      ? property.floorPlans.map(sanitizeFloorPlan)
      : [],
  };
}

async function ensureManagementCompanyForProperty(property) {
  const managementCompanyName = String(
    property.managementCompany || property.manager || ""
  ).trim();
  const managementCompanyId =
    String(property.managementCompanyId || "").trim() ||
    (managementCompanyName ? slugify(managementCompanyName) : "");

  if (!managementCompanyId) {
    return {
      ...property,
      managementCompanyId: "",
    };
  }

  const managementCompany = {
    id: managementCompanyId,
    name: managementCompanyName || humanizeSlug(managementCompanyId),
    contactName: "",
    phone: "",
    email: "",
  };

  const { error } = await supabase.from("management_companies").upsert(
    {
      id: managementCompany.id,
      name: managementCompany.name,
      contact_name: managementCompany.contactName,
      phone: managementCompany.phone,
      email: managementCompany.email,
      data: managementCompany,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    console.warn(
      "Management company could not be linked. The property will still be saved.",
      error
    );

    return {
      ...property,
      managementCompanyId: "",
    };
  }

  return {
    ...property,
    managementCompanyId,
    managementCompany: managementCompany.name,
  };
}

function sanitizeStoredPhotoList(photos) {
  return photos
    .map((photo) => sanitizePhoto(photo, getStoredImageUrl(getPhotoImageUrl(photo))))
    .filter((photo) => getPhotoImageUrl(photo));
}

async function uploadPhotoList(photos, options) {
  const uploadedPhotos = await Promise.all(
    photos.map((photo, index) => uploadPhoto(photo, index, options))
  );

  return uploadedPhotos.filter((photo) => getPhotoImageUrl(photo));
}

async function uploadPhoto(photo, index, options) {
  const photoUrl = getPhotoImageUrl(photo);
  const cleanPhoto = sanitizePhoto(photo, photoUrl);

  if (!photoUrl || !isDataUrl(photoUrl)) {
    return cleanPhoto;
  }

  try {
    const response = await fetch(photoUrl);
    const blob = await response.blob();
    const extension = getFileExtension(blob.type, photo.name);
    const fileName = `${String(index + 1).padStart(2, "0")}-${Date.now()}-${slugify(
      photo.name || "photo"
    )}.${extension}`;
    const filePath = `${options.propertyId}/${options.folder}/${fileName}`;

    const { error } = await supabase.storage
      .from(PROPERTY_PHOTOS_BUCKET)
      .upload(filePath, blob, {
        cacheControl: "31536000",
        contentType: blob.type || "image/jpeg",
        upsert: true,
      });

    if (error) {
      console.warn(
        "Property photo upload skipped. Create the property-photos bucket to save uploaded images.",
        error
      );

      return sanitizePhoto(photo, "");
    }

    const { data } = supabase.storage
      .from(PROPERTY_PHOTOS_BUCKET)
      .getPublicUrl(filePath);

    return {
      ...cleanPhoto,
      url: data.publicUrl,
      storagePath: filePath,
      storedSize: blob.size,
    };
  } catch (error) {
    console.warn(
      "Property photo upload skipped. The property record will still be saved.",
      error
    );

    return sanitizePhoto(photo, "");
  }
}

function sanitizePhoto(photo, fallbackUrl = "") {
  const imageUrl = fallbackUrl || getPhotoImageUrl(photo);
  const cardUrl = getStoredImageUrl(photo?.cardUrl) || getCardImageUrl(imageUrl, 900);
  const thumbnailUrl =
    getStoredImageUrl(photo?.thumbnailUrl) ||
    getStoredImageUrl(photo?.thumbUrl) ||
    getCardImageUrl(cardUrl || imageUrl, 480);

  return {
    id: photo?.id || `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: photo?.name || "Property photo",
    category: photo?.category || "Property",
    url: imageUrl,
    cardUrl,
    thumbnailUrl,
    originalSize: photo?.originalSize,
    storedSize: photo?.storedSize,
    storagePath: photo?.storagePath,
  };
}

function getPhotoImageUrl(photo) {
  return [
    photo?.url,
    photo?.src,
    photo?.dataUrl,
    photo?.previewUrl,
    photo?.image,
  ].find(Boolean) || "";
}

function getPhotoCardUrl(photo) {
  return [photo?.cardUrl, photo?.thumbnailUrl, photo?.thumbUrl].find(Boolean) || "";
}

function getPhotoThumbnailUrl(photo) {
  return [photo?.thumbnailUrl, photo?.thumbUrl, photo?.cardUrl].find(Boolean) || "";
}

function getCardImageUrl(imageUrl, width) {
  return optimizePropertyImageUrl(getStoredImageUrl(imageUrl), width);
}

function getStoredImageUrl(imageUrl) {
  if (!imageUrl || isDataUrl(imageUrl)) return "";

  return imageUrl;
}

function isDataUrl(value) {
  return String(value || "").startsWith("data:");
}

async function createUniquePropertyId(name) {
  const fallbackId = `property-${Date.now()}`;
  const baseId = slugify(name) || fallbackId;
  const { data, error } = await supabase.from("properties").select("id");

  if (error) throw error;

  const existingIds = new Set((data || []).map((property) => property.id));
  let propertyId = baseId;
  let suffix = 2;

  while (existingIds.has(propertyId)) {
    propertyId = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return propertyId;
}

function getFileExtension(contentType, fileName = "") {
  const fileExtension = String(fileName).split(".").pop()?.toLowerCase();

  if (["jpg", "jpeg", "png", "webp"].includes(fileExtension)) {
    return fileExtension === "jpeg" ? "jpg" : fileExtension;
  }

  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";

  return "jpg";
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function humanizeSlug(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}
