import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  BedDouble,
  Building2,
  CalendarDays,
  CalendarCheck,
  MapPin,
  PiggyBank,
  Sparkles,
} from "lucide-react";
import { getSupabaseLeadByToken } from "../data/supabaseLeadStorage";
import {
  getSupabaseTourRequestsForLead,
  saveSupabaseTourRequest,
} from "../data/supabaseTourStorage";
import { saveLeadEventInBackground } from "../data/supabaseLeadEvents";
import { isLocalFallbackEnabled } from "../data/supabaseClient";
import {
  buildLocationSearchContext,
  getLocationInterpretation,
  matchPropertyToLocation,
} from "../utils/locationMatching";

import {
  getAnyLeadByToken,
  getTourRequestsForLead,
  saveTourRequest,
} from "../data/leadStorage";

import { getAllProperties } from "../data/propertyStorage";
import {
  getFloorPlanCardImage,
  getPropertyAddressLabel,
  getPropertyPrimaryImage,
  hasPreciseStreetAddress,
  isReliableGeocodeResult,
} from "../data/propertySearchData";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
const LOCATOR_PHONE_NUMBER = "9452693768";
const DALLAS_CENTER = [-96.797, 32.7767];
const EMPTY_ARRAY = [];
const NEARBY_PLACE_RADIUS_MILES = 12;
const mapboxGeocodeRequests = new Map();

const NEARBY_PLACE_TYPES = [
  {
    label: "Walmart",
    type: "walmart",
    color: "bg-[#2d7dd2]",
    logo: "W",
    logoUrl: "https://www.google.com/s2/favicons?domain=walmart.com&sz=64",
  },
  {
    label: "Target",
    type: "target",
    color: "bg-[#e4572e]",
    logo: "T",
    logoUrl: "https://www.google.com/s2/favicons?domain=target.com&sz=64",
  },
  {
    label: "LA Fitness",
    type: "laFitness",
    color: "bg-[#173f3f]",
    logo: "LA",
    logoUrl: "https://www.google.com/s2/favicons?domain=lafitness.com&sz=64",
  },
  {
    label: "Planet Fitness",
    type: "planetFitness",
    color: "bg-[#8a5b0a]",
    logo: "PF",
    logoUrl: "",
  },
  {
    label: "Kroger",
    type: "kroger",
    color: "bg-[#1f6f63]",
    logo: "K",
    logoUrl: "https://www.google.com/s2/favicons?domain=kroger.com&sz=64",
  },
];

const NEARBY_PLACE_CATALOG = [
  {
    type: "walmart",
    name: "Walmart Supercenter",
    detail: "Retail Road, Dallas",
    latitude: 32.8613,
    longitude: -96.7614,
  },
  {
    type: "walmart",
    name: "Walmart Supercenter",
    detail: "North Cockrell Hill Road, Dallas",
    latitude: 32.7538,
    longitude: -96.8906,
  },
  {
    type: "walmart",
    name: "Walmart Supercenter",
    detail: "Webb Chapel Road, Dallas",
    latitude: 32.8674,
    longitude: -96.8712,
  },
  {
    type: "walmart",
    name: "Walmart Supercenter",
    detail: "Market Place Boulevard, Irving",
    latitude: 32.8369,
    longitude: -96.9632,
  },
  {
    type: "walmart",
    name: "Walmart Supercenter",
    detail: "North Garland Avenue, Garland",
    latitude: 32.9613,
    longitude: -96.6462,
  },
  {
    type: "target",
    name: "Target",
    detail: "Cityplace Market, Dallas",
    latitude: 32.8058,
    longitude: -96.7857,
  },
  {
    type: "target",
    name: "Target",
    detail: "Medallion Center, Dallas",
    latitude: 32.8647,
    longitude: -96.7522,
  },
  {
    type: "target",
    name: "Target",
    detail: "Belt Line Road, Addison",
    latitude: 32.9534,
    longitude: -96.8531,
  },
  {
    type: "target",
    name: "Target",
    detail: "West Airport Freeway, Irving",
    latitude: 32.8364,
    longitude: -96.9947,
  },
  {
    type: "target",
    name: "Target",
    detail: "North Garland Avenue, Garland",
    latitude: 32.9618,
    longitude: -96.6478,
  },
  {
    type: "laFitness",
    name: "LA Fitness",
    detail: "East Mockingbird Lane, Dallas",
    latitude: 32.8374,
    longitude: -96.7705,
  },
  {
    type: "laFitness",
    name: "LA Fitness",
    detail: "Marsh Lane, Dallas",
    latitude: 32.9142,
    longitude: -96.8568,
  },
  {
    type: "laFitness",
    name: "LA Fitness",
    detail: "North MacArthur Boulevard, Irving",
    latitude: 32.8737,
    longitude: -96.9598,
  },
  {
    type: "laFitness",
    name: "LA Fitness",
    detail: "West Campbell Road, Richardson",
    latitude: 32.9759,
    longitude: -96.7686,
  },
  {
    type: "planetFitness",
    name: "Planet Fitness",
    detail: "Ross Avenue, Dallas",
    latitude: 32.8137,
    longitude: -96.7714,
  },
  {
    type: "planetFitness",
    name: "Planet Fitness",
    detail: "Buckner Boulevard, Dallas",
    latitude: 32.7937,
    longitude: -96.6865,
  },
  {
    type: "planetFitness",
    name: "Planet Fitness",
    detail: "Frankford Road, Dallas",
    latitude: 32.9991,
    longitude: -96.8296,
  },
  {
    type: "planetFitness",
    name: "Planet Fitness",
    detail: "North Belt Line Road, Irving",
    latitude: 32.8559,
    longitude: -96.9924,
  },
  {
    type: "kroger",
    name: "Kroger",
    detail: "Cedar Springs Road, Dallas",
    latitude: 32.8137,
    longitude: -96.8079,
  },
  {
    type: "kroger",
    name: "Kroger",
    detail: "East Mockingbird Lane, Dallas",
    latitude: 32.8365,
    longitude: -96.7703,
  },
  {
    type: "kroger",
    name: "Kroger",
    detail: "Maple Avenue, Dallas",
    latitude: 32.8182,
    longitude: -96.8244,
  },
  {
    type: "kroger",
    name: "Kroger",
    detail: "Preston Road, Dallas",
    latitude: 32.9855,
    longitude: -96.8048,
  },
  {
    type: "kroger",
    name: "Kroger",
    detail: "North Garland Avenue, Garland",
    latitude: 32.9631,
    longitude: -96.6485,
  },
];

export default function RenterPropertiesList() {
  const { token } = useParams();
  const localFallbackLead = useMemo(
    () => (isLocalFallbackEnabled ? getAnyLeadByToken(token) : null),
    [token]
  );
  const [lead, setLead] = useState(null);
  const [isLoadingLead, setIsLoadingLead] = useState(true);
  const [isLocalFallbackLead, setIsLocalFallbackLead] = useState(false);
  const [existingTourRequests, setExistingTourRequests] = useState([]);
  const [properties, setProperties] = useState([]);

  const [requestedPropertyIds, setRequestedPropertyIds] = useState(
    existingTourRequests.map((request) => request.propertyId)
  );
  const [selectedTourProperty, setSelectedTourProperty] = useState(null);
  const [tourSuccessMessage, setTourSuccessMessage] = useState(
    existingTourRequests.length > 0
      ? `${existingTourRequests.length} tour request${existingTourRequests.length === 1 ? "" : "s"
      } submitted.`
      : ""
  );
  const [tourError, setTourError] = useState("");
  const [isSubmittingTour, setIsSubmittingTour] = useState(false);
  const [hoveredPropertyId, setHoveredPropertyId] = useState("");
  const [mappableRecommendedProperties, setMappableRecommendedProperties] =
    useState([]);
  const loggedRenterLinkOpenRef = useRef(false);
  const [tourForm, setTourForm] = useState({
    preferredDate: "",
    preferredTime: "",
    message: "",
  });

  useEffect(() => {
    let isMounted = true;

    getAllProperties()
      .then((savedProperties) => {
        if (isMounted) setProperties(savedProperties);
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) setProperties([]);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const loadLead = async () => {
      try {
        setIsLoadingLead(true);

        const supabaseLead = await getSupabaseLeadByToken(token);

        if (supabaseLead) {
          setLead(supabaseLead);
          setIsLocalFallbackLead(false);

          if (!loggedRenterLinkOpenRef.current) {
            loggedRenterLinkOpenRef.current = true;
            saveLeadEventInBackground({
              leadId: supabaseLead.id,
              eventType: "recommendation_page_viewed",
              metadata: {
                token,
                viewedAt: new Date().toISOString(),
                pageUrl: window.location.href,
                referrer: document.referrer || "",
                recommendedPropertyIds: supabaseLead.recommendedPropertyIds || [],
                recommendedPropertyCount:
                  supabaseLead.recommendedPropertyIds?.length || 0,
                recommendedFloorPlanCount:
                  supabaseLead.recommendedFloorPlanItems?.length || 0,
              },
            });
          }

          const supabaseTourRequests = await getSupabaseTourRequestsForLead(
            supabaseLead.id
          );

          setExistingTourRequests(supabaseTourRequests);
          setRequestedPropertyIds(
            supabaseTourRequests.map((request) => request.propertyId)
          );

          if (supabaseTourRequests.length > 0) {
            setTourSuccessMessage(
              `${supabaseTourRequests.length} tour request${supabaseTourRequests.length === 1 ? "" : "s"
              } submitted.`
            );
          }

          setIsLoadingLead(false);
          return;
        }
      } catch (error) {
        console.error(error);
      }

      if (localFallbackLead) {
        const localTourRequests = getTourRequestsForLead(localFallbackLead.id);

        setLead(localFallbackLead);
        setIsLocalFallbackLead(true);
        setExistingTourRequests(localTourRequests);
        setRequestedPropertyIds(
          localTourRequests.map((request) => request.propertyId)
        );
      }

      setIsLoadingLead(false);
    };

    loadLead();
  }, [localFallbackLead, token]);

  const recommendedPropertyIds = useMemo(
    () => lead?.recommendedPropertyIds || lead?.recommended_property_ids || EMPTY_ARRAY,
    [lead]
  );
  const recommendedFloorPlanItems = useMemo(
    () => lead?.recommendedFloorPlanItems || lead?.recommended_floor_plan_items || EMPTY_ARRAY,
    [lead]
  );

  const allRecommendedProperties = useMemo(
    () =>
      recommendedPropertyIds
        .map((propertyId) => properties.find((property) => property.id === String(propertyId)))
        .filter(Boolean),
    [properties, recommendedPropertyIds]
  );

  const recommendedProperties = useMemo(
    () =>
      allRecommendedProperties.filter((property) => property.status === "Live"),
    [allRecommendedProperties]
  );
  const preferredLocationContext = useMemo(
    () => buildLocationSearchContext(properties, getLeadPreferredArea(lead)),
    [lead, properties]
  );
  const recommendedFloorPlansByPropertyId = recommendedFloorPlanItems.reduce(
    (itemsByPropertyId, floorPlanItem) => {
      if (!floorPlanItem?.propertyId) return itemsByPropertyId;

      return {
        ...itemsByPropertyId,
        [floorPlanItem.propertyId]: [
          ...(itemsByPropertyId[floorPlanItem.propertyId] || []),
          floorPlanItem,
        ],
      };
    },
    {}
  );

  useEffect(() => {
    let isMounted = true;

    Promise.all(
      recommendedProperties.map(async (property) => {
        const directCoordinates = getPropertyCoordinates(property);

        if (directCoordinates) {
          return {
            ...property,
            ...directCoordinates,
          };
        }

        const geocodedCoordinates =
          (await geocodePropertyAddress(property)) ||
          (await geocodePropertyArea(property));

        if (!geocodedCoordinates) return null;

        return {
          ...property,
          ...geocodedCoordinates,
          mapAccuracy: "geocoded",
        };
      })
    )
      .then((mappedProperties) => {
        if (isMounted) {
          setMappableRecommendedProperties(mappedProperties.filter(Boolean));
        }
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) setMappableRecommendedProperties([]);
      });

    return () => {
      isMounted = false;
    };
  }, [recommendedProperties]);

  const openTourForm = (property) => {
    setSelectedTourProperty(property);
    setTourSuccessMessage("");
    setTourForm({
      preferredDate: "",
      preferredTime: "",
      message: "",
    });

    setTimeout(() => {
      document
        .getElementById("tour-request-form")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };

  const submitTourRequest = async () => {
    if (!selectedTourProperty) return;

    if (
      !tourForm.preferredDate &&
      !tourForm.preferredTime &&
      !tourForm.message.trim()
    ) {
      setTourError("Please add a preferred date, time, or note before submitting.");
      return;
    }

    setTourError("");

    const tourRequest = {
      id: `${lead.id}-${selectedTourProperty.id}-${Date.now()}`,
      leadId: lead.id,
      leadName: lead.name,
      propertyId: selectedTourProperty.id,
      propertyName: selectedTourProperty.name,
      preferredDate: tourForm.preferredDate,
      preferredTime: tourForm.preferredTime,
      message: tourForm.message,
      status: "New",
      eventType: "tour_request",
      createdAt: new Date().toISOString(),
    };

    try {
      setIsSubmittingTour(true);

      if (isLocalFallbackLead) {
        saveTourRequest(tourRequest);
      } else {
        await saveSupabaseTourRequest(tourRequest);
        saveLeadEventInBackground({
          leadId: lead.id,
          eventType: "tour_requested",
          propertyId: selectedTourProperty.id,
          propertyName: selectedTourProperty.name,
          metadata: {
            preferredDate: tourForm.preferredDate,
            preferredTime: tourForm.preferredTime,
            hasMessage: Boolean(tourForm.message.trim()),
            token,
          },
        });
      }

      setExistingTourRequests([tourRequest, ...existingTourRequests]);

      setRequestedPropertyIds((currentIds) => [
        ...new Set([...currentIds, selectedTourProperty.id]),
      ]);

      setTourSuccessMessage(`Tour request sent for ${selectedTourProperty.name}.`);
      setSelectedTourProperty(null);
      setTourForm({
        preferredDate: "",
        preferredTime: "",
        message: "",
      });
    } catch (error) {
      console.error(error);
      setTourError("Could not submit your tour request. Please try again.");
    } finally {
      setIsSubmittingTour(false);
    }
  };

  if (isLoadingLead) {
    return (
      <main className="min-h-screen bg-[#f5f8f1] p-6 text-[#102426]">
        <div className="mx-auto max-w-4xl rounded-3xl border border-[#d7e6df] bg-white p-8 shadow-sm">
          <h1 className="text-3xl font-black text-[#102426]">
            Loading recommendations...
          </h1>

          <p className="mt-2 text-[#526260]">
            Checking your apartment recommendation link.
          </p>
        </div>
      </main>
    );
  }

  if (!lead) {
    return (
      <main className="min-h-screen bg-[#f5f8f1] p-6 text-[#102426]">
        <div className="mx-auto max-w-4xl rounded-3xl border border-[#d7e6df] bg-white p-8 shadow-sm">
          <h1 className="text-3xl font-black text-[#102426]">
            Recommendation list not found
          </h1>

          <p className="mt-2 text-[#526260]">
            This link does not match an active renter recommendation list.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f8f1] p-3 text-[#102426] sm:p-6">
      <div className="mx-auto max-w-6xl">
        <section className="overflow-hidden rounded-2xl bg-[#173f3f] text-white shadow-sm sm:rounded-3xl">
          <div className="grid lg:grid-cols-[1.1fr_.9fr]">
            <div className="p-5 sm:p-6 md:p-8">
              <p className="text-xs font-bold text-[#f2b84b] sm:text-sm">
                Below Market Apartments
              </p>

              <h1 className="mt-2 text-[2rem] font-black leading-[1.08] sm:mt-3 sm:text-4xl md:text-5xl">
                {lead.name}, your apartment matches are ready.
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-5 text-[#d7e6df] sm:mt-4 sm:text-base sm:leading-6">
                Chosen by your locator, with clear fit notes to help you decide what to tour first.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3">
                <HeroMetric
                  icon={BedDouble}
                  label="Bedrooms"
                  value={formatBedroomLabel(lead.bedrooms)}
                />
                <HeroMetric
                  icon={PiggyBank}
                  label="Budget"
                  value={formatRenterBudget(lead.budget)}
                />
                <HeroMetric
                  icon={CalendarDays}
                  label="Move-in"
                  value={formatRenterMoveIn(lead.moveIn)}
                />
              </div>
            </div>

            <img
              src={getPropertyPrimaryImage(recommendedProperties[0])}
              alt={recommendedProperties[0]?.name}
              className="h-48 w-full object-cover sm:h-64 lg:h-full"
            />
          </div>
        </section>

        <section className="mt-6 sm:mt-8">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black leading-tight text-[#102426] sm:text-3xl">
                Recommended Apartments
              </h2>

              <p className="mt-1.5 text-sm leading-5 text-[#526260] sm:mt-2 sm:text-base">
                Showing {recommendedProperties.length} deal-focused options selected by your locator.
              </p>
            </div>

            {mappableRecommendedProperties.length > 0 && (
              <a
                href="#recommendation-map"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#e7f3ee] px-3 py-2 text-xs font-black text-[#173f3f] ring-1 ring-[#a9cfc2] md:hidden"
              >
                <MapPin className="h-3.5 w-3.5" />
                View map
              </a>
            )}
          </div>

          {preferredLocationContext.isLocationQuery && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#e7f3ee] px-3 py-2 text-xs font-bold leading-5 text-[#173f3f] ring-1 ring-[#a9cfc2]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{getLocationInterpretation(preferredLocationContext)}</span>
            </p>
          )}

          {recommendedProperties.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(300px,36vw)] md:items-start lg:grid-cols-[minmax(0,1fr)_minmax(340px,36vw)] xl:grid-cols-[minmax(0,1fr)_minmax(420px,38vw)]">
              <div className="order-1 min-w-0">
                <div className="grid gap-3 sm:gap-4">
                  {recommendedProperties.map((property) => (
                    <RecommendedPropertyCard
                      key={property.id}
                      property={property}
                      recommendedFloorPlans={recommendedFloorPlansByPropertyId[property.id] || []}
                      lead={lead}
                      locationContext={preferredLocationContext}
                      requestedPropertyIds={requestedPropertyIds}
                      selectedTourPropertyId={selectedTourProperty?.id}
                      isHighlighted={hoveredPropertyId === property.id}
                      onHover={setHoveredPropertyId}
                      onRequestTour={openTourForm}
                    />
                  ))}
                </div>
              </div>

              <aside id="recommendation-map" className="order-2 scroll-mt-4 md:sticky md:top-4 md:self-start">
                <RecommendationMapPanel
                  properties={mappableRecommendedProperties}
                  hoveredPropertyId={hoveredPropertyId}
                  onPropertyHover={setHoveredPropertyId}
                />
              </aside>
            </div>
          ) : (
            <div className="mt-6 rounded-3xl border border-dashed border-[#b8d9d0] bg-white p-10 text-center shadow-sm">
              <h3 className="text-2xl font-black text-[#102426]">
                No available properties yet
              </h3>

              <p className="mx-auto mt-2 max-w-xl text-[#526260]">
                {recommendedPropertyIds.length === 0
                  ? "Your locator has not selected recommended apartments for this link yet."
                  : "Your locator selected properties, but they are not marked Live yet."}
              </p>
            </div>
          )}
        </section>


        {selectedTourProperty && (
          <section
            id="tour-request-form"
            className="mt-8 rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm"
          >
            <p className="text-sm font-bold uppercase tracking-wide text-[#1f6f63]">
              Request Tour
            </p>

            <h2 className="mt-2 text-2xl font-black text-[#102426]">
              {selectedTourProperty.name}
            </h2>

            <p className="mt-1 text-sm font-semibold text-[#526260]">
              Add your preferred tour time and any notes for your locator.
            </p>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-bold text-[#173f3f]">
                Preferred date
                <input
                  type="date"
                  value={tourForm.preferredDate}
                  onChange={(event) => {
                    setTourError("");
                    setTourForm({
                      ...tourForm,
                      preferredDate: event.target.value,
                    });
                  }}
                  className="mt-2 w-full rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold outline-none focus:border-[#2d7dd2]"
                />
              </label>

              <label className="text-sm font-bold text-[#173f3f]">
                Preferred time
                <select
                  value={tourForm.preferredTime}
                  onChange={(event) => {
                    setTourError("");
                    setTourForm({
                      ...tourForm,
                      preferredTime: event.target.value,
                    });
                  }}
                  className="mt-2 w-full rounded-2xl border border-[#d7e6df] bg-white px-4 py-3 font-semibold outline-none focus:border-[#2d7dd2]"
                >
                  <option value="">Select a time</option>
                  <option>Morning</option>
                  <option>Afternoon</option>
                  <option>Evening</option>
                </select>
              </label>
            </div>

            <label className="mt-4 block text-sm font-bold text-[#173f3f]">
              Notes for your locator
              <textarea
                value={tourForm.message}
                onChange={(event) =>
                  setTourForm({
                    ...tourForm,
                    message: event.target.value,
                  })
                }
                rows={4}
                placeholder="Example: Saturday morning works best for me."
                className="mt-2 w-full resize-none rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold outline-none focus:border-[#2d7dd2]"
              />
            </label>

            {tourError && (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                {tourError}
              </p>
            )}


            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={submitTourRequest}
                disabled={isSubmittingTour}
                className="rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:bg-[#b8d9d0]"
              >
                {isSubmittingTour ? "Submitting..." : "Submit Tour Request"}
              </button>

              <button
                type="button"
                onClick={() => setSelectedTourProperty(null)}
                className="rounded-2xl bg-[#e7f3ee] px-5 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d7e6df]"
              >
                Cancel
              </button>
            </div>
          </section>
        )}
        {tourSuccessMessage && (
          <div className="mt-6 rounded-2xl border border-[#d7e6df] bg-[#e7f3ee] px-5 py-4 text-sm font-bold text-[#1f6f63]">
            {tourSuccessMessage}
          </div>
        )}

        <section className="mt-6 rounded-2xl border border-[#d7e6df] bg-white p-5 shadow-sm sm:mt-8 sm:rounded-3xl sm:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div>
              <h2 className="text-2xl font-black text-[#102426]">
                Ready to tour?
              </h2>

              <p className="mt-1 text-[#526260]">
                Reply to your locator with the properties you like best.
              </p>
            </div>

            <a
              href={`tel:${LOCATOR_PHONE_NUMBER}`}
              className="rounded-2xl bg-[#173f3f] px-5 py-3 text-center text-sm font-bold text-white hover:bg-[#102426]"
            >
              Call Locator
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}

function HeroMetric({ icon: Icon, label, value }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/10 p-2.5 ring-1 ring-white/10 sm:rounded-2xl sm:p-4">
      <Icon className="h-4 w-4 text-[#f2b84b] sm:h-5 sm:w-5" />
      <p className="mt-2 truncate text-[9px] font-bold uppercase text-[#d7e6df] sm:mt-3 sm:text-xs">
        {label}
      </p>
      <p className="mt-1 text-[11px] font-black leading-4 text-white sm:text-base" title={value}>{value}</p>
    </div>
  );
}

function formatRenterBudget(value) {
  const numericValue = Number(String(value || "").replace(/[^\d.]/g, ""));

  if (!Number.isFinite(numericValue) || numericValue <= 0) return value || "Not set";

  return `$${Math.round(numericValue).toLocaleString()}`;
}

function formatRenterMoveIn(value) {
  const rawValue = String(value || "").trim();
  if (!rawValue) return "Not set";

  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(rawValue)
    ? new Date(`${rawValue}T12:00:00`)
    : new Date(rawValue);

  if (Number.isNaN(dateValue.getTime())) return rawValue;

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dateValue);
}

function formatBedroomLabel(value, fallbackName = "") {
  const normalizedValue = String(value ?? "").trim();
  const normalizedFallback = String(fallbackName || "").trim();
  if (
    /studio/i.test(normalizedValue) ||
    normalizedValue === "0" ||
    /studio/i.test(normalizedFallback) ||
    /^s\d*[a-z]?$/i.test(normalizedFallback)
  ) {
    return "Studio";
  }
  if (!normalizedValue) return "Bedrooms not listed";
  if (/\bbd\b/i.test(normalizedValue)) return normalizedValue;

  const bedMatch = normalizedValue.match(/^(\d+(?:\.\d+)?)\s*beds?$/i);
  if (bedMatch) return `${bedMatch[1]} bd`;

  const numberMatch = normalizedValue.match(/^(\d+(?:\.\d+)?)$/);
  if (numberMatch) return `${numberMatch[1]} bd`;

  return normalizedValue;
}

function formatFloorPlanMeta(floorPlanItem) {
  return [
    formatBedroomLabel(floorPlanItem.beds, floorPlanItem.floorPlanName),
    floorPlanItem.baths ? `${floorPlanItem.baths} ba` : "",
    floorPlanItem.sqft ? `${floorPlanItem.sqft} sq ft` : "",
    floorPlanItem.available,
  ]
    .filter(Boolean)
    .join(" • ");
}

function parseFirstCurrencyAmount(value) {
  const amount = parseCurrencyAmounts(value)[0] || 0;

  return Number.isFinite(amount) ? amount : 0;
}

function parseCurrencyAmounts(value) {
  return (String(value || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || [])
    .map(Number)
    .filter((amount) => Number.isFinite(amount) && amount > 0);
}

function formatCurrencyAmount(value) {
  if (!Number.isFinite(value) || value <= 0) return "";
  return `$${Math.round(value).toLocaleString()}`;
}

function formatSelectedPriceRange(items, fields) {
  const amounts = items
    .flatMap((item) => {
      const rawValue = fields.map((field) => item?.[field]).find(Boolean);
      return parseCurrencyAmounts(rawValue);
    })
    .filter((amount) => amount > 0);

  if (amounts.length === 0) return "";

  const minimum = Math.min(...amounts);
  const maximum = Math.max(...amounts);

  return minimum === maximum
    ? formatCurrencyAmount(minimum)
    : `${formatCurrencyAmount(minimum)} - ${formatCurrencyAmount(maximum)}`;
}

function getRecommendationPricing(property, recommendedFloorPlans) {
  if (recommendedFloorPlans.length === 0) {
    const effectiveAmount = parseFirstCurrencyAmount(property.effectiveRent);
    const listedAmount = parseFirstCurrencyAmount(property.rent || property.startingRent);
    const hasRentDiscount = Boolean(
      effectiveAmount && listedAmount && effectiveAmount < listedAmount
    );

    return {
      effective: property.effectiveRent || "Contact",
      listed: property.rent || property.startingRent || "Contact",
      savings: property.savings || "Confirm special",
      hasRentDiscount,
    };
  }

  const effective = formatSelectedPriceRange(recommendedFloorPlans, [
    "effectiveRent",
    "rent",
  ]);
  const listed = formatSelectedPriceRange(recommendedFloorPlans, ["rent"]);
  const savingsAmounts = recommendedFloorPlans
    .map((item) => {
      const effectiveAmount = parseFirstCurrencyAmount(item.effectiveRent || item.rent);
      const listedAmount = parseFirstCurrencyAmount(item.rent);
      return listedAmount > effectiveAmount ? listedAmount - effectiveAmount : 0;
    })
    .filter((amount) => amount > 0);
  const minimumSavings = savingsAmounts.length > 0 ? Math.min(...savingsAmounts) : 0;
  const maximumSavings = savingsAmounts.length > 0 ? Math.max(...savingsAmounts) : 0;
  const savings = minimumSavings === maximumSavings
    ? `${formatCurrencyAmount(minimumSavings)}/mo`
    : `${formatCurrencyAmount(minimumSavings)} - ${formatCurrencyAmount(maximumSavings)}/mo`;

  return {
    effective: effective || "Contact",
    listed: listed || "Contact",
    savings: savingsAmounts.length > 0 ? savings : "No rent discount",
    hasRentDiscount: savingsAmounts.length > 0,
  };
}

function getLeadPreferredArea(lead) {
  const preferenceParts = String(lead?.preference || "")
    .split(" - ")
    .map((part) => part.trim())
    .filter(Boolean);

  return preferenceParts.length >= 3 ? preferenceParts[1] : "";
}

function getBedroomNumber(value) {
  const match = String(value || "").match(/\d+/);
  return match ? Number(match[0]) : null;
}

function buildRecommendationFit(property, recommendedFloorPlans, lead, locationContext) {
  const targetArea = getLeadPreferredArea(lead);
  const targetBeds = getBedroomNumber(lead?.bedrooms);
  const budget = parseFirstCurrencyAmount(lead?.budget);
  const locationMatch = matchPropertyToLocation(property, locationContext);
  const matchingPlans = recommendedFloorPlans.filter(
    (item) => targetBeds === null || getBedroomNumber(item.beds) === targetBeds
  );
  const plansForPrice = matchingPlans.length > 0 ? matchingPlans : recommendedFloorPlans;
  const selectedPrice = parseFirstCurrencyAmount(
    formatSelectedPriceRange(plansForPrice, ["effectiveRent", "rent"])
  );
  const propertyStartingPrice = parseFirstCurrencyAmount(
    property.effectiveRent || property.rent || property.startingRent
  );
  const comparisonPrice = selectedPrice || propertyStartingPrice;
  const hasExactBedroomPlan = targetBeds !== null && matchingPlans.length > 0;
  const isWithinBudget = Boolean(budget && comparisonPrice && comparisonPrice <= budget);

  if (hasExactBedroomPlan && isWithinBudget && locationMatch.matches) {
    return {
      label: "Strong match",
      detail: `${formatBedroomLabel(lead.bedrooms)} layout selected, within ${formatRenterBudget(lead.budget)}. ${locationMatch.reason}.`,
      tone: "strong",
    };
  }

  if (hasExactBedroomPlan && isWithinBudget) {
    return {
      label: "Alternative area",
      detail: `${formatBedroomLabel(lead.bedrooms)} layout selected within ${formatRenterBudget(lead.budget)}; location differs from ${targetArea || "your preferred area"}.`,
      tone: "alternative",
    };
  }

  if (recommendedFloorPlans.length > 0 && !hasExactBedroomPlan) {
    return {
      label: "Bedroom fit to confirm",
      detail: `Selected layouts do not confirm a ${formatBedroomLabel(lead.bedrooms)} option yet.`,
      tone: "confirm",
    };
  }

  if (comparisonPrice && budget && comparisonPrice > budget) {
    return {
      label: "Above starting budget",
      detail: `Pricing starts above ${formatRenterBudget(lead.budget)}; keep this only as a stretch option.`,
      tone: "confirm",
    };
  }

  return {
    label: locationMatch.matches ? "Preferred-area option" : "Fit to confirm",
    detail: locationMatch.matches
      ? `${formatBedroomLabel(lead.bedrooms)} pricing and availability still need confirmation.`
      : `${locationMatch.reason}. Confirm this location works before touring.`,
    tone: locationMatch.matches ? "strong" : "alternative",
  };
}

function RecommendedPropertyCard({
  property,
  recommendedFloorPlans = [],
  lead,
  locationContext,
  requestedPropertyIds,
  selectedTourPropertyId,
  isHighlighted = false,
  onHover,
  onRequestTour,
}) {
  const isTourRequested = requestedPropertyIds.includes(property.id);
  const isTourSelected = selectedTourPropertyId === property.id;
  const primaryImage = getPropertyPrimaryImage(property);
  const addressLabel = getPropertyAddressLabel(property);
  const pricing = getRecommendationPricing(property, recommendedFloorPlans);
  const fit = buildRecommendationFit(property, recommendedFloorPlans, lead, locationContext);
  const fitStyles = {
    strong: "border-[#1f6f63] bg-[#edf7f2] text-[#173f3f]",
    alternative: "border-[#d49a24] bg-[#fff9ea] text-[#8a5b0a]",
    confirm: "border-[#78908a] bg-[#f7faf7] text-[#526260]",
  };

  return (
    <article
      id={`recommendation-${property.id}`}
      onMouseEnter={() => onHover?.(property.id)}
      onMouseLeave={() => onHover?.("")}
      onFocus={() => onHover?.(property.id)}
      onBlur={() => onHover?.("")}
      className={`group overflow-hidden rounded-2xl border bg-white shadow-[0_14px_35px_rgba(16,36,38,0.08)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_20px_45px_rgba(16,36,38,0.13)] sm:rounded-3xl ${
        isHighlighted
          ? "border-[#f2b84b] ring-2 ring-[#f2b84b]"
          : "border-[#d7e6df]"
      }`}
    >
      <div className="grid min-h-[300px] md:grid-cols-[minmax(240px,40%)_minmax(0,1fr)] md:items-stretch">
        <div
          className="relative h-52 overflow-hidden sm:h-64 md:h-full md:min-h-[340px]"
          role="img"
          aria-label={property.name}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center transition duration-500 group-hover:scale-[1.025]"
            style={{ backgroundImage: `url(${primaryImage})` }}
          />

          <div className="absolute inset-0 bg-gradient-to-t from-[#102426]/80 via-transparent to-[#102426]/10" />

          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[#f2b84b]">
              <Sparkles className="h-3.5 w-3.5" />
              Locator recommendation
            </p>
            <p className="mt-1.5 line-clamp-2 text-sm font-bold leading-5 text-white/90">
              Selected for a closer look before you schedule a tour.
            </p>
          </div>

          {property.belowMarketPercent && (
            <span className="absolute left-3 top-3 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-black text-[#1f6f63] shadow-sm ring-1 ring-white/70">
              {property.belowMarketPercent} value
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col p-4 sm:p-5 md:p-6">
          <div className="min-w-0">
            <h3 className="truncate text-xl font-black leading-tight text-[#102426] sm:text-2xl">
              {property.name}
            </h3>
            <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold leading-5 text-[#526260] sm:text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1f6f63]" />
              <span className="line-clamp-2 md:truncate">
                {addressLabel || property.area || "Dallas area"}
              </span>
            </p>

            <div className="mt-3 flex items-center gap-2 border-y border-[#f2d08a] bg-[#fffaf0] px-3 py-2.5 text-[#8a5b0a]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <p className="min-w-0 truncate text-xs font-black sm:text-sm">
                {property.special || "Ask about current specials"}
              </p>
            </div>

            <div className={`mt-3 flex items-start gap-2.5 border-l-4 px-3 py-2.5 ${fitStyles[fit.tone]}`}>
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.12em]">
                  Locator insight · {fit.label}
                </p>
                <p className="mt-1 text-xs font-bold leading-4 text-[#334b49]">
                  {fit.detail}
                </p>
              </div>
            </div>
          </div>

          {pricing.hasRentDiscount ? (
            <div className="mt-4 grid grid-cols-[minmax(0,1.25fr)_minmax(0,.9fr)_minmax(0,.9fr)] overflow-hidden rounded-xl bg-[#173f3f] shadow-sm ring-1 ring-[#102426]/10">
              <PremiumDealStat label="After special" value={pricing.effective} emphasis />
              <PremiumDealStat label="Listed rent" value={pricing.listed} />
              <PremiumDealStat label="You save" value={pricing.savings} />
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded-xl bg-[#173f3f] shadow-sm ring-1 ring-[#102426]/10">
              <PremiumDealStat label="Listed rent" value={pricing.listed} emphasis />
            </div>
          )}

          {recommendedFloorPlans.length > 0 && (
            <div className="mt-4 rounded-2xl bg-[#f5f8f1] p-3 ring-1 ring-[#d7e6df]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-black text-[#1f6f63]">
                    Locator floor plan picks
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#526260]">
                    Specific layouts highlighted for this recommendation.
                  </p>
                </div>

                <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-black text-[#526260] ring-1 ring-[#d7e6df]">
                  {recommendedFloorPlans.length} {recommendedFloorPlans.length === 1 ? "plan" : "plans"}
                </span>
              </div>

              <div className="mt-3 grid gap-2 lg:grid-cols-2">
                {recommendedFloorPlans.slice(0, 4).map((floorPlanItem) => (
                  <div
                    key={`${floorPlanItem.propertyId}-${floorPlanItem.floorPlanId}`}
                    className="min-w-0 rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-[#d7e6df]"
                  >
                    <div className="flex min-w-0 gap-3">
                      <img
                        src={getFloorPlanCardImage(floorPlanItem, primaryImage)}
                        alt={`${floorPlanItem.floorPlanName} floor plan`}
                        loading="lazy"
                        decoding="async"
                        className="h-14 w-16 shrink-0 rounded-lg bg-[#f5f8f1] object-cover"
                      />

                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-[#102426]">
                          {floorPlanItem.floorPlanName}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-[#526260]">
                          {formatFloorPlanMeta(floorPlanItem)}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-black text-[#8a5b0a]">
                          {floorPlanItem.effectiveRent || floorPlanItem.rent || "Contact for pricing"}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
            <Link
              to={`/properties/${property.id}`}
              className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#b8d9d0] bg-white px-3 py-2.5 text-xs font-black !text-[#173f3f] transition hover:border-[#173f3f] hover:bg-[#f5f8f1] hover:!text-[#102426] sm:gap-2 sm:px-4 sm:py-3 sm:text-sm"
            >
              <Building2 className="h-4 w-4" />
              View Property
              <ArrowUpRight className="hidden h-3.5 w-3.5 sm:block" />
            </Link>

            <button
              onClick={() => onRequestTour(property)}
              disabled={isTourRequested}
              className={`inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-black transition sm:px-4 sm:py-3 sm:text-sm ${
                isTourRequested
                  ? "bg-[#d8efe6] text-[#1f6f63]"
                  : isTourSelected
                    ? "bg-[#173f3f] !text-white"
                    : "bg-[#f2b84b] text-[#102426] shadow-sm hover:bg-[#dca33c]"
              }`}
            >
              <CalendarCheck className="h-4 w-4 shrink-0" />
              {isTourRequested
                ? "Tour Requested"
                : isTourSelected
                  ? "Selected"
                  : "Request Tour"}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function RecommendationMapPanel({
  properties,
  hoveredPropertyId,
  onPropertyHover,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const [mapboxGl, setMapboxGl] = useState(null);
  const [mapError, setMapError] = useState("");
  const [nearbyPlaces, setNearbyPlaces] = useState([]);

  useEffect(() => {
    let isMounted = true;
    const localNearbyPlaces = resolveLocalNearbyPlacesForRecommendations(properties);

    setNearbyPlaces(localNearbyPlaces);

    resolveNearbyPlacesForRecommendations(properties)
      .then((resolvedNearbyPlaces) => {
        if (isMounted) {
          setNearbyPlaces(resolvedNearbyPlaces.length > 0 ? resolvedNearbyPlaces : localNearbyPlaces);
        }
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) setNearbyPlaces(localNearbyPlaces);
      });

    return () => {
      isMounted = false;
    };
  }, [properties]);

  useEffect(() => {
    if (!MAPBOX_TOKEN) {
      setMapError("Map is unavailable right now.");
      return undefined;
    }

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
          setMapError("Could not load the recommendation map.");
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!mapboxGl || !mapContainerRef.current || mapRef.current) return;

    mapRef.current = new mapboxGl.Map({
      container: mapContainerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: DALLAS_CENTER,
      zoom: 10.5,
      attributionControl: false,
    });

    mapRef.current.addControl(
      new mapboxGl.NavigationControl({ showCompass: false }),
      "bottom-right"
    );

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [mapboxGl]);

  useEffect(() => {
    if (!mapboxGl || !mapRef.current) return;

    const map = mapRef.current;
    const bounds = new mapboxGl.LngLatBounds();

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    properties.forEach((property) => {
      const markerElement = createRecommendationMapPinElement(property);

      markerElement.addEventListener("mouseenter", () => {
        onPropertyHover?.(property.id);
      });
      markerElement.addEventListener("mouseleave", () => {
        onPropertyHover?.("");
      });
      markerElement.addEventListener("click", () => {
        onPropertyHover?.(property.id);
        document
          .getElementById(`recommendation-${property.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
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

    nearbyPlaces.forEach((place) => {
      const marker = new mapboxGl.Marker({
        element: createNearbyMapMarker(place),
        anchor: "bottom",
      })
        .setLngLat([place.longitude, place.latitude])
        .addTo(map);

      markersRef.current.push(marker);
      bounds.extend([place.longitude, place.latitude]);
    });

    if (properties.length + nearbyPlaces.length > 1) {
      map.fitBounds(bounds, {
        padding: window.innerWidth < 640 ? 48 : 70,
        maxZoom: 12.8,
        duration: 500,
      });
    } else if (properties.length === 1) {
      map.flyTo({
        center: [properties[0].longitude, properties[0].latitude],
        zoom: 13,
        duration: 500,
      });
    }
  }, [mapboxGl, nearbyPlaces, onPropertyHover, properties]);

  useEffect(() => {
    markersRef.current.forEach((marker) => {
      const markerElement = marker.getElement?.();
      if (!markerElement) return;

      setRecommendationMapPinHighlight(
        markerElement,
        markerElement.dataset.propertyId === hoveredPropertyId
      );
    });
  }, [hoveredPropertyId]);

  return (
    <div className="overflow-hidden rounded-xl border border-[#d7e6df] bg-white shadow-sm md:flex md:h-[calc(100vh-2rem)] md:max-h-[680px] md:flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[#d7e6df] px-4 py-3 md:shrink-0">
        <div>
          <p className="text-sm font-black text-[#102426]">Map view</p>
          <p className="text-xs font-bold text-[#526260]">
            Tap a pin to jump to that recommendation.
          </p>
        </div>

        <span className="rounded-full bg-[#e7f3ee] px-3 py-1 text-xs font-black text-[#1f6f63]">
          {properties.length} {properties.length === 1 ? "pin" : "pins"}
        </span>
      </div>

      <div className="relative overflow-hidden md:min-h-0 md:flex-1">
        {mapError ? (
          <div className="flex h-[340px] items-center justify-center bg-[#f5f8f1] p-6 text-center text-sm font-bold text-[#526260] sm:h-[420px] md:h-full">
            {mapError}
          </div>
        ) : (
          <div
            ref={mapContainerRef}
            className="h-[340px] w-full bg-[#dcebe4] sm:h-[420px] md:h-full"
          />
        )}
      </div>

      <div className="grid max-h-32 grid-cols-1 gap-2 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-[#d7e6df] bg-white p-3 sm:grid-cols-2 md:max-h-28 md:shrink-0 xl:grid-cols-3">
        <MapLegendItem
          color="bg-[#f2b84b]"
          label="Apartments"
          logo="BMA"
          logoTextClassName="text-[#102426]"
        />

        {NEARBY_PLACE_TYPES.map((placeType) => (
          <MapLegendItem
            key={placeType.type}
            color={placeType.color}
            label={placeType.label}
            logo={placeType.logo}
            logoUrl={placeType.logoUrl}
            distance={getNearbyLegendDistance(nearbyPlaces, placeType.type)}
          />
        ))}
      </div>
    </div>
  );
}

function PremiumDealStat({ label, value, emphasis = false }) {
  return (
    <div className={`min-w-0 px-2.5 py-3 sm:px-4 sm:py-3.5 ${emphasis ? "bg-[#102f30]" : "border-l border-white/15"}`}>
      <p
        className={`truncate text-[8px] font-black uppercase tracking-[0.08em] sm:text-[10px] ${emphasis ? "text-[#f2b84b]" : "text-white/60"}`}
        title={label}
      >
        {label}
      </p>
      <p
        className={`mt-1 whitespace-nowrap font-black leading-tight ${emphasis ? "text-[clamp(13px,3.4vw,20px)] text-white sm:text-xl" : "text-[clamp(10px,2.6vw,15px)] text-white/95 sm:text-sm"}`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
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
    cacheKey: `bma-recommendation-mapbox-geocode:${addressLabel.toLowerCase()}`,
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
    cacheKey: `bma-recommendation-mapbox-area-geocode:${areaLabel.toLowerCase()}`,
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
  if (!cacheKey) return null;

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
    console.warn("Could not cache recommendation map coordinates.", error);
  }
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

function createRecommendationMapPinElement(property) {
  const markerElement = document.createElement("button");
  markerElement.type = "button";
  markerElement.dataset.propertyId = property.id;
  markerElement.className =
    "group relative flex -translate-y-1 flex-col items-center focus:outline-none";
  markerElement.title = property.name;
  markerElement.setAttribute("aria-label", `${property.name} map pin. Preview recommendation.`);
  markerElement.innerHTML = `
    ${getMapMarkerTooltipHtml(property.name, [
      getPropertyAddressLabel(property) || property.area || "Recommended apartment",
      property.special || "",
    ])}
    <span
      data-recommendation-map-pin-dot="true"
      class="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#f2b84b] text-[10px] font-black text-[#102426] shadow-lg ring-1 ring-[#8a5b0a]/25 transition group-hover:scale-110 group-focus:scale-110"
    >BMA</span>
    <span class="-mt-1.5 h-3 w-3 rotate-45 border-b-2 border-r-2 border-white bg-[#f2b84b] shadow-sm"></span>
  `;

  return markerElement;
}

function createNearbyMapMarker(place) {
  const markerElement = document.createElement("div");
  const label = getCleanNearbyPlaceLabel(place);
  const safeLogoUrl = escapeMapAttribute(place.logoUrl);
  const fallbackLogo = escapeMapText(place.logo || label.slice(0, 2).toUpperCase());
  const isPlanetFitness = place.type === "planetFitness";
  const fallbackLogoClasses = isPlanetFitness
    ? "bg-[#3b1f68] text-[10px] text-[#ffde17] ring-[#ffde17]"
    : "bg-white text-[8px] text-[#102426] ring-[#d7e6df]";
  const pointerClasses = isPlanetFitness
    ? "bg-[#3b1f68] ring-[#ffde17]"
    : "bg-white ring-white";
  const logoImageMarkup = safeLogoUrl
    ? `<img src="${safeLogoUrl}" alt="" loading="lazy" class="absolute inset-0 h-full w-full rounded-full bg-white object-contain p-0.5" onerror="this.style.display='none'" />`
    : "";

  markerElement.className = "group relative flex flex-col items-center outline-none";
  markerElement.title = `${label} - ${place.distanceMiles.toFixed(1)} miles away`;
  markerElement.tabIndex = 0;
  markerElement.setAttribute("role", "button");
  markerElement.setAttribute("aria-label", markerElement.title);
  markerElement.innerHTML = `
    ${getMapMarkerTooltipHtml(label, [
      place.detail,
      `${place.distanceMiles.toFixed(1)} miles from ${place.closestPropertyName || "a recommended property"}`,
    ])}
    <div class="relative h-7 w-7 overflow-hidden rounded-full bg-white shadow-md ring-2 ring-white">
      <span class="flex h-full w-full items-center justify-center rounded-full font-black ring-1 ${fallbackLogoClasses}">${fallbackLogo}</span>
      ${logoImageMarkup}
    </div>
    <div class="-mt-1 h-2.5 w-2.5 rotate-45 rounded-[2px] shadow-sm ring-1 ${pointerClasses}"></div>
  `;

  return markerElement;
}

function setRecommendationMapPinHighlight(markerElement, isHighlighted) {
  const pinDotElement = markerElement.querySelector("[data-recommendation-map-pin-dot='true']");
  if (!pinDotElement) return;

  pinDotElement.classList.toggle("scale-110", isHighlighted);
  pinDotElement.classList.toggle("ring-4", isHighlighted);
}

function MapLegendItem({
  color,
  label,
  logo,
  logoUrl,
  logoTextClassName = "text-white",
  distance,
}) {
  return (
    <div className="grid min-h-11 w-full min-w-0 max-w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl bg-[#fbfdfb] px-3 py-2 text-xs font-black text-[#102426] ring-1 ring-[#d7e6df]">
      <span
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full px-1.5 text-[9px] font-black leading-none shadow-sm ring-1 ring-white ${color} ${logoTextClassName}`}
      >
        <span>{logo}</span>
        {logoUrl && (
          <img
            src={logoUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full rounded-full bg-white object-contain p-1"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        )}
      </span>
      <span className="min-w-0 whitespace-normal text-xs font-black leading-4 text-[#102426]">
        {label}
      </span>
      {distance && (
        <span className="shrink-0 whitespace-nowrap rounded-lg bg-white px-2 py-1 text-[10px] font-black leading-none text-[#526260] ring-1 ring-[#edf4ef]">
          {distance}
        </span>
      )}
    </div>
  );
}

async function resolveNearbyPlacesForRecommendations(properties) {
  const mappedProperties = properties.filter(
    (property) =>
      Number.isFinite(property?.latitude) && Number.isFinite(property?.longitude)
  );

  if (mappedProperties.length === 0) return [];

  const nearbyPlacesByStore = new Map();

  for (const property of mappedProperties) {
    for (const placeType of NEARBY_PLACE_TYPES) {
      const nearbyPlace =
        (await fetchClosestMapboxPlace(property, placeType)) ||
        getLocalClosestNearbyPlace(property, placeType);

      addNearbyPlaceToMap(nearbyPlacesByStore, nearbyPlace);
    }
  }

  return sortNearbyPlaces([...nearbyPlacesByStore.values()]);
}

function resolveLocalNearbyPlacesForRecommendations(properties) {
  const mappedProperties = properties.filter(
    (property) =>
      Number.isFinite(property?.latitude) && Number.isFinite(property?.longitude)
  );

  if (mappedProperties.length === 0) return [];

  const nearbyPlacesByStore = new Map();

  mappedProperties.forEach((property) => {
    NEARBY_PLACE_TYPES.forEach((placeType) => {
      addNearbyPlaceToMap(
        nearbyPlacesByStore,
        getLocalClosestNearbyPlace(property, placeType)
      );
    });
  });

  return sortNearbyPlaces([...nearbyPlacesByStore.values()]);
}

function getLocalClosestNearbyPlace(property, placeType) {
  return getClosestNearbyPlace(
    NEARBY_PLACE_CATALOG.filter((place) => place.type === placeType.type).map(
      (place) => ({
        ...placeType,
        ...place,
        closestPropertyId: property.id,
        closestPropertyName: property.name,
        distanceMiles: getDistanceInMiles(property, place),
        source: "local",
      })
    )
  );
}

function addNearbyPlaceToMap(nearbyPlacesByStore, nearbyPlace) {
  if (!nearbyPlace || nearbyPlace.distanceMiles > NEARBY_PLACE_RADIUS_MILES) {
    return;
  }

  const storeKey = [
    nearbyPlace.type,
    nearbyPlace.name,
    nearbyPlace.detail,
    Number(nearbyPlace.latitude).toFixed(5),
    Number(nearbyPlace.longitude).toFixed(5),
  ].join(":");
  const savedPlace = nearbyPlacesByStore.get(storeKey);

  if (!savedPlace || nearbyPlace.distanceMiles < savedPlace.distanceMiles) {
    nearbyPlacesByStore.set(storeKey, nearbyPlace);
  }
}

function sortNearbyPlaces(nearbyPlaces) {
  return nearbyPlaces.sort((firstPlace, secondPlace) => {
    if (firstPlace.type !== secondPlace.type) {
      return firstPlace.type.localeCompare(secondPlace.type);
    }

    return firstPlace.distanceMiles - secondPlace.distanceMiles;
  });
}

async function fetchClosestMapboxPlace(property, placeType) {
  if (!MAPBOX_TOKEN) return null;

  const cacheKey = [
    "bma-recommendation-nearby-place",
    property.id,
    placeType.type,
    Number(property.latitude).toFixed(5),
    Number(property.longitude).toFixed(5),
  ].join(":");
  const cachedPlace = getCachedNearbyPlace(cacheKey);
  if (cachedPlace) return cachedPlace;

  const searchUrl = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(placeType.label)}.json`
  );
  searchUrl.searchParams.set("access_token", MAPBOX_TOKEN);
  searchUrl.searchParams.set("country", "US");
  searchUrl.searchParams.set("limit", "1");
  searchUrl.searchParams.set("proximity", `${property.longitude},${property.latitude}`);
  searchUrl.searchParams.set("types", "poi");

  const response = await fetch(searchUrl);
  if (!response.ok) return null;

  const searchResult = await response.json();
  const firstFeature = searchResult.features?.[0];
  const [longitude, latitude] = firstFeature?.center || [];

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const nearbyPlace = {
    ...placeType,
    name: firstFeature.text || placeType.label,
    detail: firstFeature.place_name || firstFeature.properties?.address || "Nearby location",
    latitude,
    longitude,
    closestPropertyId: property.id,
    closestPropertyName: property.name,
    distanceMiles: getDistanceInMiles(property, { latitude, longitude }),
    source: "mapbox",
  };

  setCachedNearbyPlace(cacheKey, nearbyPlace);

  return nearbyPlace;
}

function getCachedNearbyPlace(cacheKey) {
  try {
    const cachedValue = localStorage.getItem(cacheKey);
    if (!cachedValue) return null;

    const nearbyPlace = JSON.parse(cachedValue);
    const latitude = Number(nearbyPlace.latitude);
    const longitude = Number(nearbyPlace.longitude);
    const distanceMiles = Number(nearbyPlace.distanceMiles);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(distanceMiles)
    ) {
      return null;
    }

    return {
      ...nearbyPlace,
      latitude,
      longitude,
      distanceMiles,
    };
  } catch {
    return null;
  }
}

function setCachedNearbyPlace(cacheKey, nearbyPlace) {
  try {
    localStorage.setItem(cacheKey, JSON.stringify(nearbyPlace));
  } catch (error) {
    console.warn("Could not cache nearby recommendation place.", error);
  }
}

function getClosestNearbyPlace(places) {
  if (places.length === 0) return null;

  return [...places].sort(
    (firstPlace, secondPlace) => firstPlace.distanceMiles - secondPlace.distanceMiles
  )[0];
}

function getNearbyLegendDistance(nearbyPlaces, type) {
  const matchedPlaces = nearbyPlaces.filter((place) => place.type === type);

  if (matchedPlaces.length > 1) return `${matchedPlaces.length} pins`;

  const [matchedPlace] = matchedPlaces;

  if (!matchedPlace || !Number.isFinite(matchedPlace.distanceMiles)) return "";

  return `${matchedPlace.distanceMiles.toFixed(1)} mi`;
}

function getCleanNearbyPlaceLabel(place) {
  return place?.label || place?.name || "Nearby place";
}

function getDistanceInMiles(firstPoint, secondPoint) {
  const earthRadiusMiles = 3958.8;
  const firstLatitude = degreesToRadians(firstPoint.latitude);
  const secondLatitude = degreesToRadians(secondPoint.latitude);
  const latitudeDistance = degreesToRadians(secondPoint.latitude - firstPoint.latitude);
  const longitudeDistance = degreesToRadians(secondPoint.longitude - firstPoint.longitude);
  const haversine =
    Math.sin(latitudeDistance / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDistance / 2) ** 2;

  return 2 * earthRadiusMiles * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function degreesToRadians(degrees) {
  return degrees * (Math.PI / 180);
}

function getMapMarkerTooltipHtml(title, details = []) {
  const detailRows = details.filter(Boolean);

  return `
    <div data-map-marker-tooltip="true" class="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-64 -translate-x-1/2 rounded-2xl bg-white p-3 text-left text-xs leading-5 text-[#526260] shadow-xl ring-1 ring-[#d7e6df] group-hover:block group-focus:block">
      <p class="text-sm font-black text-[#102426]">${escapeMapText(title)}</p>
      ${detailRows
        .map((detail) => `<p class="mt-1 font-semibold">${escapeMapText(detail)}</p>`)
        .join("")}
    </div>
  `;
}

function escapeMapText(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeMapAttribute(value) {
  return escapeMapText(value).replace(/'/g, "&#39;");
}
