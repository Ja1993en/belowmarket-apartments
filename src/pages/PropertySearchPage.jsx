import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Check, ChevronLeft, ChevronRight, MapPin, MessageSquare, Navigation, Scale, Search, Trash2, X } from "lucide-react";
import CompareSavedOptionsPanel from "../components/propertySearch/CompareSavedOptionsPanel";
import { getPublicPropertySummaries } from "../data/propertyStorage";
import { saveLocalLead } from "../data/leadStorage";
import { saveSupabaseLead } from "../data/supabaseLeadStorage";
import { saveLeadEventInBackground } from "../data/supabaseLeadEvents";
import { isLocalFallbackEnabled } from "../data/supabaseClient";
import {
  calculateEstimatedRentAfterSpecial,
  getRentConcessionDetails,
  isNonRentOnlySpecialText,
} from "../utils/rentSpecials";
import { trackGoogleAdsLeadConversion } from "../utils/googleAdsTracking";
import {
  createMapboxMap,
  handleMapboxInitializationError,
} from "../utils/mapboxRuntime";
import {
  buildLocationSearchContext,
  getLocationEntryHelperText,
} from "../utils/locationMatching";
import {
  getBudgetQualificationMessage,
} from "../utils/leadQualification";
import {
  clearCompareSelections,
  getCompareFloorPlanItemKey,
  getCompareFloorPlanItems,
  getComparePropertyIds,
  removeCompareFloorPlanItem,
  removeCompareFloorPlanItemsForProperty,
  removeComparePropertyId,
  toggleComparePropertyId,
} from "../data/renterPreferenceStorage";

import {
  getPropertyAddressLabel,
  getPhotoImageUrl,
  getPropertyPrimaryImage,
  getPropertySearchSuggestions,
  getPublicSearchProperties,
  hasPreciseStreetAddress,
  isReliableGeocodeResult,
  matchesPropertySearch,
} from "../data/propertySearchData";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
const DALLAS_CENTER = [-96.797, 32.7767];
const SPECIAL_FILTER_OPTIONS = [
  { label: "4 weeks free", weeks: 4 },
  { label: "6 weeks free", weeks: 6 },
  { label: "8 weeks free", weeks: 8 },
];
const BED_FILTER_OPTIONS = [
  { label: "Studio", value: "studio" },
  { label: "1 bd", value: "1" },
  { label: "2 bd", value: "2" },
  { label: "3+ bd", value: "3plus" },
];
const mapboxGeocodeRequests = new Map();
const FLOOR_PLAN_SCROLL_TARGET_KEY = "bma-scroll-target";
const PROPERTY_RESULTS_PER_PAGE = 18;
const MAP_GEOCODE_BATCH_SIZE = 6;
const emptyRequestInfoForm = {
  name: "",
  phone: "",
  email: "",
  area: "",
  bedrooms: "",
  budget: "",
  moveIn: "",
  contactMethod: "",
  smsConsent: false,
  notes: "",
};

function getTrackingValue(searchParams, key) {
  return searchParams.get(key)?.trim() || "";
}

function getAdTracking(searchParams) {
  const utmSource = getTrackingValue(searchParams, "utm_source");
  const utmMedium = getTrackingValue(searchParams, "utm_medium");
  const utmCampaign = getTrackingValue(searchParams, "utm_campaign");
  const utmTerm = getTrackingValue(searchParams, "utm_term");
  const utmContent = getTrackingValue(searchParams, "utm_content");
  const gclid = getTrackingValue(searchParams, "gclid");

  return {
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
    gclid,
    landingPage: `${window.location.pathname}${window.location.search}`,
    referrer: document.referrer || "",
    hasPaidTracking:
      Boolean(gclid) ||
      utmSource.toLowerCase() === "google" ||
      utmMedium.toLowerCase().includes("paid") ||
      utmMedium.toLowerCase().includes("cpc"),
  };
}

async function sendLeadNotification(lead) {
  try {
    const response = await fetch("/api/send-lead-email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        ...lead,
        adminUrl: `${window.location.origin}/admin/leads/${lead.id}`,
      }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      console.warn(body.error || "Lead email notification was not sent.");
    }
  } catch (error) {
    console.warn("Lead email notification was not sent.", error);
  }
}

function sendLeadNotificationInBackground(lead) {
  sendLeadNotification(lead).catch((error) => {
    console.warn("Lead email notification was not sent.", error);
  });
}

function getFloorPlansRoute(propertyId) {
  return `/properties/${propertyId}?section=floor-plans#floor-plans`;
}

function rememberFloorPlanSectionTarget() {
  try {
    window.sessionStorage?.setItem(FLOOR_PLAN_SCROLL_TARGET_KEY, "floor-plans");
  } catch {
    // Navigation still carries the query/hash target when session storage is unavailable.
  }
}

function getPaginationPages(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pageSet = new Set([
    1,
    totalPages,
    currentPage - 1,
    currentPage,
    currentPage + 1,
  ]);
  const pages = [...pageSet]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((firstPage, secondPage) => firstPage - secondPage);
  const paginationItems = [];

  pages.forEach((page, index) => {
    const previousPage = pages[index - 1];

    if (previousPage && page - previousPage > 1) {
      paginationItems.push(`ellipsis-${previousPage}-${page}`);
    }

    paginationItems.push(page);
  });

  return paginationItems;
}

export default function PropertySearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const searchFromUrl = searchParams.get("search") || "";
  const [searchTerm, setSearchTerm] = useState(searchFromUrl);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selectedArea, setSelectedArea] = useState(null);
  const [customPriceMin, setCustomPriceMin] = useState("");
  const [customPriceMax, setCustomPriceMax] = useState("");
  const [selectedBedroomFilter, setSelectedBedroomFilter] = useState("");
  const [selectedSpecialWeeks, setSelectedSpecialWeeks] = useState([]);
  const [isPriceFilterOpen, setIsPriceFilterOpen] = useState(false);
  const [isBedsFilterOpen, setIsBedsFilterOpen] = useState(false);
  const [isSpecialFilterOpen, setIsSpecialFilterOpen] = useState(false);
  const [mappableSearchProperties, setMappableSearchProperties] = useState([]);
  const [allProperties, setAllProperties] = useState([]);
  const [propertyLoadError, setPropertyLoadError] = useState("");
  const [comparePropertyIds, setComparePropertyIds] = useState(getComparePropertyIds);
  const [compareFloorPlanItems, setCompareFloorPlanItems] = useState(getCompareFloorPlanItems);
  const [activeCompareTab, setActiveCompareTab] = useState("Properties");
  const [hoveredMapPropertyId, setHoveredMapPropertyId] = useState("");
  const [selectedMapPropertyId, setSelectedMapPropertyId] = useState("");
  const [mobileMapSelectedPropertyId, setMobileMapSelectedPropertyId] = useState("");
  const [currentResultsPage, setCurrentResultsPage] = useState(1);
  const [compareNotice, setCompareNotice] = useState("");
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [isMobileMapModalOpen, setIsMobileMapModalOpen] = useState(false);
  const [requestInfoProperty, setRequestInfoProperty] = useState(null);
  const [desktopMapTopOffset, setDesktopMapTopOffset] = useState(128);
  const [desktopMapSurfaceHeight, setDesktopMapSurfaceHeight] = useState(460);
  const topbarRef = useRef(null);
  const resultCardRefs = useRef(new Map());
  const resultsTopRef = useRef(null);
  const searchFormRef = useRef(null);
  const properties = useMemo(() => getPublicSearchProperties(allProperties), [allProperties]);
  const locationSearchContext = useMemo(
    () => buildLocationSearchContext(properties, searchFromUrl),
    [properties, searchFromUrl]
  );
  const searchMatchedProperties = useMemo(
    () =>
      properties.filter((property) =>
        matchesPropertySearch(property, searchFromUrl, locationSearchContext)
      ),
    [locationSearchContext, properties, searchFromUrl]
  );
  const specialMatchedProperties = useMemo(() => {
    if (selectedSpecialWeeks.length === 0) return searchMatchedProperties;

    return searchMatchedProperties.filter((property) =>
      selectedSpecialWeeks.some((weeks) =>
        propertyHasWeeksFreeSpecial(property, Number(weeks))
      )
    );
  }, [searchMatchedProperties, selectedSpecialWeeks]);
  const selectedPriceFilter = useMemo(
    () =>
      getSelectedPriceFilter(
        customPriceMin,
        customPriceMax
      ),
    [customPriceMax, customPriceMin]
  );
  const filterMatchedProperties = useMemo(() => {
    return specialMatchedProperties.filter((property) => {
      return (
        propertyMatchesPriceFilter(property, selectedPriceFilter, selectedBedroomFilter) &&
        propertyMatchesBedroomFilter(property, selectedBedroomFilter)
      );
    });
  }, [selectedBedroomFilter, selectedPriceFilter, specialMatchedProperties]);
  const filteredProperties = useMemo(() => {
    if (!selectedArea) return filterMatchedProperties;

    const mappablePropertiesById = new Map(
      mappableSearchProperties.map((property) => [property.id, property])
    );

    return filterMatchedProperties.filter((property) => {
      const mappableProperty = mappablePropertiesById.get(property.id);
      if (!mappableProperty) return false;

      if (selectedArea.type === "polygon") {
        return isPointInsidePolygon(
          {
            latitude: mappableProperty.latitude,
            longitude: mappableProperty.longitude,
          },
          selectedArea.polygon
        );
      }

      const distanceFromCenter = getDistanceMiles(
        selectedArea.center,
        {
          latitude: mappableProperty.latitude,
          longitude: mappableProperty.longitude,
        }
      );

      return distanceFromCenter <= selectedArea.radiusMiles;
    });
  }, [filterMatchedProperties, mappableSearchProperties, selectedArea]);
  const mappableFilteredProperties = useMemo(() => {
    const filteredPropertyIds = new Set(
      filteredProperties.map((property) => property.id)
    );

    return mappableSearchProperties.filter((property) =>
      filteredPropertyIds.has(property.id)
    );
  }, [filteredProperties, mappableSearchProperties]);
  const selectedSpecialLabel =
    selectedSpecialWeeks.length === 1
      ? `${selectedSpecialWeeks[0]} weeks free`
      : selectedSpecialWeeks.length > 1
        ? `${selectedSpecialWeeks.length} specials`
        : "";
  const selectedPriceLabel = selectedPriceFilter?.label || "";
  const selectedBedroomLabel = getSelectedBedroomLabel(selectedBedroomFilter);
  const suggestions = useMemo(
    () =>
      getPropertySearchSuggestions(properties, searchTerm, 8, {
        includeDefault: isSearchFocused,
      }),
    [isSearchFocused, properties, searchTerm]
  );
  const shouldShowSearchSuggestions = isSearchFocused && suggestions.length > 0;
  const compareProperties = useMemo(
    () => {
      const comparedPropertyIds = new Set([
        ...comparePropertyIds,
        ...compareFloorPlanItems.map((item) => item.propertyId),
      ]);

      return Array.from(comparedPropertyIds)
        .map((propertyId) =>
          properties.find((property) => property.id === propertyId)
        )
        .filter(Boolean);
    },
    [compareFloorPlanItems, comparePropertyIds, properties]
  );
  const compareFloorPlanRows = useMemo(
    () =>
      compareFloorPlanItems.map((item) => {
        const property =
          properties.find((propertyItem) => propertyItem.id === item.propertyId) || null;
        const floorPlan = findSearchCompareFloorPlan(property, item);
        const rent =
          item.rent || floorPlan?.totalMonthlyRent || floorPlan?.rent || floorPlan?.startingRent || "";
        const effectiveRent =
          item.effectiveRent || floorPlan?.effectiveRent || rent;
        const special =
          item.special || floorPlan?.special?.label || floorPlan?.currentSpecial || "";

        return {
          ...item,
          rent,
          normalRent: rent,
          effectiveRent,
          special,
          available: item.available || floorPlan?.available || floorPlan?.availability || "",
          compareKey: getCompareFloorPlanItemKey(item),
          property,
          floorPlan,
        };
      }),
    [compareFloorPlanItems, properties]
  );
  const propertyCompareRows = useMemo(
    () =>
      compareProperties.map((property) => {
        const selectedFloorPlanRows = compareFloorPlanRows.filter(
          (row) => row.propertyId === property.id
        );

        return {
          property: {
            ...property,
            floorPlanCount: selectedFloorPlanRows.length,
          },
          priceSummary: getSelectedComparePriceSummary(property, selectedFloorPlanRows),
        };
      }),
    [compareFloorPlanRows, compareProperties]
  );
  const floorPlanDetailRows = useMemo(
    () =>
      compareFloorPlanRows.map((row) => ({
        id: row.compareKey,
        type: "Floor Plan",
        title: row.floorPlanName,
        propertyName: row.propertyName,
        beds: formatBedroomLabel(row.beds, row.floorPlanName),
        baths: row.baths ? `${row.baths} ba` : "Baths not listed",
        sqft: row.sqft ? `${row.sqft} sq ft` : "Sq ft not listed",
        normalRent: row.rent || "Contact",
        effectiveRent: row.effectiveRent || row.rent || "Contact",
        special: row.special || "No special listed",
        availability: row.available || "Availability not listed",
        availabilityLink: "",
        linkTo: getFloorPlansRoute(row.propertyId),
        actionLabel: "View floor plans",
        image: row.image || getPropertyPrimaryImage(row.property || {}),
      })),
    [compareFloorPlanRows]
  );
  const propertyDetailRows = useMemo(
    () =>
      propertyCompareRows.map(({ property, priceSummary }) => ({
        id: property.id,
        type: "Property",
        title: property.name,
        propertyName: property.area || property.city || "Dallas area",
        beds: getBedsLabel(property),
        baths: "Varies",
        sqft: "Varies",
        normalRent: priceSummary.normalRentLabel,
        effectiveRent: priceSummary.effectiveRentLabel,
        special: priceSummary.specialLabel || property.special || "No special listed",
        availability: property.availability || "Needs floor plan",
        availabilityLink: getFloorPlansRoute(property.id),
        linkTo: getFloorPlansRoute(property.id),
        actionLabel: "Add floor plan",
        image: getPropertyPrimaryImage(property),
      })),
    [propertyCompareRows]
  );
  const compareDetailRows =
    floorPlanDetailRows.length > 0 ? floorPlanDetailRows : propertyDetailRows;
  const compareDetailMode =
    floorPlanDetailRows.length > 0 ? "floorPlans" : "properties";
  const hasCompareItems =
    compareFloorPlanRows.length > 0 || propertyCompareRows.length > 0;
  const compareItemCount = propertyCompareRows.length;
  const desktopMapStickyClass = hasCompareItems
    ? "hidden md:sticky md:order-2 md:block"
    : "hidden md:sticky md:order-2 md:block";
  const desktopMapSurfaceClass = hasCompareItems
    ? "bma-map-surface relative h-[360px] rounded-none border-0 shadow-none md:h-[clamp(320px,calc(100vh-16rem),560px)]"
    : "bma-map-surface relative h-[360px] rounded-none border-0 shadow-none md:h-[clamp(340px,calc(100vh-12rem),620px)]";
  const totalResultsPages = Math.max(
    1,
    Math.ceil(filteredProperties.length / PROPERTY_RESULTS_PER_PAGE)
  );
  const safeResultsPage = Math.min(currentResultsPage, totalResultsPages);
  const visibleResultStartIndex =
    filteredProperties.length > 0
      ? (safeResultsPage - 1) * PROPERTY_RESULTS_PER_PAGE
      : 0;
  const visibleFilteredProperties = useMemo(
    () =>
      filteredProperties.slice(
        visibleResultStartIndex,
        visibleResultStartIndex + PROPERTY_RESULTS_PER_PAGE
      ),
    [filteredProperties, visibleResultStartIndex]
  );
  const visibleResultCount = visibleFilteredProperties.length;
  const visibleResultEndIndex = visibleResultStartIndex + visibleResultCount;
  const hasMultipleResultsPages = totalResultsPages > 1;
  const selectedMapPropertyIsVisible =
    selectedMapPropertyId &&
    filteredProperties.some((property) => property.id === selectedMapPropertyId);
  const highlightedMapPropertyId =
    hoveredMapPropertyId || (selectedMapPropertyIsVisible ? selectedMapPropertyId : "");
  const mobileMapSelectedProperty = useMemo(
    () =>
      mappableFilteredProperties.find(
        (property) => property.id === mobileMapSelectedPropertyId
      ) ||
      filteredProperties.find((property) => property.id === mobileMapSelectedPropertyId) ||
      null,
    [filteredProperties, mappableFilteredProperties, mobileMapSelectedPropertyId]
  );
  const paginationPages = useMemo(
    () => getPaginationPages(safeResultsPage, totalResultsPages),
    [safeResultsPage, totalResultsPages]
  );

  const handleMapPropertySelect = useCallback((propertyId) => {
    setSelectedMapPropertyId(propertyId);
    setHoveredMapPropertyId(propertyId);

    window.setTimeout(() => {
      resultCardRefs.current.get(propertyId)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 0);
  }, []);

  const handleMobileMapPropertySelect = useCallback((propertyId) => {
    setSelectedMapPropertyId(propertyId);
    setHoveredMapPropertyId(propertyId);
    setMobileMapSelectedPropertyId(propertyId);
  }, []);

  const closeMobileMapModal = useCallback(() => {
    setIsMobileMapModalOpen(false);
    setMobileMapSelectedPropertyId("");
  }, []);

  const handleMobileMapViewDetails = useCallback(
    (propertyId) => {
      closeMobileMapModal();
      navigate(`/properties/${propertyId}`);
    },
    [closeMobileMapModal, navigate]
  );

  const handleMobileMapRequestInfo = useCallback(
    (property) => {
      closeMobileMapModal();
      setRequestInfoProperty(property);
    },
    [closeMobileMapModal]
  );

  const handleResultsPageChange = useCallback(
    (nextPage) => {
      const pageNumber = Math.max(1, Math.min(nextPage, totalResultsPages));

      setCurrentResultsPage(pageNumber);
      window.setTimeout(() => {
        resultsTopRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 0);
    },
    [totalResultsPages]
  );

  useEffect(() => {
    let isMounted = true;

    getPublicPropertySummaries({ includeFloorPlans: true })
      .then((savedProperties) => {
        if (!isMounted) return;

        setAllProperties(savedProperties);
        setPropertyLoadError("");
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) {
          setAllProperties([]);
          setPropertyLoadError("Could not load live property summaries from Supabase.");
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    setCurrentResultsPage(1);
  }, [
    customPriceMax,
    customPriceMin,
    searchFromUrl,
    selectedArea,
    selectedBedroomFilter,
    selectedSpecialWeeks,
  ]);

  useEffect(() => {
    let isMounted = true;
    let resolveTimer = null;

    const propertiesWithCoordinates = filterMatchedProperties
      .map((property) => {
        const existingCoordinates = getPropertyCoordinates(property);

        return existingCoordinates
          ? {
              ...property,
              ...existingCoordinates,
            }
          : null;
      })
      .filter(Boolean);

    setMappableSearchProperties(propertiesWithCoordinates);

    const resolveMaps = () => {
      resolveMappableProperties(filterMatchedProperties)
        .then((resolvedProperties) => {
          if (isMounted) {
            setMappableSearchProperties(resolvedProperties);
          }
        })
        .catch((error) => {
          console.error(error);
          if (isMounted) {
            setMappableSearchProperties(propertiesWithCoordinates);
          }
        });
    };

    resolveTimer = window.setTimeout(
      resolveMaps,
      propertiesWithCoordinates.length > 0 ? 1200 : 250
    );

    return () => {
      isMounted = false;
      window.clearTimeout(resolveTimer);
    };
  }, [filterMatchedProperties]);

  const submitSearch = (event) => {
    event.preventDefault();

    const query = searchTerm.trim();
    setSelectedArea(null);
    setIsSearchFocused(false);
    setSearchParams(query ? { search: query } : {});
  };

  const selectSuggestion = (suggestion) => {
    setIsSearchFocused(false);
    setSearchTerm(suggestion.value);

    if (suggestion.type === "Property" && suggestion.propertyId) {
      navigate(`/properties/${suggestion.propertyId}`);
      return;
    }

    setSearchParams({ search: suggestion.value });
    setSelectedArea(null);
  };

  const handleClearCompare = useCallback(() => {
    const clearedSelections = clearCompareSelections();

    setComparePropertyIds(clearedSelections.propertyIds);
    setCompareFloorPlanItems(clearedSelections.floorPlanItems);
    setCompareNotice("Compare list cleared.");
    setIsCompareModalOpen(false);
  }, []);

  const handleViewCompare = useCallback(() => {
    setIsCompareModalOpen(true);
  }, []);

  const handleOpenRequestInfo = useCallback((property) => {
    setRequestInfoProperty(property);
  }, []);

  const handleCloseRequestInfo = useCallback(() => {
    setRequestInfoProperty(null);
  }, []);

  const handleRequestInfoSubmitted = useCallback(() => {
    navigate("/thank-you", { replace: true });
  }, [navigate]);

  const handleTogglePropertyCompare = useCallback(
    (property) => {
      const isAlreadyCompared = comparePropertyIds.includes(property.id);
      const updatedCompareIds = toggleComparePropertyId(property.id);

      setComparePropertyIds(updatedCompareIds);
      setActiveCompareTab("Properties");

      if (isAlreadyCompared) {
        setCompareNotice(`${property.name} removed from compare.`);
        return;
      }

      setCompareNotice(`${property.name} added. Open your compare list below.`);
    },
    [comparePropertyIds]
  );

  useEffect(() => {
    if (!compareNotice) return undefined;

    const noticeTimer = window.setTimeout(() => {
      setCompareNotice("");
    }, 4500);

    return () => window.clearTimeout(noticeTimer);
  }, [compareNotice]);

  useEffect(() => {
    if (!hasCompareItems) {
      setIsCompareModalOpen(false);
    }
  }, [hasCompareItems]);

  useEffect(() => {
    if (!isPriceFilterOpen && !isBedsFilterOpen && !isSpecialFilterOpen) {
      return undefined;
    }

    const handleOutsideFilterPointerDown = (event) => {
      if (searchFormRef.current?.contains(event.target)) return;

      setIsPriceFilterOpen(false);
      setIsBedsFilterOpen(false);
      setIsSpecialFilterOpen(false);
    };

    document.addEventListener("pointerdown", handleOutsideFilterPointerDown);

    return () => {
      document.removeEventListener("pointerdown", handleOutsideFilterPointerDown);
    };
  }, [isBedsFilterOpen, isPriceFilterOpen, isSpecialFilterOpen]);

  useEffect(() => {
    if (typeof window === "undefined" || !topbarRef.current) return undefined;

    const updateDesktopMapLayout = () => {
      const topbarHeight =
        topbarRef.current?.getBoundingClientRect().height || 0;
      const nextOffset = Math.ceil(topbarHeight + 12);
      const viewportHeight = window.visualViewport?.height || window.innerHeight;
      const mapCardHeaderHeight = 62;
      const bottomBreathingRoom = hasCompareItems ? 88 : 16;
      const availableMapHeight =
        viewportHeight -
        nextOffset -
        mapCardHeaderHeight -
        bottomBreathingRoom;
      const nextMapHeight = Math.max(
        220,
        Math.floor(availableMapHeight)
      );

      setDesktopMapTopOffset((currentOffset) =>
        currentOffset === nextOffset ? currentOffset : nextOffset
      );

      setDesktopMapSurfaceHeight((currentHeight) =>
        currentHeight === nextMapHeight ? currentHeight : nextMapHeight
      );
    };

    updateDesktopMapLayout();

    const topbarResizeObserver =
      "ResizeObserver" in window
        ? new window.ResizeObserver(updateDesktopMapLayout)
        : null;

    topbarResizeObserver?.observe(topbarRef.current);
    window.addEventListener("resize", updateDesktopMapLayout);
    window.visualViewport?.addEventListener("resize", updateDesktopMapLayout);

    return () => {
      topbarResizeObserver?.disconnect();
      window.removeEventListener("resize", updateDesktopMapLayout);
      window.visualViewport?.removeEventListener(
        "resize",
        updateDesktopMapLayout
      );
    };
  }, [hasCompareItems]);

  const renderComparePanel = ({ isMobileModal = false } = {}) => (
    <CompareSavedOptionsPanel
      activeTab={activeCompareTab}
      compareDetailMode={compareDetailMode}
      compareDetailRows={compareDetailRows}
      compareFloorPlanRows={compareFloorPlanRows}
      formatBedroomLabel={formatBedroomLabel}
      getSearchDealScore={getSearchDealScore}
      isMobileModal={isMobileModal}
      onClearCompare={handleClearCompare}
      onRemoveFloorPlan={(row) =>
        setCompareFloorPlanItems(removeCompareFloorPlanItem(row))
      }
      onRemoveProperty={(propertyId) => {
        setComparePropertyIds(removeComparePropertyId(propertyId));
        setCompareFloorPlanItems(removeCompareFloorPlanItemsForProperty(propertyId));
      }}
      onBeforeFloorPlanNavigation={() => setIsCompareModalOpen(false)}
      propertyCompareRows={propertyCompareRows}
      setActiveTab={setActiveCompareTab}
    />
  );

  return (
    <main className="min-h-screen bg-[#f5f8f1] pb-24 text-[#102426]">
      <section
        ref={topbarRef}
        className="bma-topbar sticky top-0 z-40 px-3 py-2"
      >
        <div className="bma-shell">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <Link to="/" className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#173f3f] text-[10px] font-black text-[#f2b84b]">
                BMA
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-[#102426]">
                  Below Market Apartments
                </span>
                <span className="block text-xs font-bold text-[#526260]">
                  Verified specials, ranked by deal value
                </span>
              </span>
            </Link>

            <Link
              to="/start"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#f2b84b] px-3 py-2 text-xs font-black text-[#102426] hover:bg-[#f9d783]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Ask a Locator
            </Link>
          </div>

          <form
            ref={searchFormRef}
            onSubmit={submitSearch}
            className="relative rounded-xl border border-[#d7e6df] bg-white p-1.5 shadow-sm sm:p-2"
          >
            <div className="grid gap-1.5">
              <div className="grid gap-1.5">
                <div className="grid gap-1.5 md:grid-cols-[minmax(220px,1fr)_auto_auto] md:items-center md:gap-1 lg:grid-cols-[minmax(420px,1fr)_auto_auto] lg:gap-1.5 xl:grid-cols-[minmax(520px,1fr)_auto_auto]">
                <div className="relative min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2d7dd2]" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    onFocus={() => {
                      setIsSearchFocused(true);
                      setIsPriceFilterOpen(false);
                      setIsBedsFilterOpen(false);
                      setIsSpecialFilterOpen(false);
                    }}
                    onBlur={() => {
                      window.setTimeout(() => setIsSearchFocused(false), 120);
                    }}
                    placeholder="City, neighborhood, property, or special"
                    autoComplete="off"
                    className="bma-focus-ring h-10 w-full rounded-lg border border-[#b8d9d0] bg-[#f9fbf8] pl-9 pr-3 text-sm font-bold text-[#102426] outline-none sm:h-11"
                  />
                </div>

                <div className="flex min-w-0 flex-wrap gap-1 overflow-visible rounded-lg bg-[#f5f8f1] p-1 ring-1 ring-[#d7e6df] md:flex-nowrap">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPriceFilter) {
                        setCustomPriceMin("");
                        setCustomPriceMax("");
                        setIsPriceFilterOpen(false);
                        setSelectedArea(null);
                        return;
                      }

                      setIsPriceFilterOpen((currentValue) => !currentValue);
                      setIsBedsFilterOpen(false);
                      setIsSpecialFilterOpen(false);
                    }}
                    className={`h-7 shrink-0 rounded-md border px-2 text-[10px] font-black sm:h-8 sm:px-2.5 sm:text-xs ${
                      selectedPriceFilter
                        ? "border-[#2d7dd2] bg-[#eef5ff] text-[#174a7c] hover:bg-[#dbeeff]"
                        : "border-[#d7e6df] bg-white text-[#102426] hover:bg-[#f5f8f1]"
                    }`}
                    title={selectedPriceFilter ? "Remove price filter" : "Open price filter"}
                  >
                    {selectedPriceLabel || "Price"} {selectedPriceFilter ? "x" : ""}
                  </button>

                  {isPriceFilterOpen && (
                    <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-72 overflow-hidden rounded-xl border border-[#d7e6df] bg-white shadow-2xl sm:w-80">
                      <div className="border-b border-[#edf4ef] px-4 py-3.5">
                        <p className="text-xs font-black uppercase text-[#526260]">
                          Monthly budget
                        </p>
                        <p className="mt-1.5 text-xs font-semibold leading-5 text-[#526260]">
                          Filters use listed rent because approval is usually based on normal monthly rent.
                        </p>
                      </div>
                      <div className="p-4">
                        <div className="grid grid-cols-2 gap-3">
                          <label className="grid gap-1.5">
                            <span className="text-[10px] font-black uppercase text-[#526260]">
                              Min
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={customPriceMin}
                              onChange={(event) => {
                                setCustomPriceMin(event.target.value);
                                setSelectedArea(null);
                              }}
                              placeholder="900"
                              className="h-11 w-full rounded-xl border border-[#d7e6df] bg-[#f9fbf8] px-3 text-sm font-black text-[#102426] outline-none transition focus:border-[#2d7dd2] focus:bg-white"
                            />
                          </label>
                          <label className="grid gap-1.5">
                            <span className="text-[10px] font-black uppercase text-[#526260]">
                              Max
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={customPriceMax}
                              onChange={(event) => {
                                setCustomPriceMax(event.target.value);
                                setSelectedArea(null);
                              }}
                              placeholder="1600"
                              className="h-11 w-full rounded-xl border border-[#d7e6df] bg-[#f9fbf8] px-3 text-sm font-black text-[#102426] outline-none transition focus:border-[#2d7dd2] focus:bg-white"
                            />
                          </label>
                        </div>
                        <p className="mt-3 text-[11px] font-semibold leading-4 text-[#526260]">
                          Enter numbers only. Leave either side blank if it does not matter.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPriceMin("");
                          setCustomPriceMax("");
                          setIsPriceFilterOpen(false);
                          setSelectedArea(null);
                        }}
                        className="w-full border-t border-[#edf4ef] px-4 py-3 text-left text-sm font-black text-[#c9341c] transition hover:bg-[#fff0ea]"
                      >
                        Clear price filter
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedBedroomFilter) {
                        setSelectedBedroomFilter("");
                        setIsBedsFilterOpen(false);
                        setSelectedArea(null);
                        return;
                      }

                      setIsBedsFilterOpen((currentValue) => !currentValue);
                      setIsPriceFilterOpen(false);
                      setIsSpecialFilterOpen(false);
                    }}
                    className={`h-7 shrink-0 rounded-md border px-2 text-[10px] font-black sm:h-8 sm:px-2.5 sm:text-xs ${
                      selectedBedroomFilter
                        ? "border-[#1f6f63] bg-[#e7f3ee] text-[#1f6f63] hover:bg-[#d8efe6]"
                        : "border-[#d7e6df] bg-white text-[#102426] hover:bg-[#f5f8f1]"
                    }`}
                    title={selectedBedroomFilter ? "Remove beds filter" : "Open beds filter"}
                  >
                    {selectedBedroomLabel || "Beds"} {selectedBedroomFilter ? "x" : ""}
                  </button>

                  {isBedsFilterOpen && (
                    <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-44 overflow-hidden rounded-lg border border-[#d7e6df] bg-white shadow-2xl">
                      {BED_FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setSelectedBedroomFilter(option.value);
                            setIsBedsFilterOpen(false);
                            setSelectedArea(null);
                          }}
                          className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-black hover:bg-[#f5f8f1] ${
                            selectedBedroomFilter === option.value
                              ? "bg-[#e7f3ee] text-[#1f6f63]"
                              : "text-[#102426]"
                          }`}
                        >
                          {option.label}
                          {selectedBedroomFilter === option.value && (
                            <span className="text-xs uppercase text-[#1f6f63]">Active</span>
                          )}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBedroomFilter("");
                          setIsBedsFilterOpen(false);
                          setSelectedArea(null);
                        }}
                        className="w-full border-t border-[#edf4ef] px-4 py-3 text-left text-sm font-black text-[#e4572e] hover:bg-[#fff0ea]"
                      >
                        Clear beds filter
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSpecialFilterOpen((currentValue) => !currentValue);
                      setIsPriceFilterOpen(false);
                      setIsBedsFilterOpen(false);
                    }}
                    className={`h-7 shrink-0 rounded-md border px-2 text-[10px] font-black sm:h-8 sm:px-2.5 sm:text-xs ${
                      selectedSpecialWeeks.length > 0
                        ? "border-[#f2b84b] bg-[#fff8e6] text-[#8a5b0a] hover:bg-[#fff0c7]"
                        : "border-[#d7e6df] bg-white text-[#102426] hover:bg-[#f5f8f1]"
                    }`}
                    aria-expanded={isSpecialFilterOpen}
                    title={
                      selectedSpecialWeeks.length > 0
                        ? "Edit special filters"
                        : "Open specials filter"
                    }
                  >
                    {selectedSpecialLabel || "Specials"}
                  </button>

                  {isSpecialFilterOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 overflow-hidden rounded-lg border border-[#d7e6df] bg-white shadow-2xl">
                      <div className="border-b border-[#edf4ef] px-4 py-3">
                        <p className="text-xs font-black uppercase text-[#526260]">
                          Select specials
                        </p>
                        <p className="mt-1 text-[11px] font-semibold leading-4 text-[#526260]">
                          Choose one or more offers. Results can match any selected offer.
                        </p>
                      </div>
                      {SPECIAL_FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.weeks}
                          type="button"
                          onClick={() => {
                            const optionValue = String(option.weeks);
                            setSelectedSpecialWeeks((currentValues) =>
                              currentValues.includes(optionValue)
                                ? currentValues.filter((value) => value !== optionValue)
                                : [...currentValues, optionValue].sort(
                                    (firstValue, secondValue) =>
                                      Number(firstValue) - Number(secondValue)
                                  )
                            );
                            setSelectedArea(null);
                          }}
                          aria-pressed={selectedSpecialWeeks.includes(String(option.weeks))}
                          className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-black hover:bg-[#f5f8f1] ${
                            selectedSpecialWeeks.includes(String(option.weeks))
                              ? "bg-[#fff8e6] text-[#8a5b0a]"
                              : "text-[#102426]"
                          }`}
                        >
                          <span>{option.label}</span>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
                              selectedSpecialWeeks.includes(String(option.weeks))
                                ? "border-[#d49a24] bg-[#f2b84b] text-[#102426]"
                                : "border-[#b8d9d0] bg-white text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      ))}
                      <div className="grid grid-cols-2 border-t border-[#edf4ef] p-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSpecialWeeks([]);
                            setSelectedArea(null);
                          }}
                          disabled={selectedSpecialWeeks.length === 0}
                          className="rounded-lg px-3 py-2 text-left text-xs font-black text-[#c9341c] hover:bg-[#fff0ea] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Clear all
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsSpecialFilterOpen(false)}
                          className="rounded-lg bg-[#173f3f] px-3 py-2 text-xs font-black !text-white hover:bg-[#102426] hover:!text-white"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

                <button
                  type="submit"
                  className="bma-btn-primary h-10 w-full rounded-lg px-4 text-sm !text-white hover:!text-white md:ml-auto md:w-auto md:px-5 lg:px-6"
                >
                  Search
                </button>
              </div>
            </div>
          </div>

            {shouldShowSearchSuggestions && (
              <SearchSuggestionsPanel
                suggestions={suggestions}
                searchTerm={searchTerm}
                onSelectSuggestion={selectSuggestion}
              />
            )}
          </form>

          {propertyLoadError && (
            <div className="mt-3 rounded-2xl bg-[#fde8df] p-4 text-sm font-bold text-[#b33818] ring-1 ring-[#f4b39f]">
              {propertyLoadError}
            </div>
          )}

        </div>
      </section>

      <section className="bma-shell py-5 lg:py-6">
        <div
          ref={resultsTopRef}
          className="flex flex-col justify-between gap-4 md:flex-row md:items-end"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-black text-[#1f6f63]">Apartment results</p>
              <p className="text-sm font-black text-[#102426]">
                Showing{" "}
                {filteredProperties.length > 0
                  ? `${visibleResultStartIndex + 1}-${visibleResultEndIndex}`
                  : "0"}{" "}
                of {filteredProperties.length} listing
                {filteredProperties.length === 1 ? "" : "s"}
              </p>
            </div>
            <h1 className="mt-1 text-3xl font-black leading-tight text-[#102426] lg:text-4xl">
              {searchFromUrl ? `${searchFromUrl} apartments` : "Apartments near you"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#526260]">
              Search by city, neighborhood, ZIP, property name, or active special. Compare normal rent, estimated effective rent, and specials before you tour.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsMobileMapModalOpen(true)}
              className="flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f2b84b] px-5 py-3.5 text-sm font-black !text-[#102426] shadow-[0_10px_24px_rgba(242,184,75,0.32)] ring-1 ring-[#d49a24] transition hover:bg-[#f9d783] hover:!text-[#102426] md:hidden"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span className="grid text-left leading-tight">
                <span>Map view available</span>
                <span className="text-xs font-bold">
                  See {mappableFilteredProperties.length} apartment{" "}
                  {mappableFilteredProperties.length === 1 ? "pin" : "pins"} nearby
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(300px,36vw)] md:items-start lg:grid-cols-[minmax(0,1fr)_minmax(340px,36vw)] xl:grid-cols-[minmax(0,1fr)_minmax(420px,38vw)]">
          <div className="order-2 min-w-0 md:order-1">
            <div className="grid gap-4">
              {visibleFilteredProperties.map((property) => (
                <SearchResultCard
                  key={property.id}
                  property={property}
                  isCompared={comparePropertyIds.includes(property.id)}
                  isMapHighlighted={highlightedMapPropertyId === property.id}
                  selectedBedroomFilter={selectedBedroomFilter}
                  selectedPriceRange={selectedPriceFilter}
                  cardRef={(node) => {
                    if (node) {
                      resultCardRefs.current.set(property.id, node);
                    } else {
                      resultCardRefs.current.delete(property.id);
                    }
                  }}
                  onMapHover={setHoveredMapPropertyId}
                  onToggleCompare={() => handleTogglePropertyCompare(property)}
                  onRequestInfo={() => handleOpenRequestInfo(property)}
                />
              ))}
            </div>

            {hasMultipleResultsPages && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleResultsPageChange(safeResultsPage - 1)}
                  disabled={safeResultsPage === 1}
                  className="rounded-full bg-white px-4 py-2 text-sm font-black text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#d7e6df] disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Previous results page"
                >
                  &lt;
                </button>

                {paginationPages.map((pageItem) =>
                  String(pageItem).includes("ellipsis") ? (
                    <span
                      key={pageItem}
                      className="px-2 text-sm font-black text-[#526260]"
                    >
                      ...
                    </span>
                  ) : (
                    <button
                      key={pageItem}
                      type="button"
                      onClick={() => handleResultsPageChange(pageItem)}
                      aria-current={pageItem === safeResultsPage ? "page" : undefined}
                      className={`h-10 min-w-10 rounded-full px-3 text-sm font-black ${
                        pageItem === safeResultsPage
                          ? "bg-[#173f3f] !text-white hover:!text-white"
                          : "bg-white text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#d7e6df]"
                      }`}
                    >
                      {pageItem}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => handleResultsPageChange(safeResultsPage + 1)}
                  disabled={safeResultsPage === totalResultsPages}
                  className="rounded-full bg-white px-4 py-2 text-sm font-black text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#d7e6df] disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next results page"
                >
                  &gt;
                </button>
              </div>
            )}

            {filteredProperties.length === 0 && (
              <div className="bma-card mt-6 p-8 text-center">
                <h2 className="text-2xl font-black text-[#102426]">
                  No matching properties yet
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-sm font-semibold text-[#526260]">
                  Try a city, neighborhood, ZIP code, property name, or special like 6 weeks free.
                </p>
              </div>
            )}
          </div>

          <div
            className={desktopMapStickyClass}
            style={{ top: `${desktopMapTopOffset}px` }}
          >
            <div className="overflow-hidden rounded-xl border border-[#d7e6df] bg-white shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-[#d7e6df] px-4 py-3">
                <div>
                  <p className="text-sm font-black text-[#102426]">Map view</p>
                  <p className="text-xs font-bold text-[#526260]">
                    Hover pins to preview deals.
                  </p>
                </div>
                <span className="rounded-full bg-[#e7f3ee] px-3 py-1 text-xs font-black text-[#1f6f63]">
                  {mappableFilteredProperties.length} pins
                </span>
              </div>
              <div
                className={desktopMapSurfaceClass}
                style={{ height: `${desktopMapSurfaceHeight}px` }}
              >
                <SearchMap
                  properties={filteredProperties}
                  mappableProperties={mappableFilteredProperties}
                  selectedArea={selectedArea}
                  selectedBedroomFilter={selectedBedroomFilter}
                  selectedPriceRange={selectedPriceFilter}
                  onAreaChange={setSelectedArea}
                  onPropertyHover={setHoveredMapPropertyId}
                  onPropertySelect={handleMapPropertySelect}
                  hoveredPropertyId={hoveredMapPropertyId}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {isMobileMapModalOpen && (
        <div
          className="fixed inset-0 z-[65] bg-[#102426]/65 p-3 backdrop-blur-sm md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Apartment map"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeMobileMapModal();
            }
          }}
        >
          <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-white/70">
            <div className="flex items-center justify-between gap-3 border-b border-[#d7e6df] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-[#102426]">Map view</p>
                <p className="mt-0.5 truncate text-xs font-bold text-[#526260]">
                  {mappableFilteredProperties.length} pin{mappableFilteredProperties.length === 1 ? "" : "s"} from current results
                </p>
              </div>
              <button
                type="button"
                onClick={closeMobileMapModal}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f5f8f1] text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#e7f3ee]"
                aria-label="Close map"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bma-map-surface relative min-h-0 flex-1 rounded-none border-0 shadow-none">
              <SearchMap
                properties={filteredProperties}
                mappableProperties={mappableFilteredProperties}
                selectedArea={selectedArea}
                selectedBedroomFilter={selectedBedroomFilter}
                selectedPriceRange={selectedPriceFilter}
                onAreaChange={setSelectedArea}
                onPropertyHover={setHoveredMapPropertyId}
                onPropertySelect={handleMobileMapPropertySelect}
                hoveredPropertyId={highlightedMapPropertyId}
              />
              {mobileMapSelectedProperty && (
                <MobileMapPropertySheet
                  property={mobileMapSelectedProperty}
                  selectedBedroomFilter={selectedBedroomFilter}
                  selectedPriceRange={selectedPriceFilter}
                  onClose={() => setMobileMapSelectedPropertyId("")}
                  onViewDetails={() =>
                    handleMobileMapViewDetails(mobileMapSelectedProperty.id)
                  }
                  onRequestInfo={() =>
                    handleMobileMapRequestInfo(mobileMapSelectedProperty)
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}

      {isCompareModalOpen && hasCompareItems && (
        <div
          className="fixed inset-0 z-[60] bg-[#102426]/55 p-2 backdrop-blur-sm sm:p-3 md:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Compare selected apartments"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsCompareModalOpen(false);
            }
          }}
        >
          <div className="mx-auto flex h-full max-w-lg flex-col overflow-hidden rounded-xl bg-[#f5f8f1] shadow-2xl sm:rounded-2xl md:max-w-5xl">
            <div className="flex items-center gap-3 border-b border-[#d7e6df] bg-white px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="truncate text-sm font-black text-[#102426]">
                    Compare
                  </p>
                  <span className="inline-flex shrink-0 rounded-full bg-[#e7f3ee] px-2 py-0.5 text-[10px] font-black text-[#173f3f] ring-1 ring-[#a9cfc2]">
                    {compareItemCount} selected
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Link
                  to="/start"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#f5f8f1] px-3 py-2 text-xs font-black text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#e7f3ee]"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Ask a Locator
                </Link>

                <button
                  type="button"
                  onClick={() => setIsCompareModalOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f5f8f1] text-[#173f3f] ring-1 ring-[#d7e6df] hover:bg-[#e7f3ee] sm:h-9 sm:w-9"
                  aria-label="Close comparison modal"
                >
                  <X className="h-4 w-4 sm:h-5 sm:w-5" />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2 pb-20 sm:p-3 sm:pb-24">
              <div className="md:hidden">
                {renderComparePanel({ isMobileModal: true })}
              </div>
              <div className="hidden md:block">
                {renderComparePanel()}
              </div>
            </div>
          </div>
        </div>
      )}

      {hasCompareItems && (
        <CompareDock
          compareItemCount={compareItemCount}
          onClearCompare={handleClearCompare}
          onViewCompare={handleViewCompare}
        />
      )}

      {requestInfoProperty && (
        <RequestInfoModal
          property={requestInfoProperty}
          searchParams={searchParams}
          onClose={handleCloseRequestInfo}
          onSubmitted={handleRequestInfoSubmitted}
        />
      )}
    </main>
  );
}

function SearchSuggestionsPanel({ suggestions, searchTerm, onSelectSuggestion }) {
  const hasQuery = Boolean(searchTerm.trim());

  return (
    <div className="absolute left-2 right-2 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-[#d7e6df] bg-white text-left shadow-2xl lg:right-auto lg:w-[min(620px,calc(100%-1rem))]">
      <div className="flex items-center justify-between gap-3 border-b border-[#edf4ef] bg-[#f5f8f1] px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wide text-[#1f6f63]">
            {hasQuery ? "Suggested searches" : "Start with a popular search"}
          </p>
          <p className="mt-0.5 truncate text-xs font-bold text-[#526260]">
            Search by location, property, ZIP, or active special.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
          {suggestions.length} options
        </span>
      </div>

      <div className="max-h-[22rem] overflow-y-auto overscroll-contain p-1.5">
        {suggestions.map((suggestion) => (
          <button
            key={`${suggestion.type}-${suggestion.value}`}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelectSuggestion(suggestion)}
            className="group grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition hover:bg-[#f5f8f1]"
          >
            <SearchSuggestionIcon type={suggestion.type} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-black text-[#102426]">
                {getSearchSuggestionActionLabel(suggestion)}
              </span>
              {suggestion.detail && (
                <span className="mt-0.5 block truncate text-xs font-bold text-[#526260]">
                  {suggestion.detail}
                </span>
              )}
            </span>
            <span className="shrink-0 rounded-full bg-[#e7f3ee] px-2.5 py-1 text-[10px] font-black uppercase text-[#1f6f63] ring-1 ring-[#d7e6df] group-hover:bg-white">
              {getSearchSuggestionTypeLabel(suggestion.type)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SearchSuggestionIcon({ type }) {
  const iconClassName = "h-4 w-4";

  if (type === "Property") {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#173f3f] text-white">
        <Building2 className={iconClassName} aria-hidden="true" />
      </span>
    );
  }

  if (type === "Special") {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fff8e6] text-sm font-black text-[#8a5b0a] ring-1 ring-[#f2d08a]">
        %
      </span>
    );
  }

  if (type === "Search") {
    return (
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef5ff] text-[#174a7c] ring-1 ring-[#b8d9f0]">
        <Search className={iconClassName} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e7f3ee] text-[#1f6f63] ring-1 ring-[#a9cfc2]">
      <MapPin className={iconClassName} aria-hidden="true" />
    </span>
  );
}

function getSearchSuggestionActionLabel(suggestion) {
  if (suggestion.type === "Search") {
    return `Search "${suggestion.label}"`;
  }

  if (suggestion.type === "Property") {
    return suggestion.propertyId ? `View ${suggestion.label}` : suggestion.label;
  }

  return suggestion.label;
}

function getSearchSuggestionTypeLabel(type) {
  if (type === "City" || type === "Area" || type === "ZIP") {
    return "Location";
  }

  return type;
}

function SearchMap({
  properties,
  mappableProperties,
  selectedArea,
  selectedBedroomFilter,
  selectedPriceRange,
  onAreaChange,
  onPropertyHover,
  onPropertySelect,
  hoveredPropertyId,
}) {
  if (!MAPBOX_TOKEN) {
    return <FallbackSearchMap properties={properties} />;
  }

  return (
    <MapboxSearchMap
      properties={properties}
      mappableProperties={mappableProperties}
      selectedArea={selectedArea}
      selectedBedroomFilter={selectedBedroomFilter}
      selectedPriceRange={selectedPriceRange}
      onAreaChange={onAreaChange}
      onPropertyHover={onPropertyHover}
      onPropertySelect={onPropertySelect}
      hoveredPropertyId={hoveredPropertyId}
    />
  );
}

function CompareDock({
  compareItemCount,
  onClearCompare,
  onViewCompare,
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-[#d7e6df] bg-white/95 px-3 py-3 shadow-[0_-10px_30px_rgba(16,36,38,0.12)] backdrop-blur">
      <div className="mx-auto flex w-[min(1180px,calc(100vw-24px))] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-black text-[#102426]">
            Compare list ready
          </p>
          <p className="mt-0.5 truncate text-xs font-bold text-[#526260]">
            {`${compareItemCount} propert${compareItemCount === 1 ? "y" : "ies"} selected. View them side by side before you tour.`}
          </p>
        </div>

        <div className="grid grid-cols-[1fr_auto] gap-2 sm:flex sm:shrink-0 sm:items-center">
          <button
            type="button"
            onClick={onViewCompare}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#173f3f] px-4 py-3 text-sm font-black !text-white shadow-sm transition hover:bg-[#102426] hover:!text-white"
          >
            <Scale className="h-4 w-4 shrink-0" />
            <span>View comparison ({compareItemCount})</span>
          </button>
          <button
            type="button"
            onClick={onClearCompare}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#f4b6aa] bg-[#fff0ea]/80 px-3 py-2 text-xs font-black !text-[#b42318] transition hover:bg-[#fde1d9] hover:!text-[#8f1d15] sm:px-3.5 sm:py-2.5"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Clear</span>
          </button>
        </div>
      </div>
    </div>
  );
}


function MobileMapPropertySheet({
  property,
  selectedBedroomFilter,
  selectedPriceRange,
  onClose,
  onViewDetails,
  onRequestInfo,
}) {
  const displayFloorPlans = getSearchDisplayFloorPlans(
    property,
    selectedBedroomFilter,
    selectedPriceRange
  );
  const priceSummary = getPropertySearchPriceSummary(property, displayFloorPlans);
  const rentLabel = priceSummary.hasRentSpecial
    ? priceSummary.effectiveRentLabel
    : priceSummary.normalRentLabel;
  const rentEyebrow = priceSummary.hasRentSpecial
    ? isRentRangeLabel(rentLabel)
      ? "Estimated rent range"
      : "Estimated rent"
    : isRentRangeLabel(rentLabel)
      ? "Listed rent range"
      : "Listed rent";

  return (
    <div className="absolute inset-x-3 bottom-3 z-20 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-[#d7e6df]">
      <button
        type="button"
        onClick={onClose}
        className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#173f3f] shadow-sm ring-1 ring-[#d7e6df]"
        aria-label="Close property preview"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 p-3">
        <img
          src={getPropertyPrimaryImage(property)}
          alt={property.name}
          loading="lazy"
          decoding="async"
          className="h-24 w-24 rounded-xl object-cover"
        />

        <div className="min-w-0 pr-9">
          <p className="truncate text-base font-black text-[#102426]">
            {property.name}
          </p>
          <p className="mt-1 flex items-center gap-1 truncate text-xs font-bold text-[#526260]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1f6f63]" />
            <span className="truncate">{getPropertyAddressLabel(property)}</span>
          </p>
          {priceSummary.hasSpecial && (
            <p className="mt-2 line-clamp-1 rounded-full bg-[#fff8e6] px-2.5 py-1 text-[11px] font-black text-[#8a5b0a] ring-1 ring-[#f2d08a]">
              {priceSummary.specialLabel}
            </p>
          )}
          <div className="mt-2 rounded-xl bg-[#f5f8f1] px-3 py-2 ring-1 ring-[#d7e6df]">
            <p className="text-[10px] font-black uppercase text-[#526260]">
              {rentEyebrow}
            </p>
            <p className="mt-0.5 truncate text-sm font-black text-[#102426]">
              {rentLabel}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-[#d7e6df] bg-[#f5f8f1] p-3">
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#173f3f] px-4 py-3 text-sm font-black !text-white hover:bg-[#102426] hover:!text-white"
        >
          <Building2 className="h-4 w-4 shrink-0" />
          <span>View Property</span>
        </button>
        <button
          type="button"
          onClick={onRequestInfo}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#f2b84b] px-4 py-3 text-sm font-black !text-[#102426] ring-1 ring-[#d49a24] hover:bg-[#f9d783] hover:!text-[#102426]"
        >
          <MessageSquare className="h-4 w-4 shrink-0" />
          <span>Ask a Locator</span>
        </button>
      </div>
    </div>
  );
}

function MapboxSearchMap({
  properties,
  mappableProperties,
  selectedArea,
  selectedBedroomFilter,
  selectedPriceRange,
  onAreaChange,
  onPropertyHover,
  onPropertySelect,
  hoveredPropertyId,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const isDrawingAreaRef = useRef(false);
  const drawAreaPointsRef = useRef([]);
  const isDrawingAreaActiveRef = useRef(false);
  const hoverClearTimerRef = useRef(null);
  const [mapboxGl, setMapboxGl] = useState(null);
  const [mapError, setMapError] = useState("");
  const [isDrawingArea, setIsDrawingArea] = useState(false);
  const [drawAreaPoints, setDrawAreaPoints] = useState([]);
  const hoveredProperty = useMemo(
    () =>
      properties.find((property) => property.id === hoveredPropertyId) ||
      mappableProperties.find((property) => property.id === hoveredPropertyId),
    [hoveredPropertyId, mappableProperties, properties]
  );

  useEffect(() => {
    let isMounted = true;

    loadMapboxGl()
      .then((loadedMapboxGl) => {
        if (isMounted) {
          loadedMapboxGl.accessToken = MAPBOX_TOKEN;
          setMapboxGl(loadedMapboxGl);
        }
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) {
          setMapError("Could not load the live map.");
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!mapboxGl || !mapContainerRef.current || mapRef.current) return;

    try {
      mapRef.current = createMapboxMap(mapboxGl, {
        container: mapContainerRef.current,
        style: "mapbox://styles/mapbox/streets-v12",
        center: DALLAS_CENTER,
        zoom: 10.5,
        attributionControl: false,
      });
    } catch (error) {
      handleMapboxInitializationError(error, setMapError);
      return undefined;
    }

    mapRef.current.addControl(
      new mapboxGl.NavigationControl({ showCompass: false }),
      "bottom-right"
    );

    mapRef.current.on("load", () => {
      if (!mapRef.current.getSource("search-area")) {
        mapRef.current.addSource("search-area", {
          type: "geojson",
          data: createAreaGeoJson(null),
        });
      }

      if (!mapRef.current.getLayer("search-area-fill")) {
        mapRef.current.addLayer({
          id: "search-area-fill",
          type: "fill",
          source: "search-area",
          paint: {
            "fill-color": "#1f6f63",
            "fill-opacity": 0.16,
          },
        });
      }

      if (!mapRef.current.getLayer("search-area-line")) {
        mapRef.current.addLayer({
          id: "search-area-line",
          type: "line",
          source: "search-area",
          paint: {
            "line-color": "#1f6f63",
            "line-width": 3,
            "line-dasharray": [2, 1],
          },
        });
      }

    });

    return () => {
      window.clearTimeout(hoverClearTimerRef.current);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [mapboxGl]);

  useEffect(() => {
    isDrawingAreaRef.current = isDrawingArea;

    if (!mapRef.current) return;

    const areaSource = mapRef.current.getSource("search-area");
    if (!areaSource) return;

    areaSource.setData(createAreaGeoJson(selectedArea, drawAreaPoints));
  }, [drawAreaPoints, isDrawingArea, selectedArea]);

  useEffect(() => {
    if (!mapRef.current) return;

    if (isDrawingArea) {
      mapRef.current.dragPan.disable();
      mapRef.current.getCanvas().style.cursor = "crosshair";
      return;
    }

    mapRef.current.dragPan.enable();
    mapRef.current.getCanvas().style.cursor = "";
  }, [isDrawingArea]);

  const startDrawingArea = (event) => {
    if (!isDrawingArea || !mapRef.current) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);

    const firstPoint = getPointerMapPoint(mapRef.current, event);
    if (!firstPoint) return;

    isDrawingAreaActiveRef.current = true;
    drawAreaPointsRef.current = [firstPoint];
    setDrawAreaPoints([firstPoint]);
  };

  const updateDrawingArea = (event) => {
    if (!isDrawingArea || !isDrawingAreaActiveRef.current || !mapRef.current) return;

    event.preventDefault();
    const nextPoint = getPointerMapPoint(mapRef.current, event);
    if (!nextPoint) return;

    const currentPoints = drawAreaPointsRef.current;
    const lastPoint = currentPoints[currentPoints.length - 1];
    if (lastPoint && getDistanceMiles(lastPoint, nextPoint) < 0.03) return;

    const nextPoints = [...currentPoints, nextPoint];
    drawAreaPointsRef.current = nextPoints;
    setDrawAreaPoints(nextPoints);
  };

  const finishDrawingArea = (event) => {
    if (!isDrawingAreaActiveRef.current) return;

    event.preventDefault();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    isDrawingAreaActiveRef.current = false;

    const polygon = drawAreaPointsRef.current;
    drawAreaPointsRef.current = [];
    setDrawAreaPoints([]);

    if (polygon.length >= 3) {
      onAreaChange({
        type: "polygon",
        polygon,
        center: getPolygonCenter(polygon),
      });
    }

    setIsDrawingArea(false);
  };

  useEffect(() => {
    if (!mapboxGl || !mapRef.current) return;

    const map = mapRef.current;
    const bounds = new mapboxGl.LngLatBounds();
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];
    onPropertyHover?.("");

    mappableProperties.forEach((property) => {
      const markerElement = createSearchMapPinElement(property);

      markerElement.addEventListener("click", (event) => {
        event.preventDefault();

        if (isDrawingAreaRef.current) {
          event.stopPropagation();
          return;
        }

        onPropertySelect?.(property.id);
      });
      markerElement.addEventListener("mouseenter", () => {
        window.clearTimeout(hoverClearTimerRef.current);
        onPropertyHover?.(property.id);
      });
      markerElement.addEventListener("mouseleave", () => {
        hoverClearTimerRef.current = window.setTimeout(() => {
          onPropertyHover?.("");
        }, 180);
      });

      const marker = new mapboxGl.Marker({
        element: markerElement,
        anchor: "center",
      })
        .setLngLat([property.longitude, property.latitude])
        .addTo(map);

      markersRef.current.push(marker);
      bounds.extend([property.longitude, property.latitude]);
    });

    if (mappableProperties.length > 1) {
      map.fitBounds(bounds, {
        padding: 80,
        maxZoom: 12.8,
        duration: 500,
      });
    } else if (mappableProperties.length === 1) {
      map.flyTo({
        center: [mappableProperties[0].longitude, mappableProperties[0].latitude],
        zoom: 13,
        duration: 500,
      });
    }
  }, [
    mapboxGl,
    mappableProperties,
    onAreaChange,
    onPropertyHover,
    onPropertySelect,
  ]);

  useEffect(() => {
    markersRef.current.forEach((marker) => {
      const markerElement = marker.getElement?.();
      if (!markerElement) return;

      setSearchMapPinHighlight(
        markerElement,
        markerElement.dataset.propertyId === hoveredPropertyId
      );
    });
  }, [hoveredPropertyId, mappableProperties]);

  const keepHoveredPropertyPreview = () => {
    if (!hoveredProperty) return;

    window.clearTimeout(hoverClearTimerRef.current);
    onPropertyHover?.(hoveredProperty.id);
  };

  const hideHoveredPropertyPreview = () => {
    hoverClearTimerRef.current = window.setTimeout(() => {
      onPropertyHover?.("");
    }, 180);
  };

  if (mapError) {
    return <FallbackSearchMap properties={properties} />;
  }

  return (
    <div className="relative h-full bg-[#dcebe4]">
      <div ref={mapContainerRef} className="h-full w-full" />
      {isDrawingArea && (
        <div
          className="absolute inset-0 z-[5] cursor-crosshair touch-none bg-[#1f6f63]/10"
          role="application"
          aria-label="Draw a search area on the map"
          onPointerDown={startDrawingArea}
          onPointerMove={updateDrawingArea}
          onPointerUp={finishDrawingArea}
          onPointerCancel={finishDrawingArea}
        />
      )}
      <div className="absolute left-4 top-4 z-10 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={isDrawingArea}
          onClick={() => {
            setDrawAreaPoints([]);
            setIsDrawingArea((currentValue) => !currentValue);
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black shadow-sm ring-1 backdrop-blur transition hover:-translate-y-0.5 hover:shadow-md ${
            isDrawingArea
              ? "bg-[#173f3f] !text-white ring-[#173f3f] hover:!text-white"
              : "bg-white/95 text-[#173f3f] ring-[#d7e6df] hover:bg-white"
          }`}
        >
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span>{isDrawingArea ? "Drawing" : "Draw"}</span>
        </button>
        {selectedArea && (
          <>
            <button
              type="button"
              onClick={() => {
                onAreaChange(null);
                setIsDrawingArea(false);
                setDrawAreaPoints([]);
              }}
              className="rounded-2xl bg-white/95 px-4 py-3 text-sm font-black text-[#e4572e] shadow-sm ring-1 ring-[#f4c8b8] hover:bg-[#fff0ea]"
            >
              Clear area
            </button>
          </>
        )}
      </div>

      {hoveredProperty && (
        <MapPropertyHoverPreview
          property={hoveredProperty}
          selectedBedroomFilter={selectedBedroomFilter}
          selectedPriceRange={selectedPriceRange}
          onMouseEnter={keepHoveredPropertyPreview}
          onMouseLeave={hideHoveredPropertyPreview}
        />
      )}
      {isDrawingArea && (
        <p className="pointer-events-none absolute bottom-4 left-4 z-10 max-w-[calc(100%-2rem)] rounded-2xl bg-white/95 px-4 py-3 text-sm font-black text-[#173f3f] shadow-lg ring-1 ring-[#a9cfc2]">
          Drag to draw your search area, then release to filter results
        </p>
      )}
      {mappableProperties.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
          <div className="rounded-3xl bg-white/95 p-6 text-center shadow-xl ring-1 ring-[#d7e6df]">
            <Building2 className="mx-auto h-8 w-8 text-[#1f6f63]" />
            <p className="mt-2 text-lg font-black text-[#102426]">
              No map pins yet
            </p>
            <p className="mt-1 text-sm font-semibold text-[#526260]">
              Add coordinates or a complete property address for live map pins.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function MapPropertyHoverPreview({
  property,
  selectedBedroomFilter,
  selectedPriceRange,
  onMouseEnter,
  onMouseLeave,
}) {
  const displayFloorPlans = getSearchDisplayFloorPlans(
    property,
    selectedBedroomFilter,
    selectedPriceRange
  );
  const priceSummary = getPropertySearchPriceSummary(property, displayFloorPlans);
  const hasGoldBar = propertyHasStrongMapDeal(property);
  const rentLabel = priceSummary.hasRentSpecial
    ? priceSummary.effectiveRentLabel
    : priceSummary.normalRentLabel;
  const rentEyebrow = priceSummary.hasRentSpecial ? "Estimated rent after special" : "Listed rent";
  const previewImage = getPropertyPrimaryImage(property);
  const locationLabel =
    property.area ||
    property.neighborhood ||
    property.city ||
    getPropertyAddressLabel(property);
  const bedsLabel = getBedsLabel(property, displayFloorPlans);

  return (
    <div
      className="pointer-events-auto absolute bottom-4 left-4 z-20 w-[min(13.5rem,calc(100%-2rem))] overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-[#d7e6df]"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {hasGoldBar && <div className="h-0.5 bg-[#f2b84b]" />}
      <div className="grid gap-1.5 p-2">
        <div className="flex min-w-0 gap-2">
          {previewImage ? (
            <img
              src={previewImage}
              alt={property.name || "Property"}
              loading="lazy"
              decoding="async"
              className="h-11 w-11 shrink-0 rounded-md bg-[#f5f8f1] object-cover"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#173f3f] text-[9px] font-black text-[#f2b84b]">
              BMA
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-black leading-4 text-[#102426]">
              {property.name || "Property"}
            </p>
            <p className="truncate text-[9px] font-bold leading-3 text-[#526260]">
              {locationLabel}
            </p>
            <p className="truncate text-[9px] font-black leading-3 text-[#1f6f63]">
              {bedsLabel}
            </p>
          </div>
        </div>

        {priceSummary.hasSpecial && (
          <p className="truncate rounded-md bg-[#fff8e6] px-1.5 py-0.5 text-[10px] font-black leading-4 text-[#684307] ring-1 ring-[#f2d08a]">
            {priceSummary.specialLabel}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[#edf4ef] pt-1.5">
          <div className="min-w-0">
            <p className="text-[8px] font-black uppercase leading-none text-[#526260]">
              {rentEyebrow}
            </p>
            <p className="mt-0.5 truncate text-xs font-black leading-4 text-[#102426]">
              {rentLabel}
            </p>
          </div>
          <Link
            to={`/properties/${property.id}`}
            className="shrink-0 rounded-md bg-[#173f3f] px-2 py-1 text-[10px] font-black !text-white hover:bg-[#102426] hover:!text-white"
          >
            View
          </Link>
        </div>
      </div>
    </div>
  );
}

function FallbackSearchMap({ properties }) {
  const visiblePins = properties.slice(0, 8);

  return (
    <div className="relative h-full bg-[#dcebe4]">
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(23,63,63,0.08)_1px,transparent_1px),linear-gradient(0deg,rgba(23,63,63,0.08)_1px,transparent_1px)] bg-[size:76px_76px]" />
      <div className="absolute left-[-8%] top-[54%] h-10 w-[120%] -rotate-6 bg-white/80 shadow-sm" />
      <div className="absolute left-[18%] top-[-8%] h-[120%] w-12 rotate-12 bg-white/75 shadow-sm" />
      <div className="absolute left-[56%] top-[-10%] h-[130%] w-8 -rotate-[24deg] bg-[#f6f0d8]/90 shadow-sm" />
      <div className="absolute left-[-12%] top-[26%] h-8 w-[125%] rotate-[18deg] bg-[#f6f0d8]/90 shadow-sm" />
      <div className="absolute left-[8%] top-[70%] h-7 w-[95%] -rotate-[18deg] bg-white/70 shadow-sm" />
      <div className="absolute left-[68%] top-[9%] h-28 w-40 rounded-[32px] border border-[#a9cfc2] bg-[#c4dfd6]/80" />
      <div className="absolute bottom-[10%] left-[6%] h-24 w-44 rounded-[32px] border border-[#cbbd79] bg-[#efe4a6]/70" />
      <div className="absolute bottom-[12%] right-[7%] h-32 w-56 rounded-[36px] border border-[#a9cfc2] bg-[#c4dfd6]/70" />

      <div className="absolute right-4 top-4 z-10 flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-sm font-black text-[#173f3f] shadow-sm ring-1 ring-[#d7e6df]">
        <Navigation className="h-4 w-4 text-[#2d7dd2]" />
        Dallas area
      </div>

      {visiblePins.map((property, index) => {
        const position = getMapPinPosition(index);
        const pinHref = `/properties/${property.id}`;

        return (
          <Link
            key={property.id}
            to={pinHref}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#173f3f] px-3 py-2 text-xs font-black text-white shadow-xl ring-2 ring-white transition hover:scale-105 hover:bg-[#102426]"
            style={{ left: position.left, top: position.top }}
          >
            {getPrimaryRentLabel(property)}
          </Link>
        );
      })}

      {visiblePins.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <div className="bma-panel bg-white/95 p-6 text-center">
            <Building2 className="mx-auto h-8 w-8 text-[#1f6f63]" />
            <p className="mt-2 text-lg font-black text-[#102426]">
              No properties on this map
            </p>
            <p className="mt-1 text-sm font-semibold text-[#526260]">
              Try a different city, address, or special.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function RequestInfoModal({ property, searchParams, onClose, onSubmitted }) {
  const [form, setForm] = useState(() => ({
    ...emptyRequestInfoForm,
    area: property.area || property.city || "",
  }));
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const handleChange = (field, value) => {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }));
  };
  const shouldShowSmsConsentNotice =
    form.contactMethod === "Text" && !form.smsConsent;

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (
      !form.name ||
      !form.phone ||
      !form.email ||
      !form.area ||
      !form.bedrooms ||
      !form.budget ||
      !form.moveIn
    ) {
      setFormError("Please complete all required fields before submitting.");
      return;
    }

    const budgetQualificationMessage = getBudgetQualificationMessage(
      form.bedrooms,
      form.budget
    );

    if (budgetQualificationMessage) {
      setFormError(budgetQualificationMessage);
      return;
    }

    setFormError("");
    const adTracking = getAdTracking(searchParams);
    const leadPayload = {
      id: `local-${Date.now()}`,
      name: form.name,
      phone: form.phone,
      email: form.email,
      preference: `${form.bedrooms} - ${form.area} - ${form.budget} budget`,
      bedrooms: form.bedrooms,
      budget: form.budget,
      moveIn: form.moveIn,
      status: "New Lead",
      quality: "New",
      priority: "Medium",
      source: adTracking.hasPaidTracking ? "Google Ads" : "Property search modal",
      sourcePropertyId: property.id,
      sourcePropertyName: property.name,
      assignedTo: "Unassigned",
      lastTouch: "Just now",
      notes: form.notes || `Requested info for ${property.name}.`,
      recommendedPropertyIds: [],
      token: `lead-${Date.now()}`,
      contactMethod: form.contactMethod || "Not selected",
      smsConsent: form.smsConsent,
      smsConsentAt: form.smsConsent ? new Date().toISOString() : null,
      createdAt: new Date().toISOString(),
      utmSource: adTracking.utmSource,
      utmMedium: adTracking.utmMedium,
      utmCampaign: adTracking.utmCampaign,
      utmTerm: adTracking.utmTerm,
      utmContent: adTracking.utmContent,
      gclid: adTracking.gclid,
      landingPage: adTracking.landingPage,
      referrer: adTracking.referrer,
    };

    try {
      setIsSubmitting(true);
      const savedLead = await saveSupabaseLead(leadPayload);
      trackGoogleAdsLeadConversion(savedLead.id);

      saveLeadEventInBackground({
        leadId: savedLead.id,
        eventType: "lead_submitted",
        propertyId: savedLead.sourcePropertyId,
        propertyName: savedLead.sourcePropertyName,
        metadata: {
          source: savedLead.source,
          bedrooms: savedLead.bedrooms,
          budget: savedLead.budget,
          moveIn: savedLead.moveIn,
          contactMethod: savedLead.contactMethod,
          smsConsent: form.smsConsent,
          smsConsentAt: leadPayload.smsConsentAt,
          utmSource: savedLead.utmSource,
          utmMedium: savedLead.utmMedium,
          utmCampaign: savedLead.utmCampaign,
          utmTerm: savedLead.utmTerm,
          utmContent: savedLead.utmContent,
          gclid: savedLead.gclid,
          landingPage: savedLead.landingPage,
          referrer: savedLead.referrer,
        },
      });

      sendLeadNotificationInBackground({
        ...leadPayload,
        ...savedLead,
      });
      onSubmitted();
    } catch (error) {
      console.error(error);

      if (isLocalFallbackEnabled) {
        saveLocalLead(leadPayload);
        sendLeadNotificationInBackground(leadPayload);
        onSubmitted();
        return;
      }

      setFormError("Something went wrong while saving your request. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#102426]/70 px-3 py-3 backdrop-blur-sm sm:items-center sm:px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-info-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-white/70">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#d7e6df] bg-white px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase text-[#1f6f63]">
              Request apartment info
            </p>
            <h2
              id="request-info-title"
              className="mt-1 text-xl font-black leading-tight text-[#102426] sm:text-2xl"
            >
              Interested in {property.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5f8f1] text-[#102426] ring-1 ring-[#d7e6df] hover:bg-[#e7f3ee]"
            aria-label="Close request form"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 py-5 sm:px-6">
          <div className="mb-5 rounded-2xl bg-[#d8efe6] p-4 text-sm font-bold text-[#1f6f63] ring-1 ring-[#a9cfc2]">
            We will include {property.name} with your request.
          </div>

          {formError && (
            <div className="mb-5 rounded-2xl bg-[#fde8df] p-4 text-sm font-bold text-[#b33818] ring-1 ring-[#f4b39f]">
              {formError}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <RequestInfoField
              label="Full Name"
              value={form.name}
              onChange={(value) => handleChange("name", value)}
              placeholder="Ashley Brown"
              required
            />
            <RequestInfoField
              label="Phone"
              value={form.phone}
              onChange={(value) => handleChange("phone", value)}
              placeholder="(214) 555-0144"
              required
            />
            <RequestInfoField
              label="Email"
              value={form.email}
              onChange={(value) => handleChange("email", value)}
              placeholder="ashley@example.com"
              type="email"
              required
            />
            <RequestInfoField
              label="Preferred Area"
              value={form.area}
              onChange={(value) => handleChange("area", value)}
              placeholder="East Dallas, Plano, or near Katy"
              helperText={getLocationEntryHelperText(form.area)}
              required
            />
            <RequestInfoSelectField
              label="Bedrooms"
              value={form.bedrooms}
              onChange={(value) => handleChange("bedrooms", value)}
              options={["Studio", "1 Bed", "2 Bed", "3 Bed"]}
              required
            />
            <RequestInfoField
              label="Budget"
              value={form.budget}
              onChange={(value) => handleChange("budget", value)}
              placeholder="$1,600"
              required
            />
            <RequestInfoField
              label="Move-in Date"
              value={form.moveIn}
              onChange={(value) => handleChange("moveIn", value)}
              type="date"
              required
            />
            <RequestInfoSelectField
              label="Preferred Contact"
              value={form.contactMethod}
              onChange={(value) => handleChange("contactMethod", value)}
              options={["Text", "Call", "Email"]}
            />
          </div>

          <div className="mt-4">
            <label className="text-sm font-bold text-[#526260]">Notes</label>
            <textarea
              value={form.notes}
              onChange={(event) => handleChange("notes", event.target.value)}
              rows={4}
              placeholder="Tell us about must-haves, pets, parking, work location, or timing..."
              className="mt-2 w-full resize-none rounded-2xl border border-[#b8d9d0] bg-white p-4 font-semibold text-[#102426] outline-none placeholder:text-[#78908a] focus:border-[#f2b84b] focus:ring-4 focus:ring-[#f2b84b]/20"
            />
          </div>

          <label className="mt-4 flex gap-3 rounded-2xl bg-[#f5f8f1] p-4 text-xs font-semibold leading-5 text-[#526260] ring-1 ring-[#d7e6df]">
            <input
              type="checkbox"
              checked={form.smsConsent}
              onChange={(event) => handleChange("smsConsent", event.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-[#173f3f]"
            />
            <span>
              <strong className="block text-[#102426]">
                Optional Text Message Consent
              </strong>
              Optional: I agree to receive recurring text messages from Below Market
              Apartments about apartment search help, property recommendations,
              tour coordination, and follow-up at the phone number I provided.
              Message frequency varies. Message and data rates may apply. Reply{" "}
              <strong>HELP</strong> for help or <strong>STOP</strong> to opt
              out. Consent is not required to request apartment help. View our{" "}
              <Link className="font-black text-[#173f3f] underline" to="/privacy-policy">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link className="font-black text-[#173f3f] underline" to="/terms-and-conditions">
                Terms and Conditions
              </Link>
              .
            </span>
          </label>

          {shouldShowSmsConsentNotice && (
            <p className="mt-2 rounded-xl bg-[#fff8e6] px-4 py-3 text-xs font-bold leading-5 text-[#8a5b0a] ring-1 ring-[#f2d08a]">
              To receive text updates, check the optional SMS consent box. You can still submit without it and we will follow up by email or call.
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 w-full rounded-2xl bg-[#f2b84b] px-5 py-4 text-sm font-black text-[#102426] hover:bg-[#f9d783] disabled:cursor-not-allowed disabled:bg-[#d7e6df] disabled:text-[#78908a]"
          >
            {isSubmitting ? "Submitting..." : "Submit Request"}
          </button>
        </form>
      </section>
    </div>
  );
}

function RequestInfoField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required = false,
  helperText = "",
}) {
  return (
    <label className="block">
      <span className="text-sm font-bold text-[#526260]">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        className="mt-2 w-full rounded-2xl border border-[#b8d9d0] bg-white px-4 py-3 font-semibold text-[#102426] outline-none placeholder:text-[#78908a] focus:border-[#f2b84b] focus:ring-4 focus:ring-[#f2b84b]/20"
      />
      {helperText && (
        <span className="mt-2 block text-xs font-bold leading-5 text-[#526260]">
          {helperText}
        </span>
      )}
    </label>
  );
}

function RequestInfoSelectField({ label, value, onChange, options, required = false }) {
  return (
    <label className="block">
      <span className="text-sm font-bold text-[#526260]">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className="mt-2 w-full rounded-2xl border border-[#b8d9d0] bg-white px-4 py-3 font-semibold text-[#102426] outline-none focus:border-[#f2b84b] focus:ring-4 focus:ring-[#f2b84b]/20"
      >
        <option value="">Select one</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function SearchResultCard({
  property,
  isCompared,
  isMapHighlighted,
  selectedBedroomFilter,
  selectedPriceRange,
  cardRef,
  onMapHover,
  onRequestInfo,
  onToggleCompare,
}) {
  const addressLabel = getPropertyAddressLabel(property);
  const displayFloorPlans = getSearchDisplayFloorPlans(
    property,
    selectedBedroomFilter,
    selectedPriceRange
  );
  const priceSummary = getPropertySearchPriceSummary(property, displayFloorPlans);
  const hasSpecial = priceSummary.hasSpecial;
  const rentRollupItems = getSearchRentRollupItems(property, displayFloorPlans);
  const transparencyBadges = getSearchTransparencyBadges(property, priceSummary);
  const cardHref = `/properties/${property.id}`;
  const floorPlanCount = displayFloorPlans.length;
  const galleryImages = useMemo(() => getSearchCardGalleryImages(property), [property]);
  const [galleryPhotoIndex, setGalleryPhotoIndex] = useState(0);
  const currentGalleryImage = galleryImages[galleryPhotoIndex] || getPropertyPrimaryImage(property);
  const hasGalleryControls = galleryImages.length > 1;
  const touchStartXRef = useRef(null);
  const touchStartYRef = useRef(null);
  const didSwipeGalleryRef = useRef(false);

  useEffect(() => {
    setGalleryPhotoIndex(0);
  }, [property.id]);

  const showPreviousGalleryPhoto = () => {
    setGalleryPhotoIndex((currentIndex) =>
      currentIndex === 0 ? galleryImages.length - 1 : currentIndex - 1
    );
  };

  const showNextGalleryPhoto = () => {
    setGalleryPhotoIndex((currentIndex) =>
      currentIndex === galleryImages.length - 1 ? 0 : currentIndex + 1
    );
  };

  const handleGalleryTouchStart = (event) => {
    if (!hasGalleryControls) return;

    const touch = event.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    didSwipeGalleryRef.current = false;
  };

  const handleGalleryTouchEnd = (event) => {
    if (
      !hasGalleryControls ||
      touchStartXRef.current === null ||
      touchStartYRef.current === null
    ) {
      return;
    }

    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;

    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(deltaX) < 42 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) {
      return;
    }

    didSwipeGalleryRef.current = true;

    if (deltaX > 0) {
      showPreviousGalleryPhoto();
    } else {
      showNextGalleryPhoto();
    }
  };

  const handleGalleryLinkClick = (event) => {
    if (!didSwipeGalleryRef.current) return;

    event.preventDefault();
    event.stopPropagation();
    didSwipeGalleryRef.current = false;
  };

  return (
    <article
      ref={cardRef}
      onMouseEnter={() => onMapHover?.(property.id)}
      onMouseLeave={() => onMapHover?.("")}
      onFocus={() => onMapHover?.(property.id)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          onMapHover?.("");
        }
      }}
      className={`overflow-hidden rounded-xl bg-white shadow-sm ring-1 transition duration-200 ease-out hover:-translate-y-1.5 hover:ring-2 hover:ring-[#f2b84b] hover:shadow-[0_18px_42px_rgba(16,36,38,0.18)] md:grid md:grid-cols-[152px_minmax(0,1fr)] md:items-stretch lg:grid-cols-[196px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)] ${
        isMapHighlighted ? "ring-2 ring-[#f2b84b] shadow-[0_18px_42px_rgba(16,36,38,0.18)]" : "ring-[#d7e6df]"
      }`}
    >
      <div
        className="relative block h-[220px] overflow-hidden bg-[#dcebe4] md:h-full md:min-h-[164px] md:self-stretch lg:min-h-[184px] xl:min-h-[246px]"
        onTouchStart={handleGalleryTouchStart}
        onTouchEnd={handleGalleryTouchEnd}
      >
        <Link
          to={cardHref}
          onClickCapture={handleGalleryLinkClick}
          className="absolute inset-0 block overflow-hidden"
        >
        <div className="absolute inset-0 overflow-hidden">
          <img
            src={currentGalleryImage}
            alt={property.name}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 !h-full w-full object-cover"
          />
          {hasSpecial && <BmaSpecialRibbon label={priceSummary.specialLabel} />}
        </div>
        </Link>
        {hasGalleryControls && (
          <>
            <button
              type="button"
              onClick={showPreviousGalleryPhoto}
              className="absolute left-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(16,36,38,0.75)]"
              aria-label={`Show previous photo for ${property.name}`}
            >
              <ChevronLeft className="h-7 w-7 text-white" />
            </button>
            <button
              type="button"
              onClick={showNextGalleryPhoto}
              className="absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-white drop-shadow-[0_2px_5px_rgba(16,36,38,0.75)]"
              aria-label={`Show next photo for ${property.name}`}
            >
              <ChevronRight className="h-7 w-7 text-white" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onRequestInfo}
          className="absolute inset-x-0 bottom-0 z-20 inline-flex items-center justify-center gap-1.5 bg-[#f2b84b]/95 py-1.5 text-center text-[11px] font-black uppercase tracking-wide text-[#102426] shadow-[0_-6px_16px_rgba(16,36,38,0.14)] transition hover:bg-[#f9d783] md:hidden"
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span>Ask a Locator</span>
        </button>
      </div>

      <div className="flex min-w-0 flex-col p-3 md:p-1.5 lg:p-2 xl:p-3.5">
        <div className="flex flex-col gap-1.5 xl:gap-2 2xl:flex-row 2xl:items-start 2xl:justify-between">
          <Link to={cardHref} className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <p className="min-w-0 truncate text-base font-black text-[#102426] md:text-[13px] lg:text-sm xl:text-lg">
                {property.name}
              </p>
            </div>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-[#526260] md:gap-1 md:text-[11px] lg:text-xs xl:gap-2 xl:text-sm">
              <MapPin className="h-4 w-4 shrink-0 text-[#1f6f63] md:h-3.5 md:w-3.5 xl:h-4 xl:w-4" />
              <span className="truncate">{addressLabel}</span>
            </p>
          </Link>
          <span className="w-fit shrink-0 rounded-full bg-[#e7f3ee] px-3 py-1 text-xs font-black text-[#1f6f63] md:px-2 md:py-0.5 md:text-[10px] lg:px-2.5 lg:text-[11px] xl:px-3 xl:text-xs">
            {getBedsLabel(property, displayFloorPlans)}
          </span>
        </div>

        <div className="mt-3 flex overflow-hidden rounded-lg border border-[#d7e6df] bg-white md:mt-1.5 xl:mt-3">
          {rentRollupItems.map((item) => (
            <div
              key={item.label}
              className="min-w-0 flex-1 border-r border-[#d7e6df] px-2 py-2 text-center last:border-r-0"
            >
              <p className="truncate text-[10px] font-black uppercase leading-none text-[#526260]">
                {item.label}
              </p>
              {item.hasAfterSpecialRent ? (
                <>
                  <p className="mt-1 truncate text-sm font-black leading-tight text-[#b7791f] sm:hidden">
                    {item.afterSpecialPrice}
                  </p>
                  <p className="mt-0.5 truncate text-[7px] font-black uppercase leading-none tracking-normal text-[#526260] sm:hidden">
                    after special
                  </p>
                  <p className="mt-1 hidden min-w-0 text-sm font-bold leading-tight text-[#1f6f63] sm:block">
                    <span className="whitespace-nowrap font-black text-[#b7791f]">{item.afterSpecialPrice}</span>{" "}
                    <span className="align-baseline text-[7px] font-black uppercase leading-none tracking-wide text-[#526260]">
                      after special
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-[9px] font-black leading-tight text-[#526260]">
                    Listed {item.listedPrice}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 truncate text-sm font-black leading-tight text-[#102426]">
                    {item.listedPrice}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] font-black leading-tight text-[#526260]">
                    Listed rent
                  </p>
                </>
              )}
            </div>
          ))}
        </div>

        <p className="mt-1.5 text-[10px] font-semibold leading-4 text-[#526260] md:mt-1 md:text-[8px] lg:text-[9px] xl:mt-1.5 xl:text-[10px]">
          Approval is usually based on listed rent, not after-special rent.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-1.5 md:gap-1 xl:mt-3 xl:gap-2">
          <span className="rounded-full bg-[#f5f8f1] px-3 py-1 text-[11px] font-black text-[#526260] ring-1 ring-[#d7e6df] md:px-2 md:py-0.5 md:text-[9px] lg:px-2.5 lg:text-[10px] xl:px-3 xl:py-1 xl:text-[11px]">
            {floorPlanCount} matching floor plan{floorPlanCount === 1 ? "" : "s"}
          </span>
          {transparencyBadges.map((badge) => (
            <span
              key={badge}
              className="rounded-full bg-[#e7f3ee] px-3 py-1 text-[11px] font-black text-[#1f6f63] md:px-2 md:py-0.5 md:text-[9px] lg:px-2.5 lg:text-[10px] xl:px-3 xl:py-1 xl:text-[11px]"
            >
              {badge}
            </span>
          ))}
        </div>

        <div className="mt-auto grid grid-cols-2 gap-1 pt-3 md:grid-cols-3 md:pt-1.5 xl:gap-1.5 xl:pt-3">
          <Link
            to={cardHref}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173f3f] px-2 py-2 text-center text-[11px] font-black text-white transition hover:bg-[#102426] sm:text-xs md:px-2 md:py-2 md:text-[11px] lg:px-2.5 lg:text-xs xl:py-2.5"
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span>View Property</span>
          </Link>
          <button
            type="button"
            onClick={onRequestInfo}
            className="hidden rounded-lg bg-[#f2b84b] px-2 py-2 text-center text-[11px] font-black text-[#102426] transition hover:bg-[#f9d783] md:inline-flex md:items-center md:justify-center md:gap-1.5 md:px-2 md:py-2 md:text-[11px] lg:px-2.5 lg:text-xs xl:py-2.5"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span>Ask a Locator</span>
          </button>
          <button
            type="button"
            onClick={onToggleCompare}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-center text-[11px] font-black transition sm:text-xs md:px-2 md:py-2 md:text-[11px] lg:px-2.5 lg:text-xs xl:py-2.5 ${
              isCompared
                ? "bg-[#f2b84b] text-[#102426]"
                : "bg-[#f5f8f1] text-[#173f3f] hover:bg-[#d7e6df]"
            }`}
          >
            <Scale className="h-3.5 w-3.5 shrink-0" />
            <span>{isCompared ? "Added" : "Compare"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

function getSearchCardGalleryImages(property) {
  const imageUrls = [
    ...(property?.photos || []).map((photo) =>
      photo?.cardUrl || photo?.thumbnailUrl || getPhotoImageUrl(photo)
    ),
    getPropertyPrimaryImage(property),
  ].filter(Boolean);

  return [...new Set(imageUrls)];
}

function BmaSpecialRibbon({ label }) {
  if (!label) return null;

  return (
    <div className="absolute left-0 top-3 z-10 flex max-w-[calc(100%-1.5rem)] items-stretch shadow-[0_8px_18px_rgba(16,36,38,0.24)]">
      <div className="flex h-8 min-w-0 items-center bg-[#f2b84b] px-3 text-[#102426] ring-1 ring-[#d49a24] xl:h-9 xl:px-3.5">
        <span className="min-w-0 truncate text-[10px] font-black leading-none tracking-normal sm:text-[11px] xl:text-xs">
          {label}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="h-8 w-4 shrink-0 border-y border-r border-[#d49a24] bg-[#f2b84b] [clip-path:polygon(0_0,100%_50%,0_100%)] xl:h-9"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-1 left-0 h-1 w-2 bg-[#a96f16] [clip-path:polygon(0_0,100%_0,100%_100%)]"
      />
    </div>
  );
}

function loadMapboxGl() {
  if (window.mapboxgl) {
    return Promise.resolve(window.mapboxgl);
  }

  if (!document.querySelector("link[data-mapbox-gl='true']")) {
    const mapboxStyles = document.createElement("link");
    mapboxStyles.rel = "stylesheet";
    mapboxStyles.href = "https://api.mapbox.com/mapbox-gl-js/v3.10.0/mapbox-gl.css";
    mapboxStyles.dataset.mapboxGl = "true";
    document.head.appendChild(mapboxStyles);
  }

  const existingScript = document.querySelector("script[data-mapbox-gl='true']");
  if (existingScript) {
    return new Promise((resolve, reject) => {
      existingScript.addEventListener("load", () => resolve(window.mapboxgl), {
        once: true,
      });
      existingScript.addEventListener("error", reject, { once: true });
    });
  }

  return new Promise((resolve, reject) => {
    const mapboxScript = document.createElement("script");
    mapboxScript.src = "https://api.mapbox.com/mapbox-gl-js/v3.10.0/mapbox-gl.js";
    mapboxScript.async = true;
    mapboxScript.dataset.mapboxGl = "true";
    mapboxScript.addEventListener("load", () => resolve(window.mapboxgl), {
      once: true,
    });
    mapboxScript.addEventListener("error", reject, { once: true });
    document.head.appendChild(mapboxScript);
  });
}

async function resolveMappableProperties(properties) {
  const resolvedProperties = [];

  for (let index = 0; index < properties.length; index += MAP_GEOCODE_BATCH_SIZE) {
    const propertyBatch = properties.slice(index, index + MAP_GEOCODE_BATCH_SIZE);
    const resolvedBatch = await Promise.all(
      propertyBatch.map(async (property) => resolveMappableProperty(property))
    );

    resolvedProperties.push(...resolvedBatch);
  }

  return resolvedProperties.filter(Boolean);
}

async function resolveMappableProperty(property) {
  try {
    const existingCoordinates = getPropertyCoordinates(property);

    if (existingCoordinates) {
      return {
        ...property,
        ...existingCoordinates,
      };
    }

    if (hasPreciseStreetAddress(property)) {
      const geocodedCoordinates = await geocodePropertyAddress(property);

      if (geocodedCoordinates) {
        return {
          ...property,
          ...geocodedCoordinates,
        };
      }
    }

    const approximateCoordinates = await geocodePropertyArea(property);

    if (approximateCoordinates) {
      return {
        ...property,
        ...approximateCoordinates,
        mapAccuracy: "approximate",
      };
    }

    return null;
  } catch (error) {
    console.error(`Could not map ${property?.name || "property"}.`, error);
    return null;
  }
}

function getPropertyCoordinates(property) {
  const latitude = Number(property.latitude || property.lat);
  const longitude = Number(property.longitude || property.lng);

  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return {
      latitude,
      longitude,
      mapAccuracy: property.mapAccuracy || "exact",
    };
  }

  if (Array.isArray(property.coordinates) && property.coordinates.length >= 2) {
    const [coordinateLongitude, coordinateLatitude] = property.coordinates.map(Number);

    if (Number.isFinite(coordinateLatitude) && Number.isFinite(coordinateLongitude)) {
      return {
        latitude: coordinateLatitude,
        longitude: coordinateLongitude,
        mapAccuracy: property.mapAccuracy || "exact",
      };
    }
  }

  return null;
}

async function geocodePropertyAddress(property) {
  if (!MAPBOX_TOKEN) return null;
  if (!hasPreciseStreetAddress(property)) return null;

  const addressLabel = getPropertyAddressLabel(property);
  if (!addressLabel || addressLabel === "Dallas, TX") return null;

  return geocodeMapboxQuery(addressLabel, {
    cacheKey: `bma-mapbox-geocode:${addressLabel.toLowerCase()}`,
    requireReliableAddress: true,
  });
}

async function geocodePropertyArea(property) {
  if (!MAPBOX_TOKEN) return null;

  const areaLabel = [property?.city, property?.state, property?.zipcode]
    .filter(Boolean)
    .join(", ");

  if (!areaLabel) return null;

  return geocodeMapboxQuery(areaLabel, {
    cacheKey: `bma-mapbox-area-geocode:${areaLabel.toLowerCase()}`,
    requireReliableAddress: false,
  });
}

async function geocodeMapboxQuery(query, options = {}) {
  const cachedCoordinates = getCachedCoordinates(options.cacheKey);
  if (cachedCoordinates) return cachedCoordinates;

  if (options.cacheKey && mapboxGeocodeRequests.has(options.cacheKey)) {
    return mapboxGeocodeRequests.get(options.cacheKey);
  }

  const geocodeRequest = fetchMapboxGeocode(query, options);

  if (options.cacheKey) {
    mapboxGeocodeRequests.set(options.cacheKey, geocodeRequest);
  }

  return geocodeRequest;
}

async function fetchMapboxGeocode(query, options = {}) {
  const geocodingUrl = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json`
  );
  geocodingUrl.searchParams.set("access_token", MAPBOX_TOKEN);
  geocodingUrl.searchParams.set("country", "US");
  geocodingUrl.searchParams.set("limit", "1");

  const response = await fetch(geocodingUrl);
  if (!response.ok) return null;

  const geocodingResult = await response.json();
  const firstFeature = geocodingResult.features?.[0];
  if (options.requireReliableAddress && !isReliableGeocodeResult(firstFeature)) {
    return null;
  }

  const [longitude, latitude] = firstFeature?.center || [];

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const coordinates = { latitude, longitude };
  setCachedCoordinates(options.cacheKey, coordinates);

  return coordinates;
}

function getCachedCoordinates(cacheKey) {
  try {
    const cachedValue = localStorage.getItem(cacheKey);
    if (!cachedValue) return null;

    const coordinates = JSON.parse(cachedValue);
    const latitude = Number(coordinates.latitude);
    const longitude = Number(coordinates.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return null;
    }

    return { latitude, longitude };
  } catch {
    return null;
  }
}

function setCachedCoordinates(cacheKey, coordinates) {
  if (!cacheKey) return;

  try {
    localStorage.setItem(cacheKey, JSON.stringify(coordinates));
  } catch (error) {
    console.warn("Could not cache map coordinates.", error);
  }
}

function getPointerMapPoint(map, event) {
  const canvasBounds = map.getCanvas().getBoundingClientRect();
  const mapPoint = map.unproject([
    event.clientX - canvasBounds.left,
    event.clientY - canvasBounds.top,
  ]);

  const latitude = Number(mapPoint.lat);
  const longitude = Number(mapPoint.lng);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return { latitude, longitude };
}

function createSearchMapPinElement(property) {
  const isApproximatePin = property.mapAccuracy === "approximate";
  const hasStrongDeal = propertyHasStrongMapDeal(property);
  const markerElement = document.createElement("button");
  const pinDotElement = document.createElement("span");
  markerElement.type = "button";
  markerElement.dataset.propertyId = property.id;
  markerElement.dataset.approximatePin = String(isApproximatePin);
  markerElement.dataset.strongMapDeal = String(hasStrongDeal);
  markerElement.className = [
    "group flex h-7 w-7 items-center justify-center rounded-full focus:outline-none",
  ].join(" ");
  pinDotElement.dataset.searchMapPinDot = "true";
  pinDotElement.className = [
    "block h-3.5 w-3.5 rounded-full border-2 shadow-[0_2px_7px_rgba(16,36,38,0.28)] transition group-hover:scale-125 group-focus:scale-125",
    isApproximatePin
      ? "border-white bg-[#8a5b0a]"
      : "border-white bg-[#173f3f]",
    hasStrongDeal
      ? "ring-2 ring-[#f2b84b] ring-offset-1 ring-offset-white group-hover:ring-4"
      : "",
  ].join(" ");
  markerElement.title = property.name || "Preview property";
  markerElement.setAttribute(
    "aria-label",
    `${property.name || "Property"} map pin. Preview property and show result card.`
  );
  markerElement.appendChild(pinDotElement);

  return markerElement;
}

function setSearchMapPinHighlight(markerElement, isHighlighted) {
  const pinDotElement = markerElement.querySelector("[data-search-map-pin-dot='true']");
  if (!pinDotElement) return;

  const hasStrongDeal = markerElement.dataset.strongMapDeal === "true";

  markerElement.style.zIndex = isHighlighted ? "30" : "";
  pinDotElement.classList.toggle("scale-125", isHighlighted);
  pinDotElement.classList.toggle("border-[#102426]", isHighlighted);
  pinDotElement.classList.toggle("bg-[#f2b84b]", isHighlighted);
  pinDotElement.classList.toggle("ring-4", isHighlighted);
  pinDotElement.classList.toggle("ring-[#f2b84b]", isHighlighted || hasStrongDeal);
  pinDotElement.classList.toggle("ring-offset-1", isHighlighted || hasStrongDeal);
  pinDotElement.classList.toggle("ring-offset-white", isHighlighted || hasStrongDeal);
  pinDotElement.classList.toggle("border-white", !isHighlighted);
  pinDotElement.classList.toggle(
    "bg-[#8a5b0a]",
    !isHighlighted && markerElement.dataset.approximatePin === "true"
  );
  pinDotElement.classList.toggle(
    "bg-[#173f3f]",
    !isHighlighted && markerElement.dataset.approximatePin !== "true"
  );
}

function propertyHasStrongMapDeal(property) {
  const maxFreeWeeks = Math.max(
    0,
    ...getPropertySpecialValues(property)
      .map((specialValue) => getWeeksFromSpecialText(specialValue))
      .filter((weeksFree) => Number.isFinite(weeksFree))
  );

  return maxFreeWeeks >= 8;
}

function createAreaGeoJson(area, previewPoints = []) {
  if (previewPoints.length >= 2) {
    const coordinates = previewPoints.map((point) => [
      point.longitude,
      point.latitude,
    ]);

    if (previewPoints.length >= 3) {
      coordinates.push([previewPoints[0].longitude, previewPoints[0].latitude]);
    }

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: previewPoints.length >= 3 ? "Polygon" : "LineString",
            coordinates:
              previewPoints.length >= 3 ? [coordinates] : coordinates,
          },
        },
      ],
    };
  }

  if (!area) {
    return {
      type: "FeatureCollection",
      features: [],
    };
  }

  if (area.type === "polygon" && area.polygon?.length >= 3) {
    const coordinates = area.polygon.map((point) => [
      point.longitude,
      point.latitude,
    ]);
    coordinates.push([area.polygon[0].longitude, area.polygon[0].latitude]);

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [coordinates],
          },
        },
      ],
    };
  }

  const coordinates = [];
  const pointCount = 80;

  for (let index = 0; index <= pointCount; index += 1) {
    const bearing = (index / pointCount) * 360;
    const point = getDestinationPoint(area.center, area.radiusMiles, bearing);
    coordinates.push([point.longitude, point.latitude]);
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [coordinates],
        },
      },
    ],
  };
}

function getPolygonCenter(points) {
  if (!points?.length) {
    return {
      latitude: DALLAS_CENTER[1],
      longitude: DALLAS_CENTER[0],
    };
  }

  const totals = points.reduce(
    (sum, point) => ({
      latitude: sum.latitude + point.latitude,
      longitude: sum.longitude + point.longitude,
    }),
    { latitude: 0, longitude: 0 }
  );

  return {
    latitude: totals.latitude / points.length,
    longitude: totals.longitude / points.length,
  };
}

function isPointInsidePolygon(point, polygon = []) {
  if (polygon.length < 3) return false;

  let isInside = false;
  const x = point.longitude;
  const y = point.latitude;

  for (
    let currentIndex = 0, previousIndex = polygon.length - 1;
    currentIndex < polygon.length;
    previousIndex = currentIndex, currentIndex += 1
  ) {
    const currentPoint = polygon[currentIndex];
    const previousPoint = polygon[previousIndex];
    const currentX = currentPoint.longitude;
    const currentY = currentPoint.latitude;
    const previousX = previousPoint.longitude;
    const previousY = previousPoint.latitude;
    const crossesLatitude =
      currentY > y !== previousY > y;
    const crossingLongitude =
      ((previousX - currentX) * (y - currentY)) /
        (previousY - currentY || Number.EPSILON) +
      currentX;

    if (crossesLatitude && x < crossingLongitude) {
      isInside = !isInside;
    }
  }

  return isInside;
}

function getDestinationPoint(center, distanceMiles, bearingDegrees) {
  const earthRadiusMiles = 3958.8;
  const angularDistance = distanceMiles / earthRadiusMiles;
  const bearing = toRadians(bearingDegrees);
  const startLatitude = toRadians(center.latitude);
  const startLongitude = toRadians(center.longitude);
  const destinationLatitude = Math.asin(
    Math.sin(startLatitude) * Math.cos(angularDistance) +
    Math.cos(startLatitude) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const destinationLongitude =
    startLongitude +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(startLatitude),
      Math.cos(angularDistance) - Math.sin(startLatitude) * Math.sin(destinationLatitude)
    );

  return {
    latitude: toDegrees(destinationLatitude),
    longitude: toDegrees(destinationLongitude),
  };
}

function getDistanceMiles(firstPoint, secondPoint) {
  const earthRadiusMiles = 3958.8;
  const latitudeDistance = toRadians(secondPoint.latitude - firstPoint.latitude);
  const longitudeDistance = toRadians(secondPoint.longitude - firstPoint.longitude);
  const firstLatitude = toRadians(firstPoint.latitude);
  const secondLatitude = toRadians(secondPoint.latitude);
  const haversineValue =
    Math.sin(latitudeDistance / 2) ** 2 +
    Math.cos(firstLatitude) *
    Math.cos(secondLatitude) *
    Math.sin(longitudeDistance / 2) ** 2;
  const centralAngle = 2 * Math.atan2(
    Math.sqrt(haversineValue),
    Math.sqrt(1 - haversineValue)
  );

  return earthRadiusMiles * centralAngle;
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function toDegrees(value) {
  return (value * 180) / Math.PI;
}

function propertyHasWeeksFreeSpecial(property, targetWeeks) {
  return getPropertySpecialValues(property).some((value) => {
    if (typeof value === "number") return value === targetWeeks;

    return getWeeksFromSpecialText(value) === targetWeeks;
  });
}

function propertyMatchesPriceFilter(
  property,
  selectedPriceFilter,
  selectedBedroomFilter = ""
) {
  const priceOption = getPriceFilterOption(selectedPriceFilter);
  if (!priceOption) return true;

  const bedroomFilteredFloorPlans = getBedroomFilteredSearchFloorPlans(
    property,
    selectedBedroomFilter
  );
  const rentValues = getPropertyFilterRentValues(
    property,
    bedroomFilteredFloorPlans
  );
  if (rentValues.length === 0) return false;

  return rentValues.some((rentValue) => {
    const meetsMinimum = rentValue >= priceOption.min;
    const meetsMaximum = !priceOption.max || rentValue <= priceOption.max;

    return meetsMinimum && meetsMaximum;
  });
}

function propertyMatchesBedroomFilter(property, selectedBedroomFilter) {
  if (!selectedBedroomFilter) return true;

  const bedroomCounts = getPropertyBedroomCounts(property);
  if (bedroomCounts.length === 0) return false;

  if (selectedBedroomFilter === "studio") {
    return bedroomCounts.includes(0);
  }

  if (selectedBedroomFilter === "3plus") {
    return bedroomCounts.some((bedroomCount) => bedroomCount >= 3);
  }

  return bedroomCounts.includes(Number(selectedBedroomFilter));
}

function getSelectedBedroomLabel(selectedBedroomFilter) {
  return (
    BED_FILTER_OPTIONS.find((option) => option.value === selectedBedroomFilter)?.label || ""
  );
}

function getSelectedPriceFilter(customPriceMin, customPriceMax) {
  const customMin = parseBudgetInput(customPriceMin);
  const customMax = parseBudgetInput(customPriceMax);

  if (Number.isFinite(customMin) || Number.isFinite(customMax)) {
    let min = Number.isFinite(customMin) ? customMin : 0;
    let max = Number.isFinite(customMax) ? customMax : null;

    if (Number.isFinite(max) && max < min) {
      [min, max] = [max, min];
    }

    return {
      label:
        max === null
          ? `${formatCurrency(min)}+`
          : min > 0
            ? `${formatCurrency(min)} - ${formatCurrency(max)}`
            : `Up to ${formatCurrency(max)}`,
      min,
      max,
      type: "custom",
    };
  }

  return null;
}

function getPriceFilterOption(selectedPriceFilter) {
  if (!selectedPriceFilter) return null;

  if (typeof selectedPriceFilter === "object") {
    return selectedPriceFilter;
  }

  return null;
}

function parseBudgetInput(value) {
  if (value === null || value === undefined) return null;

  const normalizedValue = String(value).trim().replace(/[^\d.]/g, "");
  if (!normalizedValue) return null;

  const numericValue = Number(normalizedValue);

  return Number.isFinite(numericValue) && numericValue >= 0 ? numericValue : null;
}

function getSearchDisplayFloorPlans(
  property,
  selectedBedroomFilter = "",
  selectedPriceFilter = ""
) {
  const bedroomFilteredFloorPlans = getBedroomFilteredSearchFloorPlans(
    property,
    selectedBedroomFilter
  );
  const priceOption = getPriceFilterOption(selectedPriceFilter);

  if (!priceOption) return bedroomFilteredFloorPlans;

  const priceFilteredFloorPlans = bedroomFilteredFloorPlans
    .map((floorPlan) =>
      getPriceFilteredSearchFloorPlan(property, floorPlan, priceOption)
    )
    .filter(Boolean);

  return priceFilteredFloorPlans.length > 0
    ? priceFilteredFloorPlans
    : bedroomFilteredFloorPlans;
}

function getBedroomFilteredSearchFloorPlans(property, selectedBedroomFilter = "") {
  const floorPlans = getSearchFloorPlans(property);

  if (!selectedBedroomFilter) return floorPlans;

  const filteredFloorPlans = floorPlans.filter((floorPlan) =>
    floorPlanMatchesBedroomFilter(floorPlan, selectedBedroomFilter)
  );

  return filteredFloorPlans.length > 0 ? filteredFloorPlans : floorPlans;
}

function floorPlanMatchesBedroomFilter(floorPlan, selectedBedroomFilter) {
  const bedroomCount = getBedroomCount(floorPlan.bedrooms || floorPlan.beds);

  if (!Number.isFinite(bedroomCount) || bedroomCount >= 99) return false;
  if (selectedBedroomFilter === "studio") return bedroomCount === 0;
  if (selectedBedroomFilter === "3plus") return bedroomCount >= 3;

  return bedroomCount === Number(selectedBedroomFilter);
}

function rentValueMatchesPriceOption(rentValue, priceOption) {
  const meetsMinimum = rentValue >= priceOption.min;
  const meetsMaximum = !priceOption.max || rentValue <= priceOption.max;

  return meetsMinimum && meetsMaximum;
}

function getPriceFilteredSearchFloorPlan(property, floorPlan, priceOption) {
  const availableUnits =
    floorPlan.availableUnits?.filter((unit) => unit.status !== "leased") || [];

  if (availableUnits.length > 0) {
    const priceMatchedUnits = availableUnits.filter((unit) =>
      getUnitFilterRentValues(floorPlan, unit).some((rentValue) =>
        rentValueMatchesPriceOption(rentValue, priceOption)
      )
    );

    return priceMatchedUnits.length > 0
      ? { ...floorPlan, availableUnits: priceMatchedUnits }
      : null;
  }

  return getFloorPlanFilterRentValues(floorPlan).some((rentValue) =>
    rentValueMatchesPriceOption(rentValue, priceOption)
  )
    ? floorPlan
    : null;
}

function getPropertyFilterRentValues(property, floorPlans = getSearchFloorPlans(property)) {
  return getNormalRentValues(property, floorPlans);
}

function getFloorPlanFilterRentValues(floorPlan) {
  const availableUnits =
    floorPlan.availableUnits?.filter((unit) => unit.status !== "leased") || [];

  if (availableUnits.length > 0) {
    return availableUnits
      .flatMap((unit) => getUnitFilterRentValues(floorPlan, unit))
      .filter(Boolean);
  }

  return [
    ...parseCurrencyValues(
      floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent
    ),
  ].filter(Boolean);
}

function getUnitFilterRentValues(floorPlan, unit) {
  const unitRent =
    unit.rent || floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent;

  return parseCurrencyValues(unitRent);
}

function getPropertyBedroomCounts(property) {
  const bedroomValues = [
    ...(property?.bedrooms || []),
    ...getSearchFloorPlans(property).map(
      (floorPlan) => floorPlan.bedrooms || floorPlan.beds
    ),
  ];

  return [
    ...new Set(
      bedroomValues
        .map((bedroomValue) => getBedroomCount(bedroomValue))
        .filter((bedroomCount) => Number.isFinite(bedroomCount) && bedroomCount < 99)
    ),
  ];
}

function getPropertySpecialValues(property) {
  const specialValues = [
    property?.special,
    property?.special?.label,
    property?.currentSpecial,
    property?.freeWeeks,
  ];

  (property?.floorPlans || []).forEach((floorPlan) => {
    specialValues.push(
      floorPlan?.special,
      floorPlan?.special?.label,
      floorPlan?.currentSpecial,
      floorPlan?.freeWeeks
    );

    (floorPlan?.availableUnits || []).forEach((availableUnit) => {
      specialValues.push(
        availableUnit?.special,
        availableUnit?.special?.label,
        availableUnit?.currentSpecial,
        availableUnit?.freeWeeks
      );
    });
  });

  return specialValues.filter(
    (value) => value !== undefined && value !== null && value !== ""
  );
}

function getPropertySearchPriceSummary(property, floorPlans = getSearchFloorPlans(property)) {
  const normalRentValues = getNormalRentValues(property, floorPlans);
  const specialDealUnits = getSearchSpecialDealUnits(property, floorPlans);
  const propertySpecialLabel =
    (typeof property?.special === "string"
      ? property.special
      : property?.special?.label) ||
    property?.currentSpecial ||
    "";
  let specialRentValues = specialDealUnits
    .filter((dealUnit) => dealUnit.hasRentSpecial)
    .flatMap((dealUnit) => dealUnit.effectiveRentNumbers || [dealUnit.effectiveRentNumber])
    .filter((value) => value > 0);
  const specialLabels = [
    ...new Set(
      [
        ...specialDealUnits.map((dealUnit) => dealUnit.specialLabel),
        propertySpecialLabel,
      ].filter(Boolean)
    ),
  ];
  const propertySpecialDetails = getRentConcessionDetails(propertySpecialLabel);

  if (
    specialRentValues.length === 0 &&
    propertySpecialDetails.hasCalculableRentReduction
  ) {
    specialRentValues = normalRentValues
      .map((normalRentValue) =>
        calculateEstimatedRentAfterSpecial({
          listedRent: normalRentValue,
          specialLabel: propertySpecialLabel,
        })
      )
      .filter((estimate) => estimate.hasCalculableRentReduction)
      .map((estimate) => estimate.estimatedRent);
  }
  const normalRentLabel =
    normalRentValues.length > 0
      ? formatRentRange(Math.min(...normalRentValues), Math.max(...normalRentValues))
      : property.rent || "Contact for pricing";

  if (specialRentValues.length === 0) {
    return {
      hasSpecial: specialDealUnits.length > 0 || Boolean(propertySpecialLabel),
      hasRentSpecial: false,
      normalRentLabel,
      effectiveRentLabel: normalRentLabel,
      specialLabel: formatSearchSpecialSummary(specialLabels),
    };
  }

  return {
    hasSpecial: true,
    hasRentSpecial: true,
    normalRentLabel,
    effectiveRentLabel: formatRentRange(
      Math.min(...specialRentValues),
      Math.max(...specialRentValues)
    ),
    specialLabel: formatSearchSpecialSummary(specialLabels),
  };
}

function getSelectedComparePriceSummary(property, selectedFloorPlanRows = []) {
  const propertyPriceSummary = getPropertySearchPriceSummary(property);

  if (selectedFloorPlanRows.length === 0) return propertyPriceSummary;

  const normalRentValues = selectedFloorPlanRows.flatMap((row) =>
    getSelectedCompareFloorPlanNormalRentValues(property, row)
  );
  const effectiveRentValues = selectedFloorPlanRows.flatMap((row) =>
    getSelectedCompareFloorPlanEffectiveRentValues(property, row)
  );
  const specialLabels = [
    ...new Set(
      selectedFloorPlanRows
        .map((row) => getSelectedCompareFloorPlanSpecialLabel(property, row))
        .filter((label) => label && label !== "No special listed" && label !== "Special not listed")
    ),
  ];
  const hasSelectedRentSpecial = selectedFloorPlanRows.some((row) =>
    hasSelectedCompareFloorPlanRentSpecial(property, row)
  );

  return {
    ...propertyPriceSummary,
    hasSpecial: specialLabels.length > 0 || propertyPriceSummary.hasSpecial,
    hasRentSpecial: hasSelectedRentSpecial,
    normalRentLabel: formatSelectedCompareRentRange(
      normalRentValues,
      propertyPriceSummary.normalRentLabel
    ),
    effectiveRentLabel: formatSelectedCompareRentRange(
      effectiveRentValues,
      propertyPriceSummary.effectiveRentLabel
    ),
    specialLabel: specialLabels.length
      ? formatSearchSpecialSummary(specialLabels)
      : propertyPriceSummary.specialLabel,
    isSelectedFloorPlanSummary: true,
  };
}

function getSelectedCompareFloorPlanNormalRentValues(property, row) {
  if (row.floorPlan) {
    const floorPlanRentValues = getSearchFloorPlanListedRentValues(property, row.floorPlan);
    if (floorPlanRentValues.length > 0) return floorPlanRentValues;
  }

  return parseCurrencyValues(row.normalRent || row.rent);
}

function getSelectedCompareFloorPlanEffectiveRentValues(property, row) {
  if (row.floorPlan) {
    const floorPlanEffectiveRentValues = getSearchFloorPlanEffectiveRentValues(
      property,
      row.floorPlan
    );

    if (floorPlanEffectiveRentValues.length > 0) return floorPlanEffectiveRentValues;
  }

  const enteredEffectiveRentValues = parseCurrencyValues(row.effectiveRent);
  if (enteredEffectiveRentValues.length > 0) return enteredEffectiveRentValues;

  return getSelectedCompareFloorPlanNormalRentValues(property, row);
}

function getSelectedCompareFloorPlanSpecialLabel(property, row) {
  return (
    row.special ||
    row.floorPlan?.currentSpecial ||
    row.floorPlan?.special?.label ||
    property?.special ||
    ""
  );
}

function hasSelectedCompareFloorPlanRentSpecial(property, row) {
  if (row.floorPlan) {
    const floorPlanEffectiveRentValues = getSearchFloorPlanEffectiveRentValues(
      property,
      row.floorPlan
    );

    if (floorPlanEffectiveRentValues.length > 0) return true;
  }

  const normalRentValues = getSelectedCompareFloorPlanNormalRentValues(property, row);
  const effectiveRentValues = parseCurrencyValues(row.effectiveRent);

  if (normalRentValues.length === 0 || effectiveRentValues.length === 0) return false;

  return Math.min(...effectiveRentValues) < Math.min(...normalRentValues);
}

function formatSelectedCompareRentRange(values, fallback = "Contact for pricing") {
  const cleanValues = values.filter((value) => Number(value) > 0);

  if (cleanValues.length === 0) return fallback;

  const minValue = Math.min(...cleanValues);
  const maxValue = Math.max(...cleanValues);

  if (minValue === maxValue) return formatCurrency(minValue);

  return `${formatCurrency(minValue)} - ${formatCurrency(maxValue)}`;
}

function getSearchRentRollupItems(property, floorPlans = getSearchFloorPlans(property)) {
  const rentGroups = [
    { key: "studio", label: "Studio", listedValues: [], effectiveValues: [] },
    { key: "oneBed", label: "1 Bed", listedValues: [], effectiveValues: [] },
    { key: "twoPlus", label: "2 Beds+", listedValues: [], effectiveValues: [] },
  ];
  const rentGroupMap = new Map(rentGroups.map((group) => [group.key, group]));
  const availableFloorPlans = floorPlans.filter(isAvailableSearchFloorPlan);
  const rollupFloorPlans = availableFloorPlans.length > 0 ? availableFloorPlans : floorPlans;

  rollupFloorPlans.forEach((floorPlan) => {
    const bedroomCount = getBedroomCount(getBedroomValueFromFloorPlan(floorPlan));
    const listedRentValues = getSearchFloorPlanListedRentValues(property, floorPlan);

    if (!Number.isFinite(bedroomCount) || bedroomCount >= 99 || listedRentValues.length === 0) {
      return;
    }

    const effectiveRentValues = getSearchFloorPlanEffectiveRentValues(property, floorPlan);
    const lowestListedRent = Math.min(...listedRentValues);
    const discountedEffectiveRentValues = effectiveRentValues.filter(
      (effectiveRentValue) => effectiveRentValue > 0 && effectiveRentValue < lowestListedRent
    );
    let rentGroup = null;

    if (bedroomCount === 0) {
      rentGroup = rentGroupMap.get("studio");
    } else if (bedroomCount === 1) {
      rentGroup = rentGroupMap.get("oneBed");
    } else if (bedroomCount >= 2) {
      rentGroup = rentGroupMap.get("twoPlus");
    }

    if (!rentGroup) return;

    rentGroup.listedValues.push(...listedRentValues);
    rentGroup.effectiveValues.push(...discountedEffectiveRentValues);
  });

  const rollupItems = rentGroups
    .filter((group) => group.listedValues.length > 0)
    .map((group) => {
      const listedRent = Math.min(...group.listedValues);
      const afterSpecialRent =
        group.effectiveValues.length > 0 ? Math.min(...group.effectiveValues) : 0;

      return {
        label: group.label,
        listedPrice: `${formatCurrency(listedRent)}+`,
        afterSpecialPrice: afterSpecialRent ? `${formatCurrency(afterSpecialRent)}+` : "",
        hasAfterSpecialRent: afterSpecialRent > 0 && afterSpecialRent < listedRent,
      };
    });

  if (rollupItems.length > 0) return rollupItems;

  const fallbackRent = parseFirstCurrency(property?.rent);

  return [
    {
      label: getBedsLabel(property, floorPlans),
      listedPrice: fallbackRent ? `${formatCurrency(fallbackRent)}+` : "Contact",
      afterSpecialPrice: "",
      hasAfterSpecialRent: false,
    },
  ];
}

function getSearchFloorPlanListedRentValues(property, floorPlan) {
  const availableUnits =
    floorPlan.availableUnits?.filter((unit) => unit.status !== "leased") || [];
  const availableUnitRents = availableUnits
    .flatMap((unit) =>
      parseCurrencyValues(
        unit.rent || floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent
      )
    )
    .filter(Boolean);

  if (availableUnitRents.length > 0) return availableUnitRents;

  return parseCurrencyValues(
    floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent || property?.rent
  );
}

function getSearchFloorPlanEffectiveRentValues(property, floorPlan) {
  const floorPlanSpecial = getFloorPlanSearchSpecial(floorPlan, property);
  const availableUnits =
    floorPlan.availableUnits?.filter((unit) => unit.status !== "leased") || [];

  if (availableUnits.length > 0) {
    return availableUnits
      .flatMap((unit) => {
        const unitSpecial = getUnitSearchSpecial(unit, floorPlanSpecial);

        if (!unitSpecial.hasSpecial) return [];

        const dealUnit = createSearchSpecialDealUnit({
          floorPlan,
          unitRent:
            unit.rent || floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent,
          specialLabel: unitSpecial.label,
          freeWeeks: unitSpecial.freeWeeks,
          rentCreditSpecial: unitSpecial.rentCreditSpecial,
          percentageDiscount: unitSpecial.percentageDiscount,
        });

        return dealUnit.hasRentSpecial ? dealUnit.effectiveRentNumbers : [];
      })
      .filter(Boolean);
  }

  if (!floorPlanSpecial.hasSpecial) return [];

  const dealUnit = createSearchSpecialDealUnit({
    floorPlan,
    unitRent: floorPlan.startingRent || floorPlan.rent || property?.rent,
    specialLabel: floorPlanSpecial.label,
    freeWeeks: floorPlanSpecial.freeWeeks,
    rentCreditSpecial: floorPlanSpecial.rentCreditSpecial,
    percentageDiscount: floorPlanSpecial.percentageDiscount,
  });

  return dealUnit.hasRentSpecial ? dealUnit.effectiveRentNumbers : [];
}

function getSearchDealScore(property, priceSummary) {
  const normalRent = parseFirstCurrency(priceSummary.normalRentLabel);
  const effectiveRent = parseFirstCurrency(priceSummary.effectiveRentLabel);
  const savings = normalRent && effectiveRent ? Math.max(normalRent - effectiveRent, 0) : 0;
  const savingsPercent = normalRent ? savings / normalRent : 0;
  const hasPhotos = Boolean(getPropertyPrimaryImage(property));
  const hasAddress = Boolean(getPropertyAddressLabel(property));
  const hasFloorPlans = property?.floorPlans?.length > 0;
  const hasFees = Boolean(property?.requiredMonthlyFees || property?.monthlyFees);

  let score = 58;
  if (priceSummary.hasRentSpecial) score += 18;
  if (savingsPercent >= 0.08) score += 10;
  if (savingsPercent >= 0.14) score += 6;
  if (hasFees) score += 4;
  if (hasFloorPlans) score += 4;
  if (hasPhotos) score += 3;
  if (hasAddress) score += 3;

  return Math.max(40, Math.min(98, Math.round(score)));
}

function getSearchTransparencyBadges(property, priceSummary) {
  const badges = [];

  if (property?.requiredMonthlyFees || property?.monthlyFees) badges.push("Fees listed");
  if (property?.yearBuilt) badges.push(`Built ${property.yearBuilt}`);

  return badges.slice(0, 3);
}

function getFirstPricedSearchFloorPlan(floorPlans) {
  return [...floorPlans]
    .sort((firstFloorPlan, secondFloorPlan) => {
      const firstAvailable = isAvailableSearchFloorPlan(firstFloorPlan) ? 0 : 1;
      const secondAvailable = isAvailableSearchFloorPlan(secondFloorPlan) ? 0 : 1;

      return firstAvailable - secondAvailable;
    })
    .find((floorPlan) =>
      parseCurrency(
        floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent
      )
    );
}

function isAvailableSearchFloorPlan(floorPlan) {
  const status = String(floorPlan.status || "").toLowerCase();
  const availability = String(
    floorPlan.available || floorPlan.availability || ""
  ).toLowerCase();

  if (/not[-\s]?available|unavailable|leased|sold/.test(status)) return false;
  if (/not currently available|unavailable|sold out|0\s+available/.test(availability)) {
    return false;
  }

  return true;
}

function findSearchCompareFloorPlan(property, item) {
  if (!property || !item) return null;

  const itemKey = getCompareFloorPlanItemKey(item);

  return (
    getSearchFloorPlans(property).find((floorPlan) => {
      const floorPlanId = String(
        floorPlan.id || getSearchFloorPlanCompareId(floorPlan.name)
      );

      return (
        getCompareFloorPlanItemKey({
          propertyId: property.id,
          floorPlanId,
        }) === itemKey
      );
    }) || null
  );
}

function getSearchFloorPlanCompareId(name) {
  return String(name || "floor-plan")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getSearchFloorPlans(property) {
  if (property?.floorPlans?.length) return property.floorPlans;

  return [
    {
      name: property?.name || "Available floor plan",
      startingRent: property?.startingRent || property?.rent || "",
      rent: property?.rent || "",
      totalMonthlyRent: property?.rent || "",
      requiredMonthlyFees: property?.requiredMonthlyFees || "",
      effectiveRent: property?.effectiveRent || "",
      currentSpecial: property?.special || "",
      freeWeeks: getWeeksFromSpecialText(property?.special) || 0,
      leaseTermMonths: 12,
      availableUnits: [],
    },
  ];
}

function getNormalRentValues(property, floorPlans) {
  const floorPlanRentGroups = floorPlans.map((floorPlan) => {
    const floorPlanRentValues = parseCurrencyValues(
      floorPlan.totalMonthlyRent || floorPlan.rent || floorPlan.startingRent
    );
    const unitRents =
      floorPlan.availableUnits
        ?.filter((unit) => unit.status !== "leased")
        .flatMap((unit) =>
          parseCurrencyValues(
            unit.rent ||
              floorPlan.totalMonthlyRent ||
              floorPlan.rent ||
              floorPlan.startingRent
          )
        )
        .filter(Boolean) || [];

    return {
      isAvailable: isAvailableSearchFloorPlan(floorPlan),
      values: unitRents.length > 0 ? unitRents : floorPlanRentValues,
    };
  });
  const availableRentValues = floorPlanRentGroups
    .filter((rentGroup) => rentGroup.isAvailable)
    .flatMap((rentGroup) => rentGroup.values)
    .filter(Boolean);
  const rentValues =
    availableRentValues.length > 0
      ? availableRentValues
      : floorPlanRentGroups.flatMap((rentGroup) => rentGroup.values).filter(Boolean);
  const propertyRentValues = parseCurrencyValues(property?.rent);

  return rentValues.length > 0 ? rentValues : propertyRentValues;
}

function getSearchSpecialDealUnits(property, floorPlans) {
  const availableFloorPlans = floorPlans.filter(isAvailableSearchFloorPlan);
  const searchableFloorPlans =
    availableFloorPlans.length > 0 ? availableFloorPlans : floorPlans;

  return searchableFloorPlans.flatMap((floorPlan) => {
    const floorPlanSpecial = getFloorPlanSearchSpecial(floorPlan, property);
    const availableUnits =
      floorPlan.availableUnits?.filter((unit) => unit.status !== "leased") || [];

    if (availableUnits.length === 0) {
      if (!floorPlanSpecial.hasSpecial) return [];

      return [
        createSearchSpecialDealUnit({
          floorPlan,
          unitRent: floorPlan.startingRent || floorPlan.rent || property?.rent,
          specialLabel: floorPlanSpecial.label,
          freeWeeks: floorPlanSpecial.freeWeeks,
          rentCreditSpecial: floorPlanSpecial.rentCreditSpecial,
          percentageDiscount: floorPlanSpecial.percentageDiscount,
        }),
      ];
    }

    return availableUnits.flatMap((unit) => {
      const unitSpecial = getUnitSearchSpecial(unit, floorPlanSpecial);

      if (!unitSpecial.hasSpecial) return [];

      return createSearchSpecialDealUnit({
        floorPlan,
        unitRent: unit.rent || floorPlan.startingRent || floorPlan.rent || property?.rent,
        specialLabel: unitSpecial.label,
        freeWeeks: unitSpecial.freeWeeks,
        rentCreditSpecial: unitSpecial.rentCreditSpecial,
        percentageDiscount: unitSpecial.percentageDiscount,
      });
    });
  });
}

function createSearchSpecialDealUnit({
  floorPlan,
  unitRent,
  specialLabel,
  freeWeeks,
  rentCreditSpecial,
  percentageDiscount,
}) {
  const baseRentValues = parseCurrencyValues(unitRent);
  const baseRentNumber = baseRentValues[0] || 0;
  const requiredMonthlyFeesNumber = parseCurrency(floorPlan.requiredMonthlyFees);
  const enteredTotalMonthlyRentValues = parseCurrencyValues(
    floorPlan.totalMonthlyRent || floorPlan.rent
  );
  const enteredEffectiveRentValues = parseCurrencyValues(floorPlan.effectiveRent);
  const leaseTermMonths = Number(floorPlan.leaseTermMonths || 12);
  const rentValues = baseRentValues.length > 0 ? baseRentValues : enteredTotalMonthlyRentValues;
  const effectiveRentNumbers = rentValues
    .map((baseRentValue, index) => {
      const totalMonthlyRentNumber =
        enteredTotalMonthlyRentValues[index] ||
        enteredTotalMonthlyRentValues[0] ||
        baseRentValue + requiredMonthlyFeesNumber;
      const enteredEffectiveRentNumber =
        enteredEffectiveRentValues[index] || enteredEffectiveRentValues[0] || 0;
      const specialEstimate = calculateEstimatedRentAfterSpecial({
        listedRent: baseRentValue,
        specialLabel,
        freeWeeks,
        rentCreditSpecial,
        percentageDiscount,
        leaseTermMonths,
      });
      const monthlyConcession = specialEstimate.monthlySavings;
      const calculatedEffectiveRentNumber =
        totalMonthlyRentNumber && monthlyConcession
          ? Math.max(totalMonthlyRentNumber - monthlyConcession, 0)
          : 0;

      return calculatedEffectiveRentNumber || enteredEffectiveRentNumber || totalMonthlyRentNumber;
    })
    .filter((value) => value > 0);
  const totalMonthlyRentNumber =
    enteredTotalMonthlyRentValues[0] ||
    (baseRentNumber ? baseRentNumber + requiredMonthlyFeesNumber : 0);
  const enteredEffectiveRentNumber = enteredEffectiveRentValues[0] || 0;
  const hasEnteredEffectiveRentDeal = enteredEffectiveRentValues.some(
    (effectiveRentValue, index) =>
      effectiveRentValue > 0 &&
      (enteredTotalMonthlyRentValues[index] ||
        enteredTotalMonthlyRentValues[0] ||
        totalMonthlyRentNumber) > 0 &&
      effectiveRentValue <
        (enteredTotalMonthlyRentValues[index] ||
          enteredTotalMonthlyRentValues[0] ||
          totalMonthlyRentNumber)
  );
  const hasRentConcession =
    !isNonRentOnlySpecialText(specialLabel) &&
    (calculateEstimatedRentAfterSpecial({
      listedRent: baseRentNumber,
      specialLabel,
      freeWeeks,
      rentCreditSpecial,
      percentageDiscount,
      leaseTermMonths,
    }).hasCalculableRentReduction || hasEnteredEffectiveRentDeal);

  return {
    specialLabel,
    hasRentSpecial: hasRentConcession,
    effectiveRentNumber: effectiveRentNumbers[0] || enteredEffectiveRentNumber || totalMonthlyRentNumber,
    effectiveRentNumbers,
  };
}

function getFloorPlanSearchSpecial(floorPlan, property) {
  const floorPlanLabel =
    floorPlan.currentSpecial ||
    (typeof floorPlan.special === "string"
      ? floorPlan.special
      : floorPlan.special?.label) ||
    "";
  const propertyLabel =
    (typeof property?.special === "string"
      ? property.special
      : property?.special?.label) ||
    "";
  const label = floorPlanLabel || propertyLabel;
  const parsedSpecial = getRentConcessionDetails(label);
  const freeWeeks =
    Number(floorPlan.freeWeeks || floorPlan.special?.freeWeeks || 0) ||
    parsedSpecial.freeWeeks;
  const rentCreditSpecial =
    floorPlan.rentCreditSpecial ||
    floorPlan.special?.rentCreditSpecial ||
    (parsedSpecial.rentCredit ? formatCurrency(parsedSpecial.rentCredit) : "");
  const percentageDiscount =
    Number(floorPlan.percentageDiscount || floorPlan.special?.percentageDiscount || 0) ||
    parsedSpecial.percentageDiscount;

  return {
    hasSpecial:
      freeWeeks > 0 ||
      Boolean(rentCreditSpecial) ||
      percentageDiscount > 0 ||
      Boolean(label),
    freeWeeks,
    rentCreditSpecial,
    percentageDiscount,
    label:
      label ||
      getSearchSpecialLabel(freeWeeks, rentCreditSpecial) ||
      (freeWeeks > 0 ? `${freeWeeks} weeks free` : ""),
  };
}

function getUnitSearchSpecial(unit, floorPlanSpecial) {
  if (unit.specialMode === "none") {
    return {
      hasSpecial: false,
      freeWeeks: 0,
      rentCreditSpecial: "",
      percentageDiscount: 0,
      label: "",
    };
  }

  const label = unit.currentSpecial || unit.special?.label || "";
  const freeWeeks =
    Number(unit.freeWeeks || unit.special?.freeWeeks || 0) ||
    getWeeksFromSpecialText(label);
  const rentCreditSpecial =
    unit.rentCreditSpecial ||
    unit.special?.rentCreditSpecial ||
    getRentCreditSpecialFromText(label);
  const percentageDiscount =
    Number(unit.percentageDiscount || unit.special?.percentageDiscount || 0) ||
    getRentConcessionDetails(label).percentageDiscount;

  if (
    unit.specialMode === "custom" ||
    freeWeeks > 0 ||
    rentCreditSpecial ||
    percentageDiscount > 0 ||
    label
  ) {
    return {
      hasSpecial:
        freeWeeks > 0 ||
        Boolean(rentCreditSpecial) ||
        percentageDiscount > 0 ||
        Boolean(label),
      freeWeeks,
      rentCreditSpecial,
      percentageDiscount,
      label:
        label ||
        getSearchSpecialLabel(freeWeeks, rentCreditSpecial) ||
        (freeWeeks > 0 ? `${freeWeeks} weeks free` : ""),
    };
  }

  return floorPlanSpecial;
}

function formatSearchSpecialSummary(specialLabels) {
  const cleanLabels = specialLabels.filter(
    (label) => label && label !== "Special not listed"
  );

  if (cleanLabels.length === 0) return "Special available";
  if (cleanLabels.length <= 2) return cleanLabels.join(", ");

  return `${cleanLabels.slice(0, 2).join(", ")} +${cleanLabels.length - 2} more`;
}

function getWeeksFromSpecialText(value) {
  return getRentConcessionDetails(value).freeWeeks || null;
}

function getRentCreditSpecialFromText(value) {
  const rentCredit = getRentConcessionDetails(value).rentCredit;
  return rentCredit ? formatCurrency(rentCredit) : "";
}

function getSearchSpecialLabel(freeWeeks, rentCreditSpecial = "") {
  const specialParts = [];
  const rentCreditNumber = parseCurrency(rentCreditSpecial);

  if (freeWeeks) {
    specialParts.push(`${freeWeeks} ${freeWeeks === 1 ? "week" : "weeks"} free`);
  }

  if (rentCreditNumber) {
    specialParts.push(`${formatCurrency(rentCreditNumber)} off base rent`);
  }

  return specialParts.join(" + ");
}

function getPrimaryRentLabel(property) {
  const priceSummary = getPropertySearchPriceSummary(property);

  return priceSummary.hasRentSpecial
    ? priceSummary.effectiveRentLabel
    : priceSummary.normalRentLabel;
}

function parseCurrency(value) {
  const match = String(value || "").match(/\$?\s*([\d,]+(?:\.\d+)?)/);
  if (!match) return 0;

  const parsedValue = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(parsedValue) ? parsedValue : 0;
}

function parseCurrencyValues(value) {
  return [...String(value || "").matchAll(/\$?\s*([\d,]+(?:\.\d+)?)/g)]
    .map((match) => Number(match[1].replace(/,/g, "")))
    .filter((parsedValue) => Number.isFinite(parsedValue) && parsedValue > 0);
}

function parseFirstCurrency(value) {
  const match = String(value || "").match(/\$?\s*([\d,]+(?:\.\d+)?)/);
  if (!match) return 0;

  return Number(match[1].replace(/,/g, ""));
}

function formatCurrency(value) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) return "";

  return `$${Math.round(numberValue).toLocaleString()}`;
}

function formatRentRange(minRent, maxRent) {
  const validMinRent = Number.isFinite(Number(minRent)) && Number(minRent) > 0
    ? Number(minRent)
    : 0;
  const validMaxRent = Number.isFinite(Number(maxRent)) && Number(maxRent) > 0
    ? Number(maxRent)
    : 0;

  if (!validMinRent && !validMaxRent) {
    return "Contact for pricing";
  }

  const lowRent = validMinRent || validMaxRent;
  const highRent = validMaxRent || validMinRent;

  if (lowRent === highRent) {
    return `${formatCurrency(lowRent)}+`;
  }

  return `${formatCurrency(Math.min(lowRent, highRent))} - ${formatCurrency(Math.max(lowRent, highRent))}`;
}

function isRentRangeLabel(value) {
  return /\$\d[\d,]*\s*-\s*\$\d[\d,]*/.test(String(value || ""));
}

function getBedsLabel(property, floorPlans = null) {
  const bedroomsFromFloorPlans =
    floorPlans
      ?.map(getBedroomValueFromFloorPlan)
      .filter((bedroomValue) => bedroomValue !== undefined && bedroomValue !== null) ||
    [];
  const bedrooms = [
    ...new Set(bedroomsFromFloorPlans.length > 0 ? bedroomsFromFloorPlans : property.bedrooms || []),
  ].sort(
    (firstBedroom, secondBedroom) =>
      getBedroomCount(firstBedroom) - getBedroomCount(secondBedroom)
  );

  if (bedrooms.length === 0) return "Beds";
  if (bedrooms.length === 1) return formatBedroomLabel(bedrooms[0]);

  const firstBedroom = bedrooms[0];
  const lastBedroom = bedrooms[bedrooms.length - 1];
  const firstCount = getBedroomCount(firstBedroom);
  const lastCount = getBedroomCount(lastBedroom);

  if (firstCount === 0 && lastCount > 0) return `Studio - ${lastCount} bd`;
  if (firstCount > 0 && lastCount > firstCount) return `${firstCount}-${lastCount} bd`;

  return `${formatBedroomLabel(firstBedroom)} - ${formatBedroomLabel(lastBedroom)}`;
}

function getBedroomValueFromFloorPlan(floorPlan = {}) {
  const bedroomValue = floorPlan.bedrooms ?? floorPlan.beds;
  if (bedroomValue !== undefined && bedroomValue !== null && bedroomValue !== "") {
    return bedroomValue;
  }

  const floorPlanName = String(floorPlan.name || floorPlan.floorPlanName || "").trim();
  if (/studio/i.test(floorPlanName) || /^s\d*[a-z]?$/i.test(floorPlanName)) {
    return "Studio";
  }

  return bedroomValue;
}

function getBedroomCount(value) {
  if (String(value).toLowerCase().includes("studio")) return 0;

  const match = String(value).match(/\d+/);
  return match ? Number(match[0]) : 99;
}

function formatBedroomLabel(value) {
  const normalizedValue = String(value ?? "").trim();
  if (!normalizedValue) return "Beds";
  if (/studio/i.test(normalizedValue) || normalizedValue === "0") return "Studio";
  if (/\bbd\b/i.test(normalizedValue)) return normalizedValue;

  const bedMatch = normalizedValue.match(/^(\d+(?:\.\d+)?)\s*beds?$/i);
  if (bedMatch) return `${bedMatch[1]} bd`;

  const match = normalizedValue.match(/^(\d+(?:\.\d+)?)$/);
  if (match) return `${match[1]} bd`;

  return normalizedValue;
}

function getMapPinPosition(index) {
  const positions = [
    { left: "31%", top: "56%" },
    { left: "56%", top: "45%" },
    { left: "72%", top: "62%" },
    { left: "43%", top: "72%" },
    { left: "82%", top: "36%" },
    { left: "21%", top: "38%" },
    { left: "61%", top: "76%" },
    { left: "37%", top: "31%" },
  ];

  return positions[index % positions.length];
}
