import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAllProperties } from "../data/propertyStorage";
import {
    getSupabaseLeadById,
    updateSupabaseLead,
} from "../data/supabaseLeadStorage";
import { getSupabaseLeadEventsForLead } from "../data/supabaseLeadEvents";
import {
    deleteSupabaseTourRequest,
    getSupabaseTourRequestsForLead,
    updateSupabaseTourRequestStatus,
} from "../data/supabaseTourStorage";
import { isLocalFallbackEnabled } from "../data/supabaseClient";
import {
    ArrowLeft,
    CalendarDays,
    Copy,
    Mail,
    MessageSquare,
    Phone,
    Send,
    User,
} from "lucide-react";

import {
    clearLeadActivities,
    deleteLocalLead,
    deleteTourRequest,
    getAnyLeadById,
    getLeadActivitiesForLead,
    getTourRequestsForLead,
    saveLeadActivity,
    updateLocalLead,
} from "../data/leadStorage";

const leadStatuses = ["New Lead", "Contacted", "Tour Needed", "Recommendation Sent"];
const leadQualities = ["New", "Qualified", "Not Qualified", "No Response", "Converted"];

export default function LeadDetailsPage() {
    const { leadId } = useParams();
    const navigate = useNavigate();
    const initialLead = useMemo(
        () => (isLocalFallbackEnabled ? getAnyLeadById(leadId) : null),
        [leadId]
    );
    const [lead, setLead] = useState(initialLead);
    const [isLoadingLead, setIsLoadingLead] = useState(!initialLead);
    const [notesDraft, setNotesDraft] = useState(initialLead?.notes || "");
    const [assignedToDraft, setAssignedToDraft] = useState(
        initialLead?.assignedTo || ""
    );
    const [nextFollowUpDraft, setNextFollowUpDraft] = useState(
        toDateTimeLocalValue(initialLead?.nextFollowUpAt)
    );
    const [activityFilter, setActivityFilter] = useState("All");
    const [tourRequests, setTourRequests] = useState(
        initialLead ? getTourRequestsForLead(initialLead.id) : []
    );
    const [leadEvents, setLeadEvents] = useState([]);
    const [properties, setProperties] = useState([]);
    const [isLocalLead, setIsLocalLead] = useState(Boolean(initialLead));
    const [copiedRenterLink, setCopiedRenterLink] = useState(false);
    const [notesSaved, setNotesSaved] = useState(false);
    const [assignmentSaved, setAssignmentSaved] = useState(false);
    const [statusSaved, setStatusSaved] = useState(false);
    const [qualitySaved, setQualitySaved] = useState(false);
    const [prioritySaved, setPrioritySaved] = useState(false);
    const [followUpSaved, setFollowUpSaved] = useState(false);

    const refreshLead = useCallback(async () => {
        if (isLocalLead) {
            const freshLead = getAnyLeadById(leadId);
            const freshTourRequests = freshLead
                ? getTourRequestsForLead(freshLead.id)
                : [];

            setLead(freshLead ? { ...freshLead } : null);
            setNotesDraft(freshLead?.notes || "");
            setAssignedToDraft(freshLead?.assignedTo || "");
            setNextFollowUpDraft(toDateTimeLocalValue(freshLead?.nextFollowUpAt));
            setTourRequests(freshTourRequests);
            setLeadEvents([]);
            return;
        }

        try {
            const [supabaseLead, supabaseTourRequests, supabaseLeadEvents] =
                await Promise.all([
                    getSupabaseLeadById(leadId),
                    getSupabaseTourRequestsForLead(leadId),
                    getSupabaseLeadEventsForLead(leadId, { limit: 250 }),
                ]);

            setLead(supabaseLead);
            setNotesDraft(supabaseLead?.notes || "");
            setAssignedToDraft(supabaseLead?.assignedTo || "");
            setNextFollowUpDraft(toDateTimeLocalValue(supabaseLead?.nextFollowUpAt));
            setTourRequests(supabaseTourRequests);
            setLeadEvents(supabaseLeadEvents);
        } catch (error) {
            console.error(error);
        }
    }, [isLocalLead, leadId]);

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

    const loadSupabaseLead = useCallback(async () => {
        try {
            setIsLoadingLead(true);

            const [supabaseLead, supabaseTourRequests, supabaseLeadEvents] =
                await Promise.all([
                    getSupabaseLeadById(leadId),
                    getSupabaseTourRequestsForLead(leadId),
                    getSupabaseLeadEventsForLead(leadId, { limit: 250 }),
                ]);

            setLead(supabaseLead);
            setIsLocalLead(false);
            setNotesDraft(supabaseLead?.notes || "");
            setAssignedToDraft(supabaseLead?.assignedTo || "");
            setNextFollowUpDraft(toDateTimeLocalValue(supabaseLead?.nextFollowUpAt));
            setTourRequests(supabaseTourRequests);
            setLeadEvents(supabaseLeadEvents);
        } catch (error) {
            console.error(error);
        } finally {
            setIsLoadingLead(false);
        }
    }, [leadId]);

    useEffect(() => {
        if (!initialLead) {
            const loadTimer = window.setTimeout(() => {
                loadSupabaseLead();
            }, 0);

            return () => window.clearTimeout(loadTimer);
        }
    }, [initialLead, loadSupabaseLead]);
    const recommendedProperties = lead
        ? lead.recommendedPropertyIds
            .map((propertyId) => properties.find((property) => property.id === String(propertyId)))
            .filter(Boolean)
        : [];
    const recommendationCount = recommendedProperties.length;
    const renterResponseSummary = buildRenterResponseSummary(leadEvents);
    const sortedTourRequests = [...tourRequests].sort((a, b) =>
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

    const hasTourFollowUpNeeded = sortedTourRequests.some(
        (request) => (request.status || "New") !== "Followed Up"
    );
    const trackingRows = lead
        ? [
            ["UTM Source", lead.utmSource],
            ["UTM Medium", lead.utmMedium],
            ["UTM Campaign", lead.utmCampaign],
            ["UTM Term", lead.utmTerm],
            ["UTM Content", lead.utmContent],
            ["Google Click ID", lead.gclid],
            ["Landing Page", lead.landingPage],
            ["Referrer", lead.referrer],
        ].filter(([, value]) => Boolean(value))
        : [];

    const savedActivityEvents = lead ? getLeadActivitiesForLead(lead.id) : [];

    const activityEvents = lead
        ? [
            {
                id: `lead-created-${lead.id}`,
                title: "Lead created",
                description: `${lead.name} entered the lead pipeline.`,
                createdAt: lead.createdAt || lead.submittedAt || "",
                category: "Admin",
            },
            ...(recommendationCount > 0
                ? [
                    {
                        id: `recommendations-${lead.id}`,
                        title: "Recommendations sent",
                        description: `${recommendationCount} recommended ${recommendationCount === 1 ? "property" : "properties"} attached to this lead.`,
                        createdAt: lead.recommendationsSentAt || lead.createdAt || lead.submittedAt || "",
                        category: "Admin",
                    },
                ]
                : []),
            ...sortedTourRequests.map((request) => ({
                id: `tour-requested-${request.id}`,
                title: "Tour requested",
                description: `${request.propertyName} tour requested.`,
                createdAt: request.createdAt,
                category: "Tours",
            })),
            ...leadEvents
                .map(mapLeadEventToActivity)
                .filter(Boolean),
            ...savedActivityEvents.map((event) => ({
                ...event,
                category: event.category || "Admin",
            })),
        ].sort((a, b) =>
            String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
        )
        : [];

    const filteredActivityEvents =
        activityFilter === "All"
            ? activityEvents
            : activityEvents.filter((event) => event.category === activityFilter);

    const copyRenterLink = async () => {
        if (!lead) return;

        if (recommendationCount === 0) {
            alert("Send properties before copying this renter link.");
            return;
        }

        const renterLink = `${window.location.origin}/r/${lead.token}`;

        try {
            await navigator.clipboard.writeText(renterLink);
            setCopiedRenterLink(true);
            window.setTimeout(() => setCopiedRenterLink(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not copy the renter link. Please try again.");
        }
    };

    const updateStatus = async (status) => {
        if (!lead) return;

        const updates = {
            status,
            lastTouch: "Just now",
        };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            saveLeadActivity({
                leadId: lead.id,
                title: status === "Contacted" ? "Lead contacted" : "Lead status updated",
                description:
                    status === "Contacted"
                        ? "First follow-up was completed."
                        : `Status changed to ${status}.`,
                category: "Admin",
            });

            setLead({
                ...lead,
                ...updates,
            });
            setStatusSaved(true);
            window.setTimeout(() => setStatusSaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not update lead status. Please try again.");
        }
    };

    const saveNotes = async () => {
        if (!lead) return;

        const updates = {
            notes: notesDraft,
            lastTouch: "Just now",
        };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);

                saveLeadActivity({
                    leadId: lead.id,
                    title: "Notes updated",
                    description: "Lead notes were updated.",
                });
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            setLead({
                ...lead,
                ...updates,
            });
            setNotesSaved(true);
            window.setTimeout(() => setNotesSaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not save notes. Please try again.");
        }
    };

    const saveAssignment = async () => {
        if (!lead) return;

        const updates = {
            assignedTo: assignedToDraft || "Unassigned",
            lastTouch: "Just now",
        };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);

                saveLeadActivity({
                    leadId: lead.id,
                    title: "Assignment changed",
                    description: `Assigned to ${updates.assignedTo}.`,
                });
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            setLead({
                ...lead,
                ...updates,
            });
            setAssignmentSaved(true);
            window.setTimeout(() => setAssignmentSaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not save assignment. Please try again.");
        }
    };

    const saveFollowUp = async () => {
        if (!lead) return;

        const nextFollowUpAt = nextFollowUpDraft
            ? new Date(nextFollowUpDraft).toISOString()
            : null;
        const updates = { nextFollowUpAt, lastTouch: "Just now" };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            saveLeadActivity({
                leadId: lead.id,
                title: nextFollowUpAt ? "Follow-up scheduled" : "Follow-up cleared",
                description: nextFollowUpAt
                    ? `Next follow-up scheduled for ${new Date(nextFollowUpAt).toLocaleString()}.`
                    : "The scheduled follow-up was removed.",
                category: "Admin",
            });

            setLead({ ...lead, ...updates });
            setFollowUpSaved(true);
            window.setTimeout(() => setFollowUpSaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not save the follow-up. Run supabase/lead-workflow.sql first.");
        }
    };

    const updatePriority = async (priority) => {
        if (!lead) return;

        const updates = {
            priority,
            lastTouch: "Just now",
        };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);

                saveLeadActivity({
                    leadId: lead.id,
                    title: "Priority updated",
                    description: `Priority changed to ${priority}.`,
                });
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            setLead({
                ...lead,
                ...updates,
            });
            setPrioritySaved(true);
            window.setTimeout(() => setPrioritySaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not update priority. Please try again.");
        }
    };

    const updateQuality = async (quality) => {
        if (!lead) return;

        const updates = {
            quality,
            lastTouch: "Just now",
        };

        try {
            if (isLocalLead) {
                updateLocalLead(lead.id, updates);
            } else {
                await updateSupabaseLead(lead.id, updates);
            }

            saveLeadActivity({
                leadId: lead.id,
                title: "Lead quality updated",
                description: `Lead quality changed to ${quality}.`,
                category: "Admin",
            });

            setLead({
                ...lead,
                ...updates,
            });
            setQualitySaved(true);
            window.setTimeout(() => setQualitySaved(false), 2000);
        } catch (error) {
            console.error(error);
            alert("Could not update lead quality. Make sure the lead_quality column exists in Supabase.");
        }
    };


    const deleteLead = () => {
        if (!isLocalLead || !lead) return;

        const confirmed = window.confirm(
            `Delete ${lead.name} from local test leads?`
        );

        if (!confirmed) return;

        deleteLocalLead(lead.id);
        navigate("/admin/leads");
    };

    const markTourFollowedUp = async (requestId) => {
        if (!lead) return;

        try {
            if (isLocalLead) {
                const updatedRequests = tourRequests.map((request) =>
                    request.id === requestId
                        ? {
                            ...request,
                            status: "Followed Up",
                            followedUpAt: new Date().toISOString(),
                        }
                        : request
                );

                localStorage.setItem(
                    "belowMarketTourRequests",
                    JSON.stringify(updatedRequests)
                );

                setTourRequests(updatedRequests);
            } else {
                await updateSupabaseTourRequestStatus(requestId, "Followed Up");
                const updatedRequests = await getSupabaseTourRequestsForLead(lead.id);
                setTourRequests(updatedRequests);
            }

            saveLeadActivity({
                leadId: lead.id,
                title: "Tour followed up",
                description: "Tour request was marked followed up.",
                category: "Tours",
            });
        } catch (error) {
            console.error(error);
            alert("Could not update this tour request. Please try again.");
        }
    };


    const cancelTourRequest = async (requestId) => {
        if (!lead) return;

        const requestToCancel = sortedTourRequests.find(
            (request) => request.id === requestId
        );

        const confirmed = window.confirm("Cancel this tour request?");

        if (!confirmed) return;

        try {
            if (isLocalLead) {
                deleteTourRequest(requestId);
                setTourRequests(getTourRequestsForLead(lead.id));
            } else {
                await deleteSupabaseTourRequest(requestId);
                const updatedRequests = await getSupabaseTourRequestsForLead(lead.id);
                setTourRequests(updatedRequests);
            }

            saveLeadActivity({
                leadId: lead.id,
                title: "Tour request canceled",
                description: `${requestToCancel?.propertyName || "A property"
                    } tour request was canceled.`,
                category: "Tours",
            });
        } catch (error) {
            console.error(error);
            alert("Could not cancel this tour request. Please try again.");
        }
    };

    const clearActivityTimeline = () => {
        if (!lead) return;

        const confirmed = window.confirm("Clear saved activity for this lead?");

        if (!confirmed) return;

        clearLeadActivities(lead.id);
        refreshLead();
    };

    if (isLoadingLead) {
        return (
            <div className="rounded-3xl border border-[#d7e6df] bg-white p-8 shadow-sm">
                <h1 className="text-3xl font-black text-[#102426]">Loading lead...</h1>
                <p className="mt-2 text-[#526260]">
                    Checking Supabase for this lead profile.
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

                <div className="flex flex-col justify-between gap-3 sm:flex-row">
                    <Link
                        to="/admin/leads"
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d8efe6]"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back to Leads
                    </Link>

                    <button
                        onClick={refreshLead}
                        className="rounded-2xl bg-[#f2b84b] px-4 py-3 text-sm font-bold text-[#102426] hover:bg-[#f9d783]"
                    >
                        Refresh Lead
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="text-[#102426]">
            <Link
                to="/admin/leads"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#e7f3ee] px-4 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d8efe6]"
            >
                <ArrowLeft className="h-4 w-4" />
                Back to Leads
            </Link>

            <div className="mt-6 rounded-3xl border-b-[6px] border-[#f2b84b] bg-[#102426] p-6 text-white shadow-sm">
                <p className="text-sm font-bold text-[#f9d783]">Lead Profile</p>

                <div className="mt-3 flex flex-col justify-between gap-4 md:flex-row md:items-end">
                    <div>
                        <h1 className="text-4xl font-black">{lead.name}</h1>
                        <p className="mt-2 text-[#d7ece6]">{lead.preference}</p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <span className={`rounded-full px-4 py-2 text-sm font-bold ${getStatusClasses(lead.status)}`}>
                            {lead.status}
                        </span>

                        <span className={`rounded-full px-4 py-2 text-sm font-bold ${getPriorityClasses(lead.priority)}`}>
                            {lead.priority} Priority
                        </span>

                        {hasTourFollowUpNeeded && (
                            <span className="rounded-full bg-[#f2b84b] px-4 py-2 text-sm font-bold text-[#102426]">
                                Tour Follow-up Needed
                            </span>
                        )}

                        {sortedTourRequests.length > 0 && (
                            <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-[#d7ece6]">
                                {sortedTourRequests.length} Tour {sortedTourRequests.length === 1 ? "Request" : "Requests"}
                            </span>
                        )}

                        <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-[#d7ece6]">
                            {recommendationCount} recommended{" "}
                            {recommendationCount === 1 ? "property" : "properties"}
                        </span>

                        <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-[#d7ece6]">
                            {activityEvents.length} {activityEvents.length === 1 ? "Activity" : "Activities"}
                        </span>

                        {/*Lead Recommendation*/}
                        {recommendationCount === 0 && (
                            <Link
                                to={`/admin/leads/${lead.id}/send-properties`}
                                className="rounded-full bg-[#f2b84b] px-4 py-2 text-sm font-bold text-[#102426] hover:bg-[#f9d783]"
                            >
                                Needs Recommendations
                            </Link>
                        )}
                    </div>


                </div>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
                <section className="space-y-6">
                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Search Preferences
                        </h2>

                        <div className="mt-5 grid gap-4 md:grid-cols-2">
                            <InfoCard icon={User} label="Bedrooms" value={lead.bedrooms} />
                            <InfoCard icon={CalendarDays} label="Move-in" value={lead.moveIn} />
                            <InfoCard icon={Send} label="Budget" value={lead.budget} />
                            <InfoCard icon={MessageSquare} label="Contact Method" value={lead.contactMethod || "Not selected"} />
                            {lead.sourcePropertyName && (
                                <InfoCard
                                    icon={Send}
                                    label="Interested Property"
                                    value={lead.sourcePropertyName}
                                />
                            )}
                        </div>
                    </div>

                    {renterResponseSummary.total > 0 && (
                        <div className="overflow-hidden rounded-3xl border border-[#a9cfc2] bg-white shadow-sm">
                            <div className="bg-[#173f3f] px-5 py-4 text-white">
                                <p className="text-xs font-black uppercase tracking-wide text-[#f2b84b]">
                                    Renter responses
                                </p>
                                <h2 className="mt-1 text-2xl font-black">
                                    What {lead.name} selected
                                </h2>
                            </div>
                            <div className="grid grid-cols-3 gap-px bg-[#d7e6df]">
                                <RenterResponseMetric
                                    label="Interested"
                                    value={renterResponseSummary.interested.length}
                                />
                                <RenterResponseMetric
                                    label="Floor plans"
                                    value={renterResponseSummary.floorPlans.length}
                                />
                                <RenterResponseMetric
                                    label="Questions"
                                    value={renterResponseSummary.questions.length}
                                />
                            </div>
                            {(renterResponseSummary.declined.length > 0 || renterResponseSummary.questions.length > 0) && (
                                <div className="grid gap-2 p-4 sm:p-5">
                                    {renterResponseSummary.questions.slice(0, 3).map((item) => (
                                        <div key={item.id} className="rounded-xl bg-[#e7f3ee] px-3 py-2.5 ring-1 ring-[#a9cfc2]">
                                            <p className="text-[10px] font-black uppercase text-[#1f6f63]">
                                                Question · {item.propertyName || "Recommendation"}
                                            </p>
                                            <p className="mt-1 text-sm font-bold leading-5 text-[#102426]">
                                                {item.metadata?.question}
                                            </p>
                                        </div>
                                    ))}
                                    {renterResponseSummary.declined.slice(0, 3).map((item) => (
                                        <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#fff0ea] px-3 py-2.5 ring-1 ring-[#f4b6aa]">
                                            <p className="min-w-0 truncate text-sm font-black text-[#102426]">
                                                {item.propertyName}
                                            </p>
                                            <span className="shrink-0 text-xs font-bold text-[#b42318]">
                                                {item.metadata?.reason || "Not for me"}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                            <div>
                                <h2 className="text-2xl font-black text-[#102426]">
                                    Recommended Properties
                                </h2>

                                <p className="mt-1 text-[#526260]">
                                    {recommendedProperties.length} properties currently attached to this lead.
                                </p>
                            </div>

                            {recommendedProperties.length > 0 && (
                                <Link
                                    to={`/admin/leads/${lead.id}/send-properties`}
                                    className="inline-flex items-center justify-center rounded-2xl bg-[#f2b84b] px-4 py-3 text-sm font-bold text-[#102426] hover:bg-[#f9d783]"
                                >
                                    Manage Recommendations
                                </Link>
                            )}
                        </div>

                        <div className="mt-5 space-y-3">
                            {recommendedProperties.length > 0 ? (
                                recommendedProperties.map((property) => (
                                    <div
                                        key={property.id}
                                        className="flex flex-col justify-between gap-3 rounded-2xl bg-[#f5f8f1] p-4 md:flex-row md:items-center"
                                    >
                                        <div>
                                            <p className="font-black text-[#102426]">
                                                {property.name}
                                            </p>

                                            <p className="mt-1 text-sm text-[#526260]">
                                                {property.area} - {property.special}
                                            </p>
                                        </div>

                                        <Link
                                            to={`/properties/${property.id}`}
                                            className="rounded-xl bg-[#173f3f] px-4 py-2 text-center text-sm font-bold text-white hover:bg-[#102426]"
                                        >
                                            View
                                        </Link>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-[#a9cfc2] bg-[#f5f8f1] p-8 text-center">
                                    <p className="font-bold text-[#102426]">
                                        No properties selected yet
                                    </p>

                                    <p className="mt-2 text-sm text-[#526260]">
                                        Send properties to build this renter's recommendation list.
                                    </p>

                                    <Link
                                        to={`/admin/leads/${lead.id}/send-properties`}
                                        className="mt-5 inline-flex items-center justify-center rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
                                    >
                                        Send Properties
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Tour Requests
                        </h2>

                        <p className="mt-1 text-[#526260]">
                            {sortedTourRequests.length} renter tour request
                            {sortedTourRequests.length === 1 ? "" : "s"} recorded.                        </p>

                        <div className="mt-5 space-y-3">
                            {sortedTourRequests.length > 0 ? (
                                sortedTourRequests.map((request) => (
                                    <div
                                        key={`${request.propertyId}-${request.createdAt}`}
                                        className="rounded-2xl bg-[#f5f8f1] p-4"
                                    >
                                        <p className="font-black text-[#102426]">
                                            {request.propertyName}
                                        </p>

                                        <p className="mt-1 text-sm text-[#526260]">
                                            Requested {new Date(request.createdAt).toLocaleString()}
                                        </p>

                                        <div className="mt-3 grid gap-2 text-sm text-[#526260] md:grid-cols-2">
                                            <p>
                                                <span className="font-bold text-[#102426]">Preferred date:</span>{" "}
                                                {request.preferredDate || "Not provided"}
                                            </p>

                                            <p>
                                                <span className="font-bold text-[#102426]">Preferred time:</span>{" "}
                                                {request.preferredTime || "Not provided"}
                                            </p>

                                            <div>
                                                <span className="font-bold text-[#102426]">Status:</span>{" "}
                                                <span
                                                    className={`rounded-full px-3 py-1 text-xs font-bold ${(request.status || "New") !== "Followed Up"
                                                        ? "bg-[#fff8e6] text-[#8a5b0a]"
                                                        : "bg-[#d8efe6] text-[#1f6f63]"
                                                        }`}
                                                >
                                                    {request.status || "New"}
                                                </span>
                                            </div>

                                            {request.followedUpAt && (
                                                <p>
                                                    <span className="font-bold text-[#102426]">Followed up:</span>{" "}
                                                    {new Date(request.followedUpAt).toLocaleString()}
                                                </p>
                                            )}
                                        </div>

                                        {request.message && (
                                            <p className="mt-4 rounded-2xl bg-white p-4 text-sm font-semibold text-[#526260] ring-1 ring-[#d7e6df]">
                                                {request.message}
                                            </p>
                                        )}

                                        <Link
                                            to={`/admin/leads/${lead.id}/message`}
                                            className={`mt-4 inline-flex items-center justify-center rounded-2xl px-4 py-2 text-sm font-bold ${(request.status || "New") !== "Followed Up"
                                                ? "bg-[#fff8e6] text-[#8a5b0a] hover:bg-[#f9d783]"
                                                : "bg-[#1f6f63] text-white hover:bg-[#173f3f]"
                                                }`}
                                        >
                                            {(request.status || "New") !== "Followed Up"
                                                ? "View Follow-Up Message"
                                                : "Message About Tour"}
                                        </Link>

                                        <button
                                            type="button"
                                            onClick={() => markTourFollowedUp(request.id)}
                                            disabled={(request.status || "New") === "Followed Up"}
                                            className="mt-4 inline-flex items-center justify-center rounded-2xl bg-[#1f6f63] px-4 py-2 text-sm font-bold text-white hover:bg-[#173f3f] disabled:cursor-not-allowed disabled:bg-[#d7e6df] disabled:text-[#78908a]"
                                        >
                                            {(request.status || "New") === "Followed Up"
                                                ? "Tour Followed Up"
                                                : "Mark Tour Followed Up"}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => cancelTourRequest(request.id)}
                                            className="ml-3 mt-4 inline-flex items-center justify-center rounded-2xl bg-[#fde8df] px-4 py-2 text-sm font-bold text-[#b33818] hover:bg-[#f9d4c6]"
                                        >
                                            Cancel Request
                                        </button>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-[#a9cfc2] bg-[#f5f8f1] p-8 text-center">
                                    <p className="font-bold text-[#102426]">
                                        No tour requests yet
                                    </p>

                                    <p className="mt-2 text-sm text-[#526260]">
                                        Tour requests will appear here after a renter clicks Request Tour.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    <div
                        id="activity-timeline"
                        className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm"
                    >                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                            <div>
                                <h2 className="text-2xl font-black text-[#102426]">
                                    Activity Timeline
                                </h2>

                                <p className="mt-1 text-[#526260]">
                                    Recent lead activity, tour updates, and admin changes.
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                {["All", "Renter", "Tours", "Admin"].map((filter) => (
                                    <button
                                        key={filter}
                                        type="button"
                                        onClick={() => setActivityFilter(filter)}
                                        className={`rounded-2xl px-4 py-2 text-sm font-bold ${activityFilter === filter
                                            ? "bg-[#173f3f] text-white"
                                            : "bg-[#e7f3ee] text-[#173f3f] hover:bg-[#d8efe6]"
                                            }`}
                                    >
                                        {filter}
                                    </button>
                                ))}

                                {savedActivityEvents.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearActivityTimeline}
                                        className="rounded-2xl bg-[#fde8df] px-4 py-2 text-sm font-bold text-[#b33818] hover:bg-[#f9d4c6]"
                                    >
                                        Clear Saved Activity
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="mt-5 space-y-4">
                            {filteredActivityEvents.length > 0 ? (
                                filteredActivityEvents.map((event) => (
                                    <div
                                        key={event.id}
                                        className="border-l-4 border-[#d7e6df] pl-4"
                                    >

                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="font-black text-[#102426]">{event.title}</p>

                                            <span
                                                className={`rounded-full px-2 py-1 text-xs font-bold ${getActivityCategoryClasses(event.category)}`}
                                            >
                                                {event.category || "Admin"}
                                            </span>
                                        </div>

                                        <p className="mt-1 text-sm text-[#526260]">
                                            {event.description}
                                        </p>

                                        <p className="mt-1 text-xs font-bold uppercase text-[#78908a]">
                                            {formatActivityDate(event.createdAt)}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-[#a9cfc2] bg-[#f5f8f1] p-8 text-center">
                                    <p className="font-bold text-[#102426]">No activity yet</p>
                                    <p className="mt-2 text-sm text-[#526260]">
                                        Activity will appear as this lead is updated.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                            <div>
                                <h2 className="text-2xl font-black text-[#102426]">Notes</h2>

                                <p className="mt-1 text-[#526260]">
                                    Keep renter preferences, follow-up details, and tour notes here.
                                </p>
                            </div>


                        </div>

                        <>
                            <textarea
                                value={notesDraft}
                                onChange={(event) => setNotesDraft(event.target.value)}
                                rows={6}
                                className="mt-5 w-full resize-none rounded-2xl border border-[#d7e6df] bg-[#f5f8f1] p-4 text-[#102426] outline-none focus:border-[#1f6f63]"
                            />

                            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                                <button
                                    onClick={saveNotes}
                                    className="rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
                                >
                                    Save Notes
                                </button>

                                {notesSaved && (
                                    <p className="rounded-2xl bg-[#d8efe6] px-4 py-3 text-sm font-bold text-[#1f6f63]">
                                        Notes saved
                                    </p>
                                )}
                            </div>
                        </>
                    </div>
                </section>

                <aside className="space-y-6">
                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Contact Info
                        </h2>

                        <div className="mt-5 space-y-3">
                            <ContactRow icon={Phone} label="Phone" value={lead.phone} />
                            <ContactRow icon={Mail} label="Email" value={lead.email} />
                            <div
                                className={`rounded-2xl px-4 py-3 text-sm font-bold ${
                                    lead.smsConsent
                                        ? "bg-[#e7f3ee] text-[#1f6f63]"
                                        : "bg-[#fff8e6] text-[#8a5b0a]"
                                }`}
                            >
                                {lead.smsConsent
                                    ? "SMS consent recorded"
                                    : "No SMS consent: use call or email"}
                            </div>
                        </div>

                        <div className="mt-5 grid grid-cols-3 gap-2">
                            <a
                                href={`tel:${lead.phone}`}
                                className="inline-flex items-center justify-center rounded-2xl bg-[#173f3f] px-3 py-3 text-sm font-bold text-white hover:bg-[#102426]"
                            >
                                Call
                            </a>

                            {lead.smsConsent ? (
                                <a
                                    href={`sms:${lead.phone}`}
                                    className="inline-flex items-center justify-center rounded-2xl bg-[#f2b84b] px-3 py-3 text-sm font-bold text-[#102426] hover:bg-[#f9d783]"
                                >
                                    Text
                                </a>
                            ) : (
                                <span
                                    title="This renter did not opt in to SMS."
                                    className="inline-flex cursor-not-allowed items-center justify-center rounded-2xl bg-[#e7ece9] px-3 py-3 text-sm font-bold text-[#78908a]"
                                >
                                    No SMS
                                </span>
                            )}

                            <a
                                href={`mailto:${lead.email}`}
                                className="inline-flex items-center justify-center rounded-2xl bg-[#e7f3ee] px-3 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d8efe6]"
                            >
                                Email
                            </a>
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <div className="flex items-center gap-3">
                            <CalendarDays className="h-5 w-5 text-[#1f6f63]" />
                            <div>
                                <h2 className="text-xl font-black text-[#102426]">
                                    Next Follow-up
                                </h2>
                                <p className="mt-0.5 text-xs font-semibold text-[#526260]">
                                    Overdue follow-ups rise to the top of the lead queue.
                                </p>
                            </div>
                        </div>

                        <input
                            type="datetime-local"
                            value={nextFollowUpDraft}
                            onChange={(event) => setNextFollowUpDraft(event.target.value)}
                            className="mt-4 w-full rounded-xl border border-[#d7e6df] bg-[#fbfdfb] px-3 py-2.5 text-sm font-semibold text-[#102426] outline-none focus:border-[#1f6f63]"
                        />

                        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                            <button
                                type="button"
                                onClick={saveFollowUp}
                                className="rounded-xl bg-[#173f3f] px-4 py-2.5 text-sm font-black text-white hover:bg-[#102426]"
                            >
                                {followUpSaved ? "Saved" : "Save follow-up"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setNextFollowUpDraft("")}
                                className="rounded-xl bg-[#e7f3ee] px-3 py-2.5 text-sm font-black text-[#173f3f] hover:bg-[#d7e6df]"
                            >
                                Clear
                            </button>
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Actions
                        </h2>

                        <div className="mt-5 flex flex-col gap-3">
                            <Link
                                to={`/admin/leads/${lead.id}/send-properties`}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
                            >
                                <Send className="h-4 w-4" />
                                Send Properties
                            </Link>

                            <Link
                                to={`/r/${lead.token}`}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#f2b84b] px-5 py-3 text-sm font-bold text-[#102426] hover:bg-[#f9d783]"
                            >
                                View Renter Page
                            </Link>

                            <p
                                className={`rounded-2xl px-4 py-3 text-sm font-semibold ${recommendationCount > 0
                                    ? "bg-[#d8efe6] text-[#1f6f63]"
                                    : "bg-[#fff8e6] text-[#8a5b0a]"
                                    }`}
                            >
                                {recommendationCount > 0
                                    ? "Renter page is ready to share."
                                    : "Send properties before sharing the renter page."}
                            </p>

                            <button
                                type="button"
                                onClick={copyRenterLink}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#e7f3ee] px-5 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d8efe6]"
                            >
                                <Copy className="h-4 w-4" />
                                {copiedRenterLink ? "Renter Link Copied" : "Copy Renter Link"}
                            </button>

                            <Link
                                to={`/admin/leads/${lead.id}/message`}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#e7f3ee] px-5 py-3 text-sm font-bold text-[#173f3f] hover:bg-[#d8efe6]"
                            >
                                <MessageSquare className="h-4 w-4" />
                                Message Lead
                            </Link>
                            {isLocalLead && (
                                <button
                                    onClick={deleteLead}
                                    className="inline-flex items-center justify-center rounded-2xl bg-[#fde8df] px-5 py-3 text-sm font-bold text-[#b33818] hover:bg-[#f9d4c6]"
                                >
                                    Delete Local Lead
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Lead Status
                        </h2>

                        <div className="mt-5 grid gap-3">
                            {leadStatuses.map((status) => (
                                <button
                                    key={status}
                                    onClick={() => updateStatus(status)}
                                    className={`rounded-2xl px-4 py-3 text-sm font-bold ${lead.status === status
                                        ? "bg-[#173f3f] text-white"
                                        : "bg-[#e7f3ee] text-[#173f3f] hover:bg-[#d8efe6]"
                                        }`}
                                >
                                    {status}
                                </button>
                            ))}

                            {statusSaved && (
                                <p className="rounded-2xl bg-[#d8efe6] px-4 py-3 text-center text-sm font-bold text-[#1f6f63]">
                                    Status saved
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Lead Quality
                        </h2>

                        <p className="mt-2 text-sm font-semibold text-[#526260]">
                            Track whether this lead is worth the ad spend.
                        </p>

                        <div className="mt-5 grid grid-cols-2 gap-3">
                            {leadQualities.map((quality) => (
                                <button
                                    key={quality}
                                    onClick={() => updateQuality(quality)}
                                    className={`rounded-2xl px-4 py-3 text-sm font-bold ${((lead.quality || "New") === quality)
                                        ? "bg-[#173f3f] text-white"
                                        : "bg-[#e7f3ee] text-[#173f3f] hover:bg-[#d8efe6]"
                                        }`}
                                >
                                    {quality}
                                </button>
                            ))}
                        </div>

                        {qualitySaved && (
                            <p className="mt-3 rounded-2xl bg-[#d8efe6] px-4 py-3 text-center text-sm font-bold text-[#1f6f63]">
                                Quality saved
                            </p>
                        )}
                    </div>

                    <div className="rounded-3xl border border-[#d7e6df] bg-white p-6 shadow-sm">
                        <h2 className="text-2xl font-black text-[#102426]">
                            Assignment
                        </h2>

                        <div className="mt-5 space-y-3">
                            <div className="rounded-2xl bg-[#f5f8f1] p-4">
                                <label className="text-sm font-semibold text-[#526260]">
                                    Assigned To
                                </label>

                                <input
                                    type="text"
                                    value={assignedToDraft}
                                    onChange={(event) => setAssignedToDraft(event.target.value)}
                                    placeholder="Jalen McNeal"
                                    className="mt-2 w-full rounded-2xl border border-[#d7e6df] bg-white px-4 py-3 font-bold text-[#102426] outline-none focus:border-[#1f6f63]"
                                />

                                <button
                                    onClick={saveAssignment}
                                    className="mt-3 w-full rounded-2xl bg-[#173f3f] px-5 py-3 text-sm font-bold text-white hover:bg-[#102426]"
                                >
                                    Save Assignment
                                </button>

                                {assignmentSaved && (
                                    <p className="mt-3 rounded-2xl bg-[#d8efe6] px-4 py-3 text-center text-sm font-bold text-[#1f6f63]">
                                        Assignment saved
                                    </p>
                                )}
                            </div>

                            <SimpleRow label="Source" value={lead.source} />
                            {lead.sourcePropertyName && (
                                <SimpleRow label="Source Property" value={lead.sourcePropertyName} />
                            )}
                            {trackingRows.length > 0 && (
                                <div className="rounded-2xl bg-[#e7f3ee] p-4 ring-1 ring-[#d7e6df]">
                                    <p className="text-sm font-black text-[#173f3f]">
                                        Ad Tracking
                                    </p>

                                    <div className="mt-3 space-y-3">
                                        {trackingRows.map(([label, value]) => (
                                            <div key={label}>
                                                <p className="text-xs font-bold uppercase tracking-wide text-[#1f6f63]">
                                                    {label}
                                                </p>
                                                <p className="mt-1 break-words text-sm font-semibold text-[#102426]">
                                                    {value}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <SimpleRow label="Last Touch" value={lead.lastTouch} />
                            <div className="rounded-2xl bg-[#f5f8f1] p-4">
                                <p className="text-sm font-semibold text-[#526260]">Priority</p>

                                <div className="mt-3 grid grid-cols-3 gap-2">
                                    {["Low", "Medium", "High"].map((priority) => (
                                        <button
                                            key={priority}
                                            onClick={() => updatePriority(priority)}
                                            className={`rounded-xl px-3 py-2 text-sm font-bold ${lead.priority === priority
                                                ? "bg-[#173f3f] text-white"
                                                : "bg-white text-[#173f3f] hover:bg-[#e7f3ee]"
                                                }`}
                                        >
                                            {priority}
                                        </button>
                                    ))}
                                </div>

                                {prioritySaved && (
                                    <p className="mt-3 rounded-2xl bg-[#d8efe6] px-4 py-3 text-center text-sm font-bold text-[#1f6f63]">
                                        Priority saved
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    );
}

function RenterResponseMetric({ label, value }) {
    return (
        <div className="bg-[#f8fbf8] px-3 py-3 text-center sm:px-4">
            <p className="text-[10px] font-black uppercase text-[#526260]">{label}</p>
            <p className="mt-1 text-xl font-black text-[#102426]">{value}</p>
        </div>
    );
}

function InfoCard({ icon: Icon, label, value }) {
    return (
        <div className="rounded-2xl bg-[#f5f8f1] p-4">
            <Icon className="h-5 w-5 text-[#173f3f]" />
            <p className="mt-3 text-sm font-semibold text-[#526260]">{label}</p>
            <p className="mt-1 font-black text-[#102426]">{value}</p>
        </div>
    );
}

function ContactRow({ icon: Icon, label, value }) {
    return (
        <div className="flex items-center gap-3 rounded-2xl bg-[#f5f8f1] p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white">
                <Icon className="h-5 w-5 text-[#173f3f]" />
            </div>

            <div>
                <p className="text-sm font-semibold text-[#526260]">{label}</p>
                <p className="font-black text-[#102426]">{value}</p>
            </div>
        </div>
    );
}

function SimpleRow({ label, value }) {
    return (
        <div className="flex justify-between gap-4 rounded-2xl bg-[#f5f8f1] p-4">
            <span className="text-sm font-semibold text-[#526260]">{label}</span>
            <span className="text-right text-sm font-black text-[#102426]">
                {value}
            </span>
        </div>
    );
}

function getStatusClasses(status) {
    if (status === "New Lead") return "bg-[#d8efe6] text-[#1f6f63]";
    if (status === "Contacted") return "bg-[#e7f3ee] text-[#173f3f]";
    if (status === "Tour Needed") return "bg-[#fff8e6] text-[#8a5b0a]";
    if (status === "Recommendation Sent") return "bg-[#e7f3ee] text-[#173f3f]";

    return "bg-[#e7f3ee] text-[#526260]";
}

function getPriorityClasses(priority) {
    if (priority === "High") return "bg-[#fde8df] text-[#b33818]";
    if (priority === "Medium") return "bg-[#fff8e6] text-[#8a5b0a]";
    if (priority === "Low") return "bg-[#e7f3ee] text-[#526260]";

    return "bg-[#e7f3ee] text-[#526260]";
}

function getRecommendationViewDescription(event) {
    const propertyCount = event.metadata?.recommendedPropertyCount || 0;
    const floorPlanCount = event.metadata?.recommendedFloorPlanCount || 0;
    const propertyLabel =
        propertyCount === 1 ? "1 recommended property" : `${propertyCount} recommended properties`;
    const floorPlanLabel =
        floorPlanCount === 1 ? "1 floor plan" : `${floorPlanCount} floor plans`;

    if (floorPlanCount > 0) {
        return `Renter opened the recommendation link with ${propertyLabel} and ${floorPlanLabel}.`;
    }

    return `Renter opened the recommendation link with ${propertyLabel}.`;
}

function getActivityCategoryClasses(category) {
    if (category === "Renter") return "bg-[#fff8e6] text-[#8a5b0a]";
    if (category === "Tours") return "bg-[#d8efe6] text-[#1f6f63]";
    if (category === "Admin") return "bg-[#e7f3ee] text-[#526260]";

    return "bg-[#e7f3ee] text-[#526260]";
}

function mapLeadEventToActivity(event) {
    if (["renter_link_opened", "recommendation_page_viewed"].includes(event.eventType)) {
        return {
            id: `renter-link-opened-${event.id}`,
            title: "Recommendation page viewed",
            description: getRecommendationViewDescription(event),
            createdAt: event.createdAt,
            category: "Renter",
        };
    }

    if (event.eventType === "renter_property_feedback") {
        const interested = event.metadata?.status === "interested";
        const undecided = event.metadata?.status === "undecided";
        return {
            id: `renter-property-feedback-${event.id}`,
            title: undecided
                ? "Property decision cleared"
                : interested
                    ? "Property marked interested"
                    : "Property declined",
            description: undecided
                ? `${event.propertyName || "Property"} was returned to undecided.`
                : interested
                    ? `${event.propertyName || "Property"} was added to the renter's shortlist.`
                    : `${event.propertyName || "Property"} was not a fit${event.metadata?.reason ? `: ${event.metadata.reason}` : "."}`,
            createdAt: event.createdAt,
            category: "Renter",
        };
    }

    if (event.eventType === "renter_floor_plan_selection") {
        return {
            id: `renter-floor-plan-${event.id}`,
            title: event.metadata?.selected
                ? "Floor plan shortlisted"
                : "Floor plan removed",
            description: `${event.metadata?.floorPlanName || "Floor plan"} at ${event.propertyName || "the property"} was ${event.metadata?.selected ? "selected" : "removed"}.`,
            createdAt: event.createdAt,
            category: "Renter",
        };
    }

    if (event.eventType === "renter_question_submitted") {
        return {
            id: `renter-question-${event.id}`,
            title: "Renter asked a question",
            description: `${event.propertyName || "Recommendation"}: ${event.metadata?.question || "Question submitted."}`,
            createdAt: event.createdAt,
            category: "Renter",
        };
    }

    return null;
}

function buildRenterResponseSummary(events) {
    const latestPropertyDecisions = new Map();
    const latestFloorPlanDecisions = new Map();
    const questions = [];

    (events || []).forEach((event) => {
        if (
            event.eventType === "renter_property_feedback" &&
            event.propertyId &&
            !latestPropertyDecisions.has(event.propertyId)
        ) {
            latestPropertyDecisions.set(event.propertyId, event);
        }

        if (event.eventType === "renter_floor_plan_selection") {
            const key = `${event.propertyId}:${event.metadata?.floorPlanId || event.metadata?.floorPlanName}`;
            if (!latestFloorPlanDecisions.has(key)) {
                latestFloorPlanDecisions.set(key, event);
            }
        }

        if (event.eventType === "renter_question_submitted") questions.push(event);
    });

    const propertyDecisions = [...latestPropertyDecisions.values()];
    const interested = propertyDecisions.filter(
        (event) => event.metadata?.status === "interested"
    );
    const declined = propertyDecisions.filter(
        (event) => event.metadata?.status === "not_for_me"
    );
    const floorPlans = [...latestFloorPlanDecisions.values()].filter(
        (event) => event.metadata?.selected
    );

    return {
        interested,
        declined,
        floorPlans,
        questions,
        total: interested.length + declined.length + floorPlans.length + questions.length,
    };
}

function formatActivityDate(dateValue) {
    if (!dateValue) return "Recently";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return dateValue;
    }

    return date.toLocaleString();
}

function toDateTimeLocalValue(dateValue) {
    if (!dateValue) return "";
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return "";

    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
