import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Star,
} from "lucide-react";
import { getAnyLeadById, updateLocalLead } from "../data/leadStorage";
import { getAllProperties } from "../data/propertyStorage";
import {
  getFloorPlanCardImage,
  getPropertyPrimaryImage,
} from "../data/propertySearchData";
import {
  getCompareFloorPlanItemKey,
  getCompareFloorPlanItems,
} from "../data/renterPreferenceStorage";
import {
  getSupabaseLeadById,
  updateSupabaseLeadRecommendations,
} from "../data/supabaseLeadStorage";
import { isLocalFallbackEnabled } from "../data/supabaseClient";
import {
  buildLocationSearchContext,
  getLocationInterpretation,
  matchPropertyToLocation,
} from "../utils/locationMatching";
import { formatRent } from "../utils/displayFormatters";


export default function SendPropertiesPage() {
  const { leadId } = useParams();
  const initialLead = isLocalFallbackEnabled ? getAnyLeadById(leadId) : null;
  const [lead, setLead] = useState(initialLead);
  const [isLoadingLead, setIsLoadingLead] = useState(!initialLead);

  const [isSavingSelections, setIsSavingSelections] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [propertySearch, setPropertySearch] = useState("");
  const [resultView, setResultView] = useState("all");
  const [sortMode, setSortMode] = useState("match");
  const [matchOverrides, setMatchOverrides] = useState({
    area: null,
    bedrooms: null,
    budget: null,
  });
  const [properties, setProperties] = useState([]);
  const [propertyLoadError, setPropertyLoadError] = useState("");
  const [comparedFloorPlanItems] = useState(() => getCompareFloorPlanItems());
  const [selectedFloorPlanItems, setSelectedFloorPlanItems] = useState(
    lead?.recommendedFloorPlanItems || []
  );
  const [smsPin, setSmsPin] = useState(() =>
    sessionStorage.getItem("bmaSmsSendPin") || ""
  );
  const [smsMessage, setSmsMessage] = useState("");
  const [isSmsMessageEdited, setIsSmsMessageEdited] = useState(false);
  const [smsStatusMessage, setSmsStatusMessage] = useState("");
  const [smsError, setSmsError] = useState("");
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [isEmailMessageEdited, setIsEmailMessageEdited] = useState(false);
  const [emailStatusMessage, setEmailStatusMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const recommendedPropertyIds = lead?.recommendedPropertyIds || [];
  const hasSmsConsent = Boolean(lead?.smsConsent);
  const smsConsentWarning =
    "This lead did not opt in to SMS. Use email or call unless the renter opts into texts later.";

  const recommendedProperties = recommendedPropertyIds
    .map((propertyId) =>
      properties.find((property) => property.id === propertyId)
    )
    .filter(Boolean);

  const isLocalLead = Boolean(initialLead);
  const defaultSelectedPropertyIds =
    recommendedProperties.length > 0
      ? recommendedProperties.map((property) => property.id)
      : lead?.sourcePropertyId
        ? [lead.sourcePropertyId]
        : [];

  const [selectedPropertyIds, setSelectedPropertyIds] = useState(
    defaultSelectedPropertyIds
  );

  useEffect(() => {
    let isMounted = true;

    getAllProperties()
      .then((savedProperties) => {
        if (!isMounted) return;
        setProperties(savedProperties);
        setPropertyLoadError("");
      })
      .catch((error) => {
        console.error(error);
        if (isMounted) setPropertyLoadError("Could not load properties from Supabase.");
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const loadSupabaseLead = async () => {
      if (initialLead) return;

      try {
        setIsLoadingLead(true);
        const supabaseLead = await getSupabaseLeadById(leadId);
        setLead(supabaseLead);
        setSelectedPropertyIds(
          supabaseLead.recommendedPropertyIds?.length > 0
            ? supabaseLead.recommendedPropertyIds
            : supabaseLead.sourcePropertyId
              ? [supabaseLead.sourcePropertyId]
              : []
        );
      } catch (error) {
        console.error(error);
      } finally {
        setIsLoadingLead(false);
      }
    };

    loadSupabaseLead();
  }, [leadId, initialLead]);

  useEffect(() => {
    if (!isLocalLead || !lead || selectedPropertyIds.length === 0) return;

    updateLocalLead(lead.id, {
      recommendedPropertyIds: selectedPropertyIds,
      recommendedFloorPlanItems: selectedFloorPlanItems,
      lastTouch: "Just now",
      status: "Recommendation Sent",
    });
  }, [isLocalLead, lead, selectedFloorPlanItems, selectedPropertyIds]);

  const recommendationUrl = lead
    ? `${window.location.origin}/r/${lead.token}`
    : "";

  const selectedProperties = useMemo(() => {
    return properties.filter((property) =>
      selectedPropertyIds.includes(property.id)
    );
  }, [properties, selectedPropertyIds]);
  const selectedFloorPlanKeys = useMemo(
    () => new Set(selectedFloorPlanItems.map((item) => getCompareFloorPlanItemKey(item))),
    [selectedFloorPlanItems]
  );
  const floorPlanOptionsByPropertyId = useMemo(() => {
    const optionsByPropertyId = {};

    selectedProperties.forEach((property) => {
      optionsByPropertyId[property.id] = mergeFloorPlanRecommendationItems([
        ...comparedFloorPlanItems.filter((item) => item.propertyId === property.id),
        ...getPropertyFloorPlanRecommendationItems(property),
      ]);
    });

    return optionsByPropertyId;
  }, [comparedFloorPlanItems, selectedProperties]);
  const defaultSmsMessage = useMemo(() => {
    if (!lead) return "";

    return buildRecommendationText({
      lead,
      recommendationUrl,
      selectedFloorPlanItems,
      selectedProperties,
    });
  }, [lead, recommendationUrl, selectedFloorPlanItems, selectedProperties]);
  const defaultEmailSubject = useMemo(() => {
    if (!lead) return "";

    return `Your apartment recommendations from Below Market Apartments`;
  }, [lead]);
  const defaultEmailMessage = useMemo(() => {
    if (!lead) return "";

    return buildRecommendationEmailMessage({
      lead,
      recommendationUrl,
      selectedFloorPlanItems,
      selectedProperties,
    });
  }, [lead, recommendationUrl, selectedFloorPlanItems, selectedProperties]);

  const displayedSmsMessage = isSmsMessageEdited ? smsMessage : defaultSmsMessage;
  const displayedEmailSubject = emailSubject || defaultEmailSubject;
  const displayedEmailMessage = isEmailMessageEdited ? emailMessage : defaultEmailMessage;

  const normalizedPropertySearch = propertySearch.trim().toLowerCase();
  const renterProfile = useMemo(() => getRenterMatchProfile(lead), [lead]);
  const matchCriteria = useMemo(
    () => ({
      area: matchOverrides.area ?? renterProfile.area,
      bedrooms: matchOverrides.bedrooms ?? renterProfile.bedrooms,
      budget: matchOverrides.budget ?? renterProfile.budget,
      moveIn: renterProfile.moveIn,
    }),
    [matchOverrides, renterProfile]
  );
  const locationMatchContext = useMemo(
    () => buildLocationSearchContext(properties, matchCriteria.area),
    [matchCriteria.area, properties]
  );
  const rankedPropertyResults = useMemo(() => {
    return properties
      .map((property) => ({
        property,
        match: scorePropertyForRenter(property, matchCriteria, locationMatchContext),
      }))
      .sort((left, right) => right.match.score - left.match.score);
  }, [locationMatchContext, matchCriteria, properties]);
  const resultCounts = useMemo(() => {
    return rankedPropertyResults.reduce(
      (counts, result) => {
        counts.all += 1;
        counts[result.match.category] += 1;
        return counts;
      },
      { all: 0, best: 0, alternative: 0, overBudget: 0, verify: 0 }
    );
  }, [rankedPropertyResults]);
  const filteredPropertyResults = useMemo(() => {
    const matchingResults = rankedPropertyResults.filter(({ property, match }) => {
      const searchableFields = [
        property.name,
        property.zipcode,
        property.zip,
        property.city,
        property.state,
        property.address,
        property.area,
        property.managementCompany,
        property.manager,
        property.yearBuilt,
      ];
      const matchesSearch = !normalizedPropertySearch || searchableFields
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedPropertySearch);
      const matchesView = resultView === "all" || match.category === resultView;

      return matchesSearch && matchesView;
    });

    return [...matchingResults].sort((left, right) => {
      if (sortMode === "rent") {
        return (left.match.afterSpecial ?? Number.POSITIVE_INFINITY)
          - (right.match.afterSpecial ?? Number.POSITIVE_INFINITY);
      }
      if (sortMode === "freshness") {
        return left.match.daysSinceVerified - right.match.daysSinceVerified;
      }
      return right.match.score - left.match.score;
    });
  }, [normalizedPropertySearch, rankedPropertyResults, resultView, sortMode]);

  useEffect(() => {
    const syncSelectedFloorPlans = window.setTimeout(() => {
      setSelectedFloorPlanItems(lead?.recommendedFloorPlanItems || []);
    }, 0);

    return () => window.clearTimeout(syncSelectedFloorPlans);
  }, [lead?.id, lead?.recommendedFloorPlanItems]);

  const toggleFloorPlanRecommendation = (floorPlanItem) => {
    const floorPlanKey = getCompareFloorPlanItemKey(floorPlanItem);
    const nextItems = selectedFloorPlanKeys.has(floorPlanKey)
      ? selectedFloorPlanItems.filter(
        (item) => getCompareFloorPlanItemKey(item) !== floorPlanKey
      )
      : [floorPlanItem, ...selectedFloorPlanItems];

    setSelectedFloorPlanItems(nextItems);
    setSaveMessage("");
    setSaveError("");
  };

  const toggleProperty = async (propertyId) => {
    if (!lead) return;

    const nextIds = selectedPropertyIds.includes(propertyId)
      ? selectedPropertyIds.filter((id) => id !== propertyId)
      : [...selectedPropertyIds, propertyId];
    const nextFloorPlanItems = selectedFloorPlanItems.filter((item) =>
      nextIds.includes(item.propertyId)
    );

    const updates = {
      recommendedPropertyIds: nextIds,
      recommendedFloorPlanItems: nextFloorPlanItems,
      lastTouch: "Just now",
      status: nextIds.length > 0 ? "Recommendation Sent" : "New Lead",
    };

    setSelectedPropertyIds(nextIds);
    setSelectedFloorPlanItems(nextFloorPlanItems);
    setSaveMessage("");
    setSaveError("");
    setIsSavingSelections(true);

    try {
      if (isLocalLead) {
        updateLocalLead(lead.id, updates);
      } else {
        await updateSupabaseLeadRecommendations(lead.id, nextIds, nextFloorPlanItems);
      }

      setLead({ ...lead, ...updates });
      setSaveMessage("Recommendations saved.");
    } catch (error) {
      console.error(error);
      setSaveError("Could not save recommendations. Please try again.");
    } finally {
      setTimeout(() => {
        setIsSavingSelections(false);
      }, 400);
    }
  };

  const buildAutomaticShortlist = async () => {
    if (!lead) return;

    const nextIds = getAutomaticShortlist(rankedPropertyResults).map(
      ({ property }) => property.id
    );

    if (nextIds.length === 0) {
      setSaveError("No properties have enough matching data to build a shortlist yet.");
      return;
    }

    const nextFloorPlanItems = selectedFloorPlanItems.filter((item) =>
      nextIds.includes(item.propertyId)
    );
    const updates = {
      recommendedPropertyIds: nextIds,
      recommendedFloorPlanItems: nextFloorPlanItems,
      lastTouch: "Just now",
      status: "Recommendation Sent",
    };

    setSelectedPropertyIds(nextIds);
    setSelectedFloorPlanItems(nextFloorPlanItems);
    setSaveMessage("");
    setSaveError("");
    setIsSavingSelections(true);

    try {
      if (isLocalLead) {
        updateLocalLead(lead.id, updates);
      } else {
        await updateSupabaseLeadRecommendations(lead.id, nextIds, nextFloorPlanItems);
      }

      setLead({ ...lead, ...updates });
      setSaveMessage(`Shortlist built with ${nextIds.length} strong options. Review before sending.`);
    } catch (error) {
      console.error(error);
      setSaveError("Could not save the automatic shortlist. Please try again.");
    } finally {
      setIsSavingSelections(false);
    }
  };

  const saveSelections = async (options = {}) => {
    if (!lead) return false;

    const updates = {
      recommendedPropertyIds: selectedPropertyIds,
      recommendedFloorPlanItems: selectedFloorPlanItems,
      lastTouch: "Just now",
      status: selectedPropertyIds.length > 0 ? "Recommendation Sent" : "New Lead",
    };

    setSaveMessage("");
    setSaveError("");
    setIsSavingSelections(true);

    try {
      if (isLocalLead) {
        updateLocalLead(lead.id, updates);
      } else {
        await updateSupabaseLeadRecommendations(
          lead.id,
          selectedPropertyIds,
          selectedFloorPlanItems
        );
      }

      setLead({ ...lead, ...updates });
      setSaveMessage(
        options.successMessage || "Recommendations saved. You can preview the renter page now."
      );
      return true;
    } catch (error) {
      console.error(error);
      setSaveError("Could not save recommendations. Please try again.");
      return false;
    } finally {
      setIsSavingSelections(false);
    }
  };

  const copyRecommendationLink = async () => {
    if (!recommendationUrl) return;

    const wasSaved = await saveSelections({
      successMessage: "Recommendations saved. Link copied.",
    });

    if (!wasSaved) return;

    await navigator.clipboard.writeText(recommendationUrl);
    alert("Recommendation link copied.");
  };

  const textRecommendationsToRenter = async () => {
    if (!lead) return;

    if (!hasSmsConsent) {
      setSaveError(smsConsentWarning);
      return;
    }

    if (selectedPropertyIds.length === 0) {
      setSaveError("Select at least one property before texting the renter.");
      return;
    }

    const wasSaved = await saveSelections({
      successMessage: "Recommendations saved. Opening your text message now.",
    });

    if (!wasSaved) return;

    window.location.href = getRecommendationSmsHref(
      lead.phone,
      buildRecommendationText({
        lead,
        recommendationUrl,
        selectedFloorPlanItems,
        selectedProperties,
      })
    );
  };

  const sendRecommendationsSms = async () => {
    if (!lead) return;

    if (!hasSmsConsent) {
      setSmsError(smsConsentWarning);
      return;
    }

    if (selectedPropertyIds.length === 0) {
      setSmsError("Select at least one property before sending an SMS.");
      return;
    }

    if (!smsPin.trim()) {
      setSmsError("Enter your SMS send PIN first.");
      return;
    }

    if (!displayedSmsMessage.trim()) {
      setSmsError("Add a message before sending.");
      return;
    }

    setSmsError("");
    setSmsStatusMessage("");

    const wasSaved = await saveSelections({
      successMessage: "Recommendations saved. Sending SMS now.",
    });

    if (!wasSaved) return;

    try {
      setIsSendingSms(true);
      sessionStorage.setItem("bmaSmsSendPin", smsPin.trim());

      const response = await fetch("/api/send-recommendation-sms", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-bma-sms-pin": smsPin.trim(),
        },
        body: JSON.stringify({
          to: lead.phone,
          body: ensureSmsOptOutLine(displayedSmsMessage),
          leadId: lead.id,
          propertyIds: selectedPropertyIds,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not send SMS.");
      }

      setSmsStatusMessage(`SMS sent to ${lead.phone}. Twilio status: ${result.status || "queued"}.`);
    } catch (error) {
      setSmsError(error?.message || "Could not send SMS. Check Twilio setup and try again.");
    } finally {
      setIsSendingSms(false);
    }
  };

  const sendRecommendationsEmail = async () => {
    if (!lead) return;

    if (!lead.email) {
      setEmailError("Add a renter email before sending.");
      return;
    }

    if (selectedPropertyIds.length === 0) {
      setEmailError("Select at least one property before sending an email.");
      return;
    }

    if (!smsPin.trim()) {
      setEmailError("Enter your recommendation send PIN first.");
      return;
    }

    if (!displayedEmailMessage.trim()) {
      setEmailError("Add an email message before sending.");
      return;
    }

    setEmailError("");
    setEmailStatusMessage("");

    const wasSaved = await saveSelections({
      successMessage: "Recommendations saved. Sending email now.",
    });

    if (!wasSaved) return;

    try {
      setIsSendingEmail(true);
      sessionStorage.setItem("bmaSmsSendPin", smsPin.trim());

      const response = await fetch("/api/send-recommendation-email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-bma-send-pin": smsPin.trim(),
        },
        body: JSON.stringify({
          to: lead.email,
          subject: displayedEmailSubject,
          message: displayedEmailMessage,
          leadId: lead.id,
          leadName: lead.name,
          recommendationUrl,
          properties: selectedProperties.map((property) => ({
            id: property.id,
            name: property.name,
            area: property.area || property.city || "",
            special: property.special || "",
            rent: property.rent || property.effectiveRent || "",
          })),
          floorPlanItems: selectedFloorPlanItems,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not send email.");
      }

      setEmailStatusMessage(`Email sent to ${lead.email}.`);
    } catch (error) {
      setEmailError(error?.message || "Could not send email. Check Resend setup and try again.");
    } finally {
      setIsSendingEmail(false);
    }
  };

  if (isLoadingLead) {
    return (
      <div className="rounded-3xl border border-[#d7e6df] bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-black text-[#102426]">Loading lead...</h1>
        <p className="mt-2 text-[#526260]">
          Checking Supabase for this lead.
        </p>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="rounded-3xl border border-[#d7e6df] bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-black text-[#102426]">Lead not found</h1>
        <p className="mt-2 text-[#526260]">
          This lead ID does not match any lead in your current data.
        </p>

        <Link
          to="/admin/leads"
          className="mt-6 inline-block rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
        >
          Back to Leads
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link
        to="/admin/leads"
        className="inline-block rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d7e6df]"
      >
        Back to Leads
      </Link>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <section className="flex min-w-0 flex-col">
          <div className="order-1 rounded-3xl bg-[#173f3f] p-6 text-white shadow-sm">
            <p className="text-sm font-bold text-[#d7e6df]">
              Send Properties
            </p>

            <h1 className="mt-2 text-4xl font-black">
              {lead.name}
            </h1>

            <p className="mt-2 text-[#d7e6df]">
              {lead.preference}
            </p>

            {lead.sourcePropertyName && (
              <p className="mt-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold text-[#e7f3ee]">
                Started from {lead.sourcePropertyName}
              </p>
            )}
          </div>

          <div className="order-3 mt-6 rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
              <div>
                <p className="text-sm font-black uppercase tracking-wide text-[#1f6f63]">
                  Twilio SMS
                </p>
                <h2 className="mt-2 text-2xl font-black text-[#102426]">
                  Send recommendation text
                </h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold text-[#526260]">
                  This sends the selected properties and renter link directly through Twilio.
                  Select at least one property, enter your SMS PIN, then click Send SMS Now.
                </p>
              </div>

              <div className="rounded-2xl bg-[#fff8e6] px-4 py-3 text-sm font-black text-[#8a5b0a] ring-1 ring-[#f2d08a]">
                {selectedPropertyIds.length} selected • {selectedFloorPlanItems.length} floor plans
              </div>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-[220px_1fr]">
              <label className="block text-sm font-bold text-[#173f3f]">
                SMS send PIN
                <input
                  type="password"
                  value={smsPin}
                  onChange={(event) => {
                    setSmsPin(event.target.value);
                    setSmsError("");
                  }}
                  placeholder="Enter PIN"
                  className="mt-2 w-full rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold text-[#102426] outline-none focus:border-[#2d7dd2]"
                />
              </label>

              <label className="block text-sm font-bold text-[#173f3f]">
                Message preview
                <textarea
                  value={displayedSmsMessage}
                  onChange={(event) => {
                    setIsSmsMessageEdited(true);
                    setSmsMessage(event.target.value);
                    setSmsError("");
                  }}
                  rows={4}
                  className="mt-2 w-full resize-none rounded-2xl border border-[#d7e6df] px-4 py-3 text-sm font-semibold leading-6 text-[#102426] outline-none focus:border-[#2d7dd2]"
                />
              </label>
            </div>

            {smsError && (
              <p className="mt-4 rounded-2xl bg-[#fde8df] px-4 py-3 text-sm font-bold text-[#b33818] ring-1 ring-[#f4b39f]">
                {smsError}
              </p>
            )}

            {smsStatusMessage && (
              <p className="mt-4 rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#1f6f63] ring-1 ring-[#d7e6df]">
                {smsStatusMessage}
              </p>
            )}

            {!hasSmsConsent && (
              <p className="mt-4 rounded-2xl bg-[#fff8e6] px-4 py-3 text-sm font-bold text-[#8a5b0a] ring-1 ring-[#f2d08a]">
                {smsConsentWarning}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={sendRecommendationsSms}
                disabled={!hasSmsConsent || isSendingSms || isSavingSelections || selectedPropertyIds.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-6 py-4 text-sm font-black text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:bg-[#b8d9d0]"
              >
                <Send className="h-4 w-4" />
                {isSendingSms ? "Sending SMS..." : "Send SMS Now"}
              </button>

              <button
                type="button"
                onClick={textRecommendationsToRenter}
                disabled={!hasSmsConsent || isSavingSelections || selectedPropertyIds.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#e7f3ee] px-6 py-4 text-sm font-black text-[#173f3f] hover:bg-[#d7e6df] disabled:cursor-not-allowed disabled:bg-[#f5f8f1] disabled:text-[#78908a]"
              >
                <MessageSquare className="h-4 w-4" />
                Open Phone Text App
              </button>
            </div>
          </div>

          <div className="order-4 mt-6 rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
              <div>
                <p className="text-sm font-black uppercase tracking-wide text-[#1f6f63]">
                  Email
                </p>
                <h2 className="mt-2 text-2xl font-black text-[#102426]">
                  Send recommendation email
                </h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold text-[#526260]">
                  Use this for renters who did not opt into SMS or prefer email.
                  It sends the saved recommendation link through Resend.
                </p>
              </div>

              <div className="rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
                {lead.email || "No renter email"}
              </div>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-[220px_1fr]">
              <label className="block text-sm font-bold text-[#173f3f]">
                Send PIN
                <input
                  type="password"
                  value={smsPin}
                  onChange={(event) => {
                    setSmsPin(event.target.value);
                    setEmailError("");
                  }}
                  placeholder="Enter PIN"
                  className="mt-2 w-full rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold text-[#102426] outline-none focus:border-[#2d7dd2]"
                />
              </label>

              <label className="block text-sm font-bold text-[#173f3f]">
                Subject
                <input
                  type="text"
                  value={displayedEmailSubject}
                  onChange={(event) => {
                    setEmailSubject(event.target.value);
                    setEmailError("");
                  }}
                  className="mt-2 w-full rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold text-[#102426] outline-none focus:border-[#2d7dd2]"
                />
              </label>
            </div>

            <label className="mt-4 block text-sm font-bold text-[#173f3f]">
              Email message
              <textarea
                value={displayedEmailMessage}
                onChange={(event) => {
                  setIsEmailMessageEdited(true);
                  setEmailMessage(event.target.value);
                  setEmailError("");
                }}
                rows={6}
                className="mt-2 w-full resize-none rounded-2xl border border-[#d7e6df] px-4 py-3 text-sm font-semibold leading-6 text-[#102426] outline-none focus:border-[#2d7dd2]"
              />
            </label>

            {emailError && (
              <p className="mt-4 rounded-2xl bg-[#fde8df] px-4 py-3 text-sm font-bold text-[#b33818] ring-1 ring-[#f4b39f]">
                {emailError}
              </p>
            )}

            {emailStatusMessage && (
              <p className="mt-4 rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#1f6f63] ring-1 ring-[#d7e6df]">
                {emailStatusMessage}
              </p>
            )}

            <button
              type="button"
              onClick={sendRecommendationsEmail}
              disabled={isSendingEmail || isSavingSelections}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f2b84b] px-6 py-4 text-sm font-black !text-[#102426] hover:bg-[#dca33c] hover:!text-[#102426] disabled:cursor-not-allowed disabled:bg-[#f2d08a] disabled:!text-[#8a5b0a] sm:w-auto"
            >
              <Mail className="h-4 w-4" />
              {isSendingEmail ? "Sending Email..." : "Send Email Now"}
            </button>
          </div>

          <div className="order-2 mt-6 overflow-hidden rounded-3xl border border-[#d7e6df] bg-white shadow-sm">
            <div className="bg-[#173f3f] p-5 text-white sm:p-6">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div>
                  <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#f2b84b]">
                    <Sparkles className="h-4 w-4" />
                    Locator Match Studio
                  </p>
                  <h2 className="mt-2 text-2xl font-black">Rank the strongest options first</h2>
                  <p className="mt-1 max-w-2xl text-sm font-semibold text-white/75">
                    Scores use the renter brief, matching floor plans, pricing, specials, availability, and data freshness.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={buildAutomaticShortlist}
                  disabled={isSavingSelections || rankedPropertyResults.length === 0}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f2b84b] px-4 py-3 text-sm font-black !text-[#102426] hover:bg-[#f9d783] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Star className="h-4 w-4" />
                  Build smart shortlist
                </button>
              </div>
            </div>

            <div className="border-b border-[#d7e6df] bg-[#f5f8f1] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase text-[#1f6f63]">Renter brief</p>
                  <p className="mt-1 text-sm font-semibold text-[#526260]">
                    Adjust these criteria to recalculate every match instantly.
                  </p>
                </div>
                <span className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
                  {selectedPropertyIds.length} properties • {selectedFloorPlanItems.length} floor plans
                </span>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <MatchInput icon={MapPin} label="Preferred area">
                  <input
                    value={matchCriteria.area}
                    onChange={(event) => setMatchOverrides((current) => ({ ...current, area: event.target.value }))}
                    placeholder="Any area"
                    className="w-full bg-transparent text-sm font-black text-[#102426] outline-none"
                  />
                </MatchInput>
                <MatchInput icon={CircleDollarSign} label="Max budget">
                  <input
                    inputMode="numeric"
                    value={matchCriteria.budget}
                    onChange={(event) => setMatchOverrides((current) => ({ ...current, budget: event.target.value }))}
                    placeholder="No maximum"
                    className="w-full bg-transparent text-sm font-black text-[#102426] outline-none"
                  />
                </MatchInput>
                <MatchInput icon={BedDouble} label="Bedrooms">
                  <select
                    value={matchCriteria.bedrooms}
                    onChange={(event) => setMatchOverrides((current) => ({ ...current, bedrooms: event.target.value }))}
                    className="w-full bg-transparent text-sm font-black text-[#102426] outline-none"
                  >
                    <option value="">Any beds</option>
                    <option value="Studio">Studio</option>
                    <option value="1 Bed">1 bedroom</option>
                    <option value="2 Bed">2 bedrooms</option>
                    <option value="3 Bed">3 bedrooms</option>
                    <option value="4 Bed">4 bedrooms</option>
                  </select>
                </MatchInput>
                <MatchInput icon={CalendarDays} label="Move-in">
                  <p className="truncate text-sm font-black text-[#102426]">
                    {matchCriteria.moveIn || "Not provided"}
                  </p>
                </MatchInput>
              </div>
              {matchCriteria.area && (
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold leading-5 text-[#173f3f] ring-1 ring-[#a9cfc2]">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2d7dd2]" />
                  <span>{getLocationInterpretation(locationMatchContext)}</span>
                </p>
              )}
            </div>

            <div className="p-4 sm:p-5">
              {(propertyLoadError || saveError || saveMessage || isSavingSelections) && (
                <div className="mb-4 space-y-2">
                  {propertyLoadError && <StatusNotice tone="error">{propertyLoadError}</StatusNotice>}
                  {saveError && <StatusNotice tone="error">{saveError}</StatusNotice>}
                  {saveMessage && <StatusNotice tone="success">{saveMessage}</StatusNotice>}
                  {isSavingSelections && <StatusNotice>Saving recommendations...</StatusNotice>}
                </div>
              )}

              <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto]">
                <label className="relative block min-w-0">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526260]" />
                  <input
                    type="search"
                    value={propertySearch}
                    onChange={(event) => setPropertySearch(event.target.value)}
                    placeholder="Search property, area, ZIP, or manager"
                    className="h-11 w-full rounded-xl border border-[#d7e6df] bg-white pl-10 pr-3 text-sm font-bold text-[#102426] outline-none focus:border-[#2d7dd2]"
                  />
                </label>
                <select
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value)}
                  className="h-11 rounded-xl border border-[#d7e6df] bg-white px-3 text-sm font-black text-[#102426] outline-none focus:border-[#2d7dd2]"
                >
                  <option value="match">Sort: best match</option>
                  <option value="rent">Sort: lowest rent</option>
                  <option value="freshness">Sort: recently verified</option>
                </select>
              </div>

              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {[
                  ["all", "All"],
                  ["best", "Best matches"],
                  ["alternative", "Alternatives"],
                  ["verify", "Needs verification"],
                  ["overBudget", "Over budget"],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => setResultView(value)}
                    className={`shrink-0 rounded-full px-3 py-2 text-xs font-black transition ${resultView === value
                      ? "bg-[#173f3f] !text-white"
                      : "bg-[#f5f8f1] text-[#526260] ring-1 ring-[#d7e6df] hover:bg-[#e7f3ee]"
                    }`}
                  >
                    {label} {resultCounts[value]}
                  </button>
                ))}
              </div>

              <div className="mt-4 space-y-3">
                {filteredPropertyResults.length > 0 ? (
                  filteredPropertyResults.map(({ property, match }) => {
                    const isSelected = selectedPropertyIds.includes(property.id);
                    const primaryImage = getPropertyPrimaryImage(property);
                    const locationLabel = [property.area, property.city, property.state]
                      .filter(Boolean)
                      .join(" • ");

                    return (
                      <article
                        key={property.id}
                        className={`overflow-hidden rounded-2xl border transition ${isSelected
                          ? "border-[#173f3f] bg-[#f8fbf9] shadow-sm"
                          : "border-[#d7e6df] bg-white hover:border-[#a9cfc2] hover:shadow-sm"
                        }`}
                      >
                        <div className="grid md:grid-cols-[148px_minmax(0,1fr)]">
                          <div className="relative h-36 md:h-full md:min-h-[190px]">
                            <img
                              src={primaryImage}
                              alt={property.name}
                              loading="lazy"
                              decoding="async"
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                            <span className="absolute left-3 top-3 rounded-full bg-[#102426]/90 px-2.5 py-1 text-xs font-black !text-white shadow-sm">
                              {match.score}% match
                            </span>
                          </div>

                          <div className="min-w-0 p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="truncate text-lg font-black text-[#102426]">{property.name}</h3>
                                  <MatchCategoryBadge category={match.category} />
                                </div>
                                <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-bold text-[#526260]">
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2d7dd2]" />
                                  {locationLabel || property.address || "Location not listed"}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => toggleProperty(property.id)}
                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${isSelected
                                  ? "bg-[#e7f3ee] text-[#173f3f] ring-1 ring-[#a9cfc2]"
                                  : "bg-[#173f3f] !text-white hover:bg-[#102426]"
                                }`}
                              >
                                {isSelected && <CheckCircle2 className="h-3.5 w-3.5" />}
                                {isSelected ? "Selected" : "Add"}
                              </button>
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-2">
                              <MatchMetric label="After special" value={formatMatchPrice(match.afterSpecial)} emphasized />
                              <MatchMetric label="Listed rent" value={formatMatchPrice(match.listedRent)} />
                              <MatchMetric
                                label="Exact plans"
                                value={match.matchedFloorPlans > 0 ? String(match.matchedFloorPlans) : "None"}
                              />
                            </div>

                            <div className="mt-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                              <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase text-[#526260]">Why it ranks here</p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {match.reasons.map((reason) => (
                                    <span key={reason} className="rounded-md bg-[#f5f8f1] px-2 py-1 text-[10px] font-bold text-[#173f3f]">
                                      {reason}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <p className="text-xs font-black text-[#8a5b0a] lg:max-w-[180px] lg:text-right">
                                {match.special || "No current special listed"}
                              </p>
                            </div>

                            {match.warning && (
                              <p className="mt-2 flex items-start gap-1.5 text-[11px] font-bold text-[#b42318]">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                {match.warning}
                              </p>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#b8d9d0] bg-[#f5f8f1] p-6 text-center">
                    <p className="text-sm font-bold text-[#173f3f]">No properties match these filters.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setPropertySearch("");
                        setResultView("all");
                      }}
                      className="mt-2 text-xs font-black text-[#2d7dd2] underline"
                    >
                      Show all properties
                    </button>
                  </div>
                )}
              </div>

            {selectedProperties.length > 0 && (
              <div className="mt-6 rounded-3xl border border-[#d7e6df] bg-[#f5f8f1] p-5">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
                  <div>
                    <p className="text-xs font-black uppercase text-[#1f6f63]">
                      Optional floor plan picks
                    </p>
                    <h3 className="mt-1 text-xl font-black text-[#102426]">
                      Attach exact floor plans to the renter link
                    </h3>
                    <p className="mt-1 text-sm font-semibold text-[#526260]">
                      Compared floor plans show first. Select the layouts you want the renter to focus on.
                    </p>
                  </div>

                  <span className="w-fit rounded-2xl bg-white px-4 py-2 text-sm font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
                    {selectedFloorPlanItems.length} attached
                  </span>
                </div>

                <div className="mt-5 space-y-4">
                  {selectedProperties.map((property) => {
                    const floorPlanOptions = floorPlanOptionsByPropertyId[property.id] || [];

                    return (
                      <div
                        key={property.id}
                        className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#d7e6df]"
                      >
                        <p className="font-black text-[#102426]">
                          {property.name}
                        </p>

                        {floorPlanOptions.length > 0 ? (
                          <div className="mt-3 grid gap-3 md:grid-cols-2">
                            {floorPlanOptions.map((floorPlanItem) => {
                              const floorPlanKey = getCompareFloorPlanItemKey(floorPlanItem);
                              const isFloorPlanSelected = selectedFloorPlanKeys.has(floorPlanKey);

                              return (
                                <button
                                  type="button"
                                  key={floorPlanKey}
                                  onClick={() => toggleFloorPlanRecommendation(floorPlanItem)}
                                  className={`rounded-2xl border p-3 text-left transition ${
                                    isFloorPlanSelected
                                      ? "border-[#173f3f] bg-[#e7f3ee]"
                                      : "border-[#d7e6df] bg-white hover:bg-[#f5f8f1]"
                                  }`}
                                >
                                  <div className="flex gap-3">
                                    <img
                                      src={getFloorPlanCardImage(
                                        floorPlanItem,
                                        getPropertyPrimaryImage(property)
                                      )}
                                      alt={`${floorPlanItem.floorPlanName} floor plan`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-16 w-20 shrink-0 rounded-xl object-cover"
                                    />

                                    <span className="min-w-0">
                                      <span className="block truncate text-sm font-black text-[#102426]">
                                        {floorPlanItem.floorPlanName}
                                      </span>
                                      <span className="mt-1 block text-xs font-semibold text-[#526260]">
                                        {formatFloorPlanMeta(floorPlanItem)}
                                      </span>
                                      <span className="mt-1 block text-xs font-black text-[#8a5b0a]">
                                        {formatRent(
                                          floorPlanItem.effectiveRent || floorPlanItem.rent,
                                          "Contact for pricing"
                                        )}
                                      </span>
                                    </span>
                                  </div>

                                  {floorPlanItem.special && (
                                    <p className="mt-2 truncate text-xs font-bold text-[#8a5b0a]">
                                      {floorPlanItem.special}
                                    </p>
                                  )}

                                  <p className="mt-2 text-xs font-black text-[#173f3f]">
                                    {isFloorPlanSelected ? "Attached to renter link" : "Attach floor plan"}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="mt-3 rounded-2xl bg-[#f5f8f1] p-4 text-sm font-semibold text-[#526260]">
                            No floor plans are listed for this property yet.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          </div>
        </section>

        <aside className="space-y-6">
          <div className="rounded-3xl border border-[#a9cfc2] bg-white p-5 shadow-sm xl:sticky xl:top-20 xl:z-10">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase text-[#1f6f63]">Current shortlist</p>
                <h2 className="mt-1 text-xl font-black text-[#102426]">
                  {selectedPropertyIds.length} selected
                </h2>
              </div>
              <span className="rounded-full bg-[#e7f3ee] px-2.5 py-1 text-xs font-black text-[#173f3f]">
                Max 5 suggested
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {selectedProperties.length > 0 ? (
                selectedProperties.slice(0, 5).map((property) => {
                  const result = rankedPropertyResults.find(({ property: item }) => item.id === property.id);

                  return (
                    <div key={property.id} className="flex items-center gap-2.5 rounded-xl bg-[#f5f8f1] p-2.5 ring-1 ring-[#d7e6df]">
                      <img
                        src={getPropertyPrimaryImage(property)}
                        alt=""
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-[#102426]">{property.name}</p>
                        <p className="mt-0.5 truncate text-[10px] font-bold text-[#526260]">
                          {result ? `${result.match.score}% match • ${formatMatchPrice(result.match.afterSpecial)}` : "Selected"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleProperty(property.id)}
                        className="rounded-lg px-2 py-1 text-[10px] font-black text-[#b42318] hover:bg-[#fff0ea]"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })
              ) : (
                <p className="rounded-xl bg-[#f5f8f1] p-3 text-xs font-semibold leading-5 text-[#526260]">
                  Add properties manually or build a smart shortlist from the renter brief.
                </p>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => saveSelections()}
                disabled={isSavingSelections || selectedPropertyIds.length === 0}
                className="rounded-xl bg-[#173f3f] px-3 py-2.5 text-xs font-black !text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save shortlist
              </button>
              <Link
                to={`/r/${lead.token}`}
                className="rounded-xl bg-[#e7f3ee] px-3 py-2.5 text-center text-xs font-black text-[#173f3f] ring-1 ring-[#a9cfc2] hover:bg-[#d8efe6]"
              >
                Preview page
              </Link>
            </div>
          </div>

          <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
            <h2 className="text-2xl font-black text-[#102426]">
              Lead Snapshot
            </h2>

            <div className="mt-5 space-y-3">
              <InfoRow label="Phone" value={lead.phone} />
              <InfoRow label="Email" value={lead.email} />
              <InfoRow label="Budget" value={lead.budget} />
              <InfoRow label="Move-in" value={lead.moveIn} />
              <InfoRow label="Assigned" value={lead.assignedTo} />
            </div>
          </div>

          <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
            <h2 className="text-2xl font-black text-[#102426]">
              Recommendation Link
            </h2>
            {isLocalLead && (
              <p className="mt-2 rounded-2xl bg-[#e7f3ee] p-3 text-sm font-bold text-[#1f6f63]">
                Local lead selections save automatically.
              </p>
            )}

            <p className="mt-2 text-sm text-[#526260]">
              This is the renter-facing page for the selected properties.
            </p>

            <div className="mt-4 break-all rounded-2xl bg-[#e7f3ee] p-4 text-sm font-bold text-[#173f3f]">
              {recommendationUrl}
            </div>

            <button
              type="button"
              onClick={() => saveSelections()}
              disabled={isSavingSelections}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:bg-[#b8d9d0]"
            >
              {isSavingSelections ? "Saving..." : "Save Recommendations"}
            </button>

            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                onClick={textRecommendationsToRenter}
                disabled={isSavingSelections || selectedPropertyIds.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:bg-[#b8d9d0]"
              >
                <MessageSquare className="h-4 w-4" />
                Text Renter
              </button>

              <button
                onClick={copyRecommendationLink}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
              >
                <Copy className="h-4 w-4" />
                Copy Link
              </button>

              <Link
                to={`/r/${lead.token}`}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#e7f3ee] px-5 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d7e6df]"
              >
                <ExternalLink className="h-4 w-4" />
                Preview Renter Page
              </Link>

              <Link
                to={`/admin/leads/${lead.id}/message`}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#d8efe6] px-5 py-3 text-sm font-bold text-[#1f6f63] hover:bg-[#c6e6da]"
              >
                <Send className="h-4 w-4" />
                Write Message
              </Link>
            </div>
          </div>

          <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
            <p className="text-sm font-bold uppercase tracking-wide text-[#1f6f63]">
              Embedded SMS
            </p>
            <h2 className="mt-2 text-2xl font-black text-[#102426]">
              Send From Twilio
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#526260]">
              Sends directly from your Twilio trial number once Cloudflare secrets are set.
            </p>

            <label className="mt-5 block text-sm font-bold text-[#173f3f]">
              Renter phone
              <input
                type="text"
                value={lead.phone || ""}
                readOnly
                className="mt-2 w-full rounded-2xl border border-[#d7e6df] bg-[#f5f8f1] px-4 py-3 font-semibold text-[#102426]"
              />
            </label>

            <label className="mt-4 block text-sm font-bold text-[#173f3f]">
              SMS send PIN
              <input
                type="password"
                value={smsPin}
                onChange={(event) => {
                  setSmsPin(event.target.value);
                  setSmsError("");
                }}
                placeholder="Enter Cloudflare SMS_SEND_PIN"
                className="mt-2 w-full rounded-2xl border border-[#d7e6df] px-4 py-3 font-semibold text-[#102426] outline-none focus:border-[#2d7dd2]"
              />
            </label>

            <label className="mt-4 block text-sm font-bold text-[#173f3f]">
              Text message
              <textarea
                value={displayedSmsMessage}
                onChange={(event) => {
                  setIsSmsMessageEdited(true);
                  setSmsMessage(event.target.value);
                  setSmsError("");
                }}
                rows={7}
                className="mt-2 w-full resize-none rounded-2xl border border-[#d7e6df] px-4 py-3 text-sm font-semibold leading-6 text-[#102426] outline-none focus:border-[#2d7dd2]"
              />
            </label>

            {smsError && (
              <p className="mt-4 rounded-2xl bg-[#fde8df] px-4 py-3 text-sm font-bold text-[#b33818] ring-1 ring-[#f4b39f]">
                {smsError}
              </p>
            )}

            {smsStatusMessage && (
              <p className="mt-4 rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#1f6f63] ring-1 ring-[#d7e6df]">
                {smsStatusMessage}
              </p>
            )}

            {!hasSmsConsent && (
              <p className="mt-4 rounded-2xl bg-[#fff8e6] px-4 py-3 text-sm font-bold text-[#8a5b0a] ring-1 ring-[#f2d08a]">
                {smsConsentWarning}
              </p>
            )}

            <button
              type="button"
              onClick={sendRecommendationsSms}
              disabled={!hasSmsConsent || isSendingSms || isSavingSelections || selectedPropertyIds.length === 0}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426] disabled:cursor-not-allowed disabled:bg-[#b8d9d0]"
            >
              <Send className="h-4 w-4" />
              {isSendingSms ? "Sending SMS..." : "Send SMS Now"}
            </button>

            <p className="mt-3 text-xs font-semibold text-[#526260]">
              Twilio trials can only send to phone numbers verified in Twilio.
            </p>
          </div>

        </aside>
      </div>
    </div>
  );
}

function MatchInput({ children, icon: Icon, label }) {
  return (
    <label className="flex min-w-0 items-center gap-2.5 rounded-xl bg-white px-3 py-2.5 ring-1 ring-[#d7e6df] focus-within:ring-2 focus-within:ring-[#2d7dd2]">
      <Icon className="h-4 w-4 shrink-0 text-[#1f6f63]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[9px] font-black uppercase text-[#526260]">{label}</span>
        <span className="mt-0.5 block min-w-0">{children}</span>
      </span>
    </label>
  );
}

function MatchMetric({ emphasized = false, label, value }) {
  return (
    <div className={`min-w-0 rounded-xl px-2.5 py-2 ring-1 ${emphasized
      ? "bg-[#e7f3ee] ring-[#a9cfc2]"
      : "bg-[#f5f8f1] ring-[#d7e6df]"
    }`}>
      <p className="truncate text-[9px] font-black uppercase text-[#526260]">{label}</p>
      <p className="mt-0.5 truncate text-xs font-black text-[#102426] sm:text-sm">{value}</p>
    </div>
  );
}

function MatchCategoryBadge({ category }) {
  const categoryStyles = {
    best: ["Best match", "bg-[#e7f3ee] text-[#1f6f63] ring-[#a9cfc2]"],
    alternative: ["Alternative", "bg-[#eef5ff] text-[#174a7c] ring-[#b8d9f0]"],
    overBudget: ["Over budget", "bg-[#fff0ea] text-[#b42318] ring-[#f4b6aa]"],
    verify: ["Verify", "bg-[#fff8e6] text-[#8a5b0a] ring-[#f2d08a]"],
  };
  const [label, className] = categoryStyles[category] || categoryStyles.verify;

  return (
    <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ring-1 ${className}`}>
      {label}
    </span>
  );
}

function StatusNotice({ children, tone = "neutral" }) {
  const toneClass = tone === "error"
    ? "bg-[#fff0ea] text-[#b42318] ring-[#f4b6aa]"
    : tone === "success"
      ? "bg-[#e7f3ee] text-[#1f6f63] ring-[#a9cfc2]"
      : "bg-[#f5f8f1] text-[#526260] ring-[#d7e6df]";

  return <p className={`rounded-xl px-3 py-2 text-xs font-bold ring-1 ${toneClass}`}>{children}</p>;
}

function getRenterMatchProfile(lead) {
  const preferenceParts = String(lead?.preference || "")
    .split("-")
    .map((part) => part.trim())
    .filter(Boolean);
  const preferenceBudget = preferenceParts.find((part) => /budget|\$|\d{3,}/i.test(part));
  const preferenceBedrooms = preferenceParts.find((part) => /studio|\b\d+\s*(?:bed|bd)/i.test(part));
  const preferenceArea = preferenceParts.find(
    (part) => part !== preferenceBudget && part !== preferenceBedrooms
  );

  return {
    area: String(lead?.area || lead?.preferredArea || preferenceArea || ""),
    bedrooms: String(lead?.bedrooms || lead?.bedroomsNeeded || preferenceBedrooms || ""),
    budget: String(lead?.budget || preferenceBudget || "").replace(/\s*budget\s*/i, "").trim(),
    moveIn: lead?.moveIn || lead?.moveInDate || "",
  };
}

function scorePropertyForRenter(property, criteria, locationContext) {
  const allFloorPlans = getPropertyFloorPlanRecommendationItems(property);
  const targetBeds = parseBedroomCount(criteria.bedrooms);
  const exactFloorPlans = targetBeds === null
    ? allFloorPlans
    : allFloorPlans.filter((plan) => parseBedroomCount(plan.beds, plan.floorPlanName) === targetBeds);
  const pricingPlans = exactFloorPlans.length > 0 ? exactFloorPlans : allFloorPlans;
  const listedPrices = pricingPlans
    .map((plan) => parseMoney(plan.rent))
    .filter((value) => value !== null);
  const effectivePrices = pricingPlans
    .map((plan) => parseMoney(plan.effectiveRent) ?? parseMoney(plan.rent))
    .filter((value) => value !== null);
  const listedRent = minNumber(listedPrices) ?? parseMoney(property.rent || property.startingRent);
  const afterSpecial = minNumber(effectivePrices)
    ?? parseMoney(property.effectiveRent)
    ?? listedRent;
  const budget = parseMoney(criteria.budget);
  const preferredArea = String(criteria.area || "").trim();
  const locationMatch = matchPropertyToLocation(property, locationContext);
  const hasExactBedroom = targetBeds === null || exactFloorPlans.length > 0;
  const availableExactPlans = exactFloorPlans.filter((plan) => hasAvailability(plan.available));
  const availabilityKnown = availableExactPlans.length > 0
    || exactFloorPlans.some((plan) => String(plan.available || "").trim());
  const special = getMeaningfulSpecial(
    pricingPlans.find((plan) => getMeaningfulSpecial(plan.special))?.special || property.special
  );
  const daysSinceVerified = getDaysSincePropertyVerification(property);
  const withinBudget = budget === null || afterSpecial === null || afterSpecial <= budget;
  const overBudgetPercent = budget && afterSpecial ? (afterSpecial - budget) / budget : 0;
  let score = 0;
  const reasons = [];

  if (targetBeds === null) {
    score += 18;
    reasons.push("Bedroom flexible");
  } else if (hasExactBedroom) {
    score += 25;
    reasons.push(`${formatBedroomLabel(criteria.bedrooms)} plan found`);
  }

  if (budget === null) {
    score += 12;
  } else if (afterSpecial === null) {
    score += 4;
  } else if (withinBudget) {
    score += 25;
    reasons.push(`${formatMoney(budget - afterSpecial)} under budget`);
  } else if (overBudgetPercent <= 0.1) {
    score += 12;
    reasons.push("Near budget");
  }

  if (!preferredArea) {
    score += 10;
  } else if (locationMatch.matches) {
    score += locationMatch.confidence === "nearby" ? 12 : locationMatch.confidence === "approximate" ? 10 : 20;
    reasons.push(locationMatch.reason);
  }

  if (availableExactPlans.length > 0) {
    score += 10;
    reasons.push("Availability listed");
  } else if (availabilityKnown) {
    score += 5;
  }

  if (special && afterSpecial !== null && listedRent !== null && afterSpecial < listedRent) {
    score += 10;
    reasons.push("Verified savings");
  } else if (special) {
    score += 6;
    reasons.push("Special listed");
  }

  if (daysSinceVerified <= 14) score += 10;
  else if (daysSinceVerified <= 30) score += 6;
  else if (daysSinceVerified <= 90) score += 3;

  score = Math.min(100, Math.round(score));

  let category = "alternative";
  if (budget !== null && afterSpecial !== null && overBudgetPercent > 0.1) category = "overBudget";
  else if (!hasExactBedroom || afterSpecial === null || !availabilityKnown) category = "verify";
  else if (
    (!preferredArea || (locationMatch.matches && locationMatch.confidence !== "approximate"))
    && score >= 75
  ) category = "best";

  let warning = "";
  if (preferredArea && !locationMatch.matches) warning = locationMatch.reason;
  else if (!hasExactBedroom) warning = `No exact ${formatBedroomLabel(criteria.bedrooms)} floor plan is listed.`;
  else if (afterSpecial === null) warning = "Pricing needs verification before this is sent.";
  else if (!availabilityKnown) warning = "Matching floor-plan availability needs verification.";
  else if (!withinBudget) warning = `${formatMoney(afterSpecial - budget)} above the renter budget.`;
  else if (daysSinceVerified > 30) warning = "Property data may need a fresh verification.";

  return {
    afterSpecial,
    category,
    daysSinceVerified,
    listedRent,
    locationMatches: !preferredArea || locationMatch.matches,
    matchedFloorPlans: exactFloorPlans.length,
    reasons: reasons.slice(0, 3),
    score,
    special,
    warning,
  };
}

function getAutomaticShortlist(rankedResults) {
  const eligible = rankedResults.filter(
    ({ match }) => match.category !== "overBudget" && match.locationMatches
  );
  const chosen = [];
  const addResult = (result) => {
    if (result && !chosen.some(({ property }) => property.id === result.property.id)) {
      chosen.push(result);
    }
  };

  eligible.filter(({ match }) => match.category === "best").slice(0, 3).forEach(addResult);
  addResult(
    [...eligible]
      .filter(({ match }) => match.afterSpecial !== null)
      .sort((left, right) => left.match.afterSpecial - right.match.afterSpecial)[0]
  );
  addResult(
    [...eligible]
      .filter(({ match }) => match.special)
      .sort((left, right) => right.match.score - left.match.score)[0]
  );
  eligible.forEach((result) => {
    if (chosen.length < 5) addResult(result);
  });

  return chosen.slice(0, 5);
}

function parseMoney(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const match = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : null;
}

function minNumber(values) {
  return values.length > 0 ? Math.min(...values) : null;
}

function parseBedroomCount(value, fallbackName = "") {
  const normalizedValue = String(value ?? "").trim();
  const normalizedFallback = String(fallbackName || "").trim();
  if (/studio/i.test(normalizedValue) || normalizedValue === "0" || /studio/i.test(normalizedFallback)) {
    return 0;
  }
  if (!normalizedValue) return null;
  const match = normalizedValue.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function hasAvailability(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized || /unavailable|none|^0(?:\D|$)/.test(normalized)) return false;
  return /available|unit|\d/.test(normalized);
}

function getMeaningfulSpecial(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || /no special|none|contact/i.test(normalized)) return "";
  return normalized;
}

function getDaysSincePropertyVerification(property) {
  const dateValue = property.lastVerified
    || property.verifiedAt
    || property.updatedAt
    || property.updated_at
    || property.updated;
  const timestamp = Date.parse(dateValue);
  if (!Number.isFinite(timestamp)) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((Date.now() - timestamp) / 86400000));
}

function formatMatchPrice(value) {
  return value === null ? "Verify" : formatMoney(value);
}

function formatMoney(value) {
  if (!Number.isFinite(Number(value))) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number(value));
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

function buildRecommendationText({
  lead,
  recommendationUrl,
  selectedFloorPlanItems = [],
  selectedProperties,
}) {
  const propertyNames = selectedProperties
    .map((property) => property.name)
    .filter(Boolean)
    .join(", ");
  const floorPlanNames = selectedFloorPlanItems
    .map((item) => `${item.floorPlanName} at ${item.propertyName}`)
    .filter(Boolean)
    .slice(0, 3)
    .join(", ");
  const propertyPhrase = propertyNames
    ? `: ${propertyNames}`
    : "";
  const floorPlanPhrase = floorPlanNames
    ? ` I also highlighted these floor plans: ${floorPlanNames}.`
    : "";

  return ensureSmsOptOutLine(
    `Hi ${lead.name}, I put together ${selectedProperties.length} apartment option${selectedProperties.length === 1 ? "" : "s"} for you${propertyPhrase}.${floorPlanPhrase} View them here: ${recommendationUrl}. Reply with the ones you like and I can help schedule tours.`
  );
}

function buildRecommendationEmailMessage({
  lead,
  recommendationUrl,
  selectedFloorPlanItems = [],
  selectedProperties,
}) {
  const propertyNames = selectedProperties
    .map((property) => property.name)
    .filter(Boolean);
  const floorPlanNames = selectedFloorPlanItems
    .map((item) => `${item.floorPlanName} at ${item.propertyName}`)
    .filter(Boolean);
  const lines = [
    `Hi ${lead.name || "there"},`,
    "",
    `I put together ${selectedProperties.length} apartment option${selectedProperties.length === 1 ? "" : "s"} based on your search.`,
  ];

  if (propertyNames.length > 0) {
    lines.push("", "Selected properties:", ...propertyNames.map((name) => `- ${name}`));
  }

  if (floorPlanNames.length > 0) {
    lines.push("", "Exact floor plans attached:", ...floorPlanNames.map((name) => `- ${name}`));
  }

  lines.push(
    "",
    `View your recommendation link here: ${recommendationUrl}`,
    "",
    "Reply to this email with the ones you like, and I can help confirm pricing, availability, and tour times.",
    "",
    "Below Market Apartments"
  );

  return lines.join("\n");
}

function getPropertyFloorPlanRecommendationItems(property) {
  if (!property?.floorPlans?.length) return [];

  return property.floorPlans.map((plan, index) => {
    if (typeof plan === "string") {
      return {
        propertyId: property.id,
        propertyName: property.name,
        floorPlanId: getFloorPlanRecommendationId(plan, index),
        floorPlanName: plan,
        beds: property.bedrooms?.[0] || "",
        baths: "",
        sqft: "",
        rent: property.rent || property.startingRent || "",
        effectiveRent: property.effectiveRent || "",
        special: property.special || "",
        available: "",
        image: getPropertyPrimaryImage(property),
      };
    }

    const floorPlanName = plan.name || `Floor Plan ${index + 1}`;
    const specialLabel = plan.special?.label || plan.currentSpecial || property.special || "";

    return {
      propertyId: property.id,
      propertyName: property.name,
      floorPlanId: String(plan.id || getFloorPlanRecommendationId(floorPlanName, index)),
      floorPlanName,
      beds: plan.bedrooms ?? plan.beds ?? "",
      baths: plan.bathrooms || plan.baths || "",
      sqft: plan.squareFeet || plan.sqft || "",
      rent: plan.startingRent || plan.rent || "",
      effectiveRent: plan.effectiveRent || "",
      special: specialLabel,
      available: plan.availability || plan.available || "",
      image: getFloorPlanCardImage(plan, getPropertyPrimaryImage(property)),
    };
  });
}

function mergeFloorPlanRecommendationItems(items) {
  const itemMap = new Map();

  items
    .filter((item) => item?.propertyId && item?.floorPlanId)
    .forEach((item) => {
      const itemKey = getCompareFloorPlanItemKey(item);

      if (!itemMap.has(itemKey)) {
        itemMap.set(itemKey, item);
      }
    });

  return [...itemMap.values()];
}

function getFloorPlanRecommendationId(name, index) {
  return `${String(name || "floor-plan")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")}-${index}`;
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

function ensureSmsOptOutLine(message) {
  const trimmedMessage = String(message || "").trim();

  if (!trimmedMessage) return "";
  if (/reply\s+stop\s+to\s+opt\s+out/i.test(trimmedMessage)) {
    return trimmedMessage;
  }

  return `${trimmedMessage} Reply STOP to opt out.`;
}

function getRecommendationSmsHref(phone, message) {
  const cleanedPhone = String(phone || "").replace(/[^\d+]/g, "");

  return `sms:${cleanedPhone}?&body=${encodeURIComponent(message)}`;
}

function InfoRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 rounded-2xl bg-[#f5f8f1] p-4">
      <span className="text-sm font-semibold text-[#526260]">{label}</span>
      <span className="text-right text-sm font-black text-[#102426]">
        {value}
      </span>
    </div>
  );
}
