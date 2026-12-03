import { ArrowRight, BadgeCheck, ChevronDown, ChevronUp, DollarSign, FileText, Ruler, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { getPropertyPrimaryImage } from "../../data/propertySearchData";
import {
  formatAvailability as formatAvailabilityLabel,
  sanitizeRentValue,
} from "../../utils/displayFormatters";

const COMPARE_TABS = [
  {
    label: "Properties",
    displayLabel: "Properties",
    helper: "Saved",
    emptyText: "Start",
  },
  {
    label: "Floor Plans",
    displayLabel: "Plans",
    helper: "Exact",
    emptyText: "Add",
  },
  {
    label: "Compare",
    displayLabel: "Compare",
    helper: "Chart",
    emptyText: "Review",
  },
];

const FLOOR_PLAN_SCROLL_TARGET_KEY = "bma-scroll-target";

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

export default function CompareSavedOptionsPanel({
  activeTab,
  compareDetailMode,
  compareDetailRows,
  compareFloorPlanRows,
  formatBedroomLabel,
  getSearchDealScore,
  isCompact = false,
  isMobileModal = false,
  onClearCompare,
  onRemoveFloorPlan,
  onRemoveProperty,
  onBeforeFloorPlanNavigation,
  propertyCompareRows,
  setActiveTab,
}) {
  return (
    <div
      className={
        isCompact
          ? "rounded-none bg-transparent"
          : "mt-6 rounded-3xl border border-[#d7e6df] bg-white p-3 shadow-sm sm:p-5"
      }
    >
      {!isCompact && !isMobileModal && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-black text-[#1f6f63]">
              Your compare list
            </p>
            <h2 className="mt-1 text-xl font-black text-[#102426] sm:text-2xl">
              Compare apartments side by side
            </h2>
            <p className="mt-1 text-sm font-semibold text-[#526260]">
              This is where every property you tap Compare will land. Review rent, specials, and floor plans before you tour.
            </p>
          </div>
          <button
            type="button"
            onClick={onClearCompare}
            className="inline-flex min-w-max flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#f4b6aa] bg-[#fff0ea]/80 px-2.5 py-1.5 text-[11px] font-black !text-[#b42318] hover:bg-[#fde1d9] hover:!text-[#8f1d15]"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Clear all</span>
          </button>
        </div>
      )}

      <CompareDecisionSummary
        rows={compareDetailRows}
        floorPlanCount={compareFloorPlanRows.length}
        propertyCount={propertyCompareRows.length}
        isCompact={isCompact}
        onBeforeFloorPlanNavigation={onBeforeFloorPlanNavigation}
      />

      {isMobileModal && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={onClearCompare}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#f4b6aa] bg-[#fff0ea]/80 px-2.5 py-1.5 text-[11px] font-black !text-[#b42318] hover:bg-[#fde1d9] hover:!text-[#8f1d15]"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Clear all</span>
          </button>
        </div>
      )}

      <div
        className={
          isCompact
            ? "mt-2 grid grid-cols-3 gap-1 rounded-xl bg-[#e7f3ee] p-1 ring-1 ring-[#a9cfc2]"
            : "mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-[#e7f3ee] p-1 ring-1 ring-[#a9cfc2]"
        }
      >
        {COMPARE_TABS.map((tab) => {
          const count =
            tab.label === "Floor Plans"
              ? compareFloorPlanRows.length
              : tab.label === "Properties"
                ? propertyCompareRows.length
                : compareDetailRows.length;

          return (
            <button
              key={tab.label}
              type="button"
              aria-pressed={activeTab === tab.label}
              onClick={() => setActiveTab(tab.label)}
              className={`min-w-0 rounded-xl text-center font-black transition ${
                isCompact ? "px-1.5 py-1.5" : "px-2 py-2 sm:px-3 sm:py-2.5"
              } ${
                activeTab === tab.label
                  ? "bg-[#173f3f] text-white shadow-sm"
                  : "text-[#173f3f] hover:bg-white/70"
              }`}
            >
              <span className="flex min-w-0 items-center justify-center gap-1.5">
                <span
                  className={`truncate leading-tight ${
                    isCompact ? "text-[10px]" : "text-xs sm:text-sm"
                  } ${
                    activeTab === tab.label
                      ? "text-white"
                      : "text-[#173f3f]"
                  }`}
                >
                  {tab.displayLabel}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center justify-center rounded-full font-black ${
                    activeTab === tab.label
                      ? "bg-white/90 text-[#173f3f]"
                      : "bg-white text-[#526260] ring-1 ring-[#d7e6df]"
                  } ${
                    isCompact
                      ? "h-4 min-w-4 px-1 text-[8px]"
                      : "h-5 min-w-5 px-1.5 text-[10px]"
                  }`}
                >
                  {count}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === "Floor Plans" && (
        <CompareFloorPlanTab
          rows={compareFloorPlanRows}
          formatBedroomLabel={formatBedroomLabel}
          isCompact={isCompact}
          onRemove={onRemoveFloorPlan}
        />
      )}

      {activeTab === "Properties" && (
        <ComparePropertiesTab
          rows={propertyCompareRows}
          getSearchDealScore={getSearchDealScore}
          isCompact={isCompact}
          isMobileModal={isMobileModal}
          onBeforeFloorPlanNavigation={onBeforeFloorPlanNavigation}
          onRemove={onRemoveProperty}
        />
      )}

      {activeTab === "Compare" && (
        <CompareDetailsTab
          rows={compareDetailRows}
          mode={compareDetailMode}
          isCompact={isCompact}
          onBeforeFloorPlanNavigation={onBeforeFloorPlanNavigation}
        />
      )}
    </div>
  );
}

function CompareDecisionSummary({
  rows,
  floorPlanCount,
  propertyCount,
  isCompact,
  onBeforeFloorPlanNavigation,
}) {
  const [isLocatorPickExpanded, setIsLocatorPickExpanded] = useState(false);

  if (rows.length === 0) return null;

  const lowestRentRow = rows
    .map((row) => ({
      ...row,
      rentNumber: parseCompareMoney(row.effectiveRent || row.normalRent),
    }))
    .filter((row) => row.rentNumber > 0)
    .sort((firstRow, secondRow) => firstRow.rentNumber - secondRow.rentNumber)[0];
  const locatorScoreRows = getLocatorScoreRows(rows);
  const locatorScoreRow = locatorScoreRows[0];
  const runnerUpRow = locatorScoreRows.find((row) => row.id !== locatorScoreRow?.id);
  const bestSpecialRow = rows.find((row) => isMeaningfulCompareSpecial(row.special));
  const selectedCount = floorPlanCount + propertyCount;
  const selectedSummary =
    floorPlanCount +
    " floor plan" +
    (floorPlanCount === 1 ? "" : "s") +
    " • " +
    propertyCount +
    " propert" +
    (propertyCount === 1 ? "y" : "ies");
  const hasLocatorPick = Boolean(locatorScoreRow);
  const locatorPickRow = locatorScoreRow || lowestRentRow || bestSpecialRow || rows[0];
  const locatorPickLink = locatorPickRow?.linkTo || "/properties";
  const locatorPickTitle = hasLocatorPick
    ? getCompareOptionTitle(locatorPickRow)
    : "Add floor plans to unlock your BMA pick";
  const locatorPickDescription = hasLocatorPick
    ? "BMA scores selected floor plans by after-special rent, listed rent, value per square foot, availability, and special strength."
    : "Choose exact layouts so the comparison can rank real rent, size, specials, and availability.";
  const recommendationSentence = hasLocatorPick
    ? "Tour this one first. It has the strongest mix of price, space, special, and availability."
    : "Choose exact layouts and BMA will rank the strongest option for you.";
  const compactRecommendationSentence = hasLocatorPick
    ? "Tour this one first."
    : "Add floor plans to rank your best option.";
  const locatorPickReason = hasLocatorPick
    ? getLocatorPickReason(locatorPickRow, locatorScoreRows, lowestRentRow, bestSpecialRow)
    : "Exact floor plans needed";
  const locatorPickChips = hasLocatorPick
    ? [
        {
          label: "After special",
          value: formatCompareRentValue(locatorPickRow.effectiveRent || locatorPickRow.normalRent || "Verify"),
          icon: DollarSign,
        },
        {
          label: "Listed",
          value: formatCompareRentValue(locatorPickRow.normalRent || "Verify"),
          icon: FileText,
        },
        {
          label: "Value",
          value: "$" + locatorPickRow.rentPerSqft.toFixed(2) + "/sq ft",
          icon: Ruler,
        },
        isMeaningfulCompareSpecial(locatorPickRow.special)
          ? {
              label: "Special",
              value: locatorPickRow.special,
              icon: Sparkles,
            }
          : null,
      ].filter(Boolean)
    : [
        {
          label: "Selected",
          value: selectedSummary,
          icon: BadgeCheck,
        },
        {
          label: "Next step",
          value: "Choose exact layouts",
          icon: ArrowRight,
        },
      ];
  const visibleLocatorPickChips = isLocatorPickExpanded
    ? locatorPickChips
    : locatorPickChips.slice(0, isCompact ? 2 : 3);
  const standOutItems = hasLocatorPick
    ? [
        {
          label: "Best overall locator score",
          text: "Strongest mix of rent, size, availability, and special strength."
        },
        isMeaningfulCompareSpecial(locatorPickRow.special)
          ? {
              label: "Current special",
              text: locatorPickRow.special,
            }
          : bestSpecialRow
            ? {
                label: "Strongest special",
                text: bestSpecialRow.special,
              }
            : null,
        lowestRentRow
          ? {
              label: "Lowest after-special rent",
              text: formatCompareRentValue(lowestRentRow.effectiveRent || lowestRentRow.normalRent || "Verify pricing"),
            }
          : null,
      ].filter(Boolean)
    : [
        {
          label: "Needs exact floor plans",
          text: "Pick a layout so BMA can compare real rent, size, and specials.",
        },
        bestSpecialRow
          ? {
              label: "Strongest special so far",
              text: bestSpecialRow.special,
            }
          : null,
      ].filter(Boolean);

  return (
    <section
      className={
        isCompact
          ? `mt-2 overflow-hidden rounded-xl bg-white shadow-sm ${hasLocatorPick ? "ring-2 ring-[#f2b84b]" : "ring-1 ring-[#d7e6df]"}`
          : `mt-4 overflow-hidden rounded-2xl bg-white shadow-sm ${hasLocatorPick ? "ring-2 ring-[#f2b84b]" : "ring-1 ring-[#d7e6df]"}`
      }
    >
      <div
        className={
          isCompact
            ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-[#102426] px-3 py-2.5"
            : "grid gap-3 bg-[#102426] px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
        }
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={isCompact ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f2b84b]" : "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f2b84b]"}>
            <Sparkles className={isCompact ? "h-4 w-4 text-[#102426]" : "h-5 w-5 text-[#102426]"} />
          </span>
          <div className="min-w-0">
            <p className={isCompact ? "text-sm font-black text-white" : "text-lg font-black text-white"}>
              {hasLocatorPick ? "BMA Pick" : "BMA recommendation"}
            </p>
            <p className={isCompact ? "truncate text-[10px] font-bold text-white/75" : "truncate text-xs font-bold text-white/75"}>
              {hasLocatorPick ? "Recommended first tour • " : ""}{selectedCount} selected • {selectedSummary}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={isLocatorPickExpanded}
          onClick={() => setIsLocatorPickExpanded((isExpanded) => !isExpanded)}
          className={isCompact ? "inline-flex min-h-8 shrink-0 items-center justify-center gap-1 rounded-lg bg-[#173f3f] px-2.5 py-1.5 text-[10px] font-black !text-white ring-1 ring-white/35 hover:bg-[#1f6f63] hover:!text-white" : "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#173f3f] px-3 py-2 text-center text-xs font-black !text-white ring-1 ring-white/35 hover:bg-[#1f6f63] hover:!text-white"}
        >
          <span className="!text-white">{isCompact ? (isLocatorPickExpanded ? "Less" : "Why?") : isLocatorPickExpanded ? "Show less" : "Why this pick?"}</span>
          {isLocatorPickExpanded ? (
            <ChevronUp className={isCompact ? "h-3 w-3 !text-white" : "h-4 w-4 !text-white"} />
          ) : (
            <ChevronDown className={isCompact ? "h-3 w-3 !text-white" : "h-4 w-4 !text-white"} />
          )}
        </button>
      </div>

      <div
        className={
          isCompact
            ? "grid gap-3 p-3"
            : "grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(190px,auto)] lg:items-start"
        }
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#fff8e6] px-2.5 py-1 text-[10px] font-black uppercase text-[#8a5b0a] ring-1 ring-[#f2d08a]">
              {hasLocatorPick ? "Recommended first tour" : "Needs floor plan"}
            </span>
          </div>

          <h3 className={isCompact ? "mt-2 text-lg font-black leading-tight text-[#102426]" : "mt-2 text-xl font-black leading-tight text-[#102426] sm:text-2xl"}>
            {locatorPickTitle}
          </h3>
          <p className={isCompact ? "mt-1.5 text-xs font-bold leading-5 text-[#173f3f]" : "mt-2 max-w-2xl text-sm font-bold leading-6 text-[#173f3f]"}>
            {isCompact ? compactRecommendationSentence : recommendationSentence}
          </p>
          <div className={isCompact ? "mt-2 inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[#e7f3ee] px-2.5 py-1.5 text-[11px] font-black text-[#173f3f] ring-1 ring-[#a9cfc2]" : "mt-3 inline-flex max-w-full items-center gap-2 rounded-xl bg-[#e7f3ee] px-3 py-2 text-xs font-black text-[#173f3f] ring-1 ring-[#a9cfc2]"}>
            <BadgeCheck className={isCompact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} aria-hidden="true" />
            <span className="truncate">{locatorPickReason}</span>
          </div>
          {isLocatorPickExpanded && (
            <p className={isCompact ? "mt-1 text-xs font-semibold leading-5 text-[#526260]" : "mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#526260]"}>
              {locatorPickDescription}
            </p>
          )}

          <div className={isCompact ? "mt-3 grid grid-cols-2 gap-1.5" : "mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"}>
            {visibleLocatorPickChips.map((chip) => {
              const ChipIcon = chip.icon;

              return (
                <div
                  key={chip.label}
                  className={isCompact ? "min-w-0 rounded-lg bg-[#f5f8f1] px-2 py-1.5 ring-1 ring-[#d7e6df]" : "min-w-0 rounded-xl bg-[#f5f8f1] px-3 py-2 ring-1 ring-[#d7e6df]"}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={isCompact ? "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[#1f6f63] ring-1 ring-[#d7e6df]" : "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[#1f6f63] ring-1 ring-[#d7e6df]"}>
                      <ChipIcon className={isCompact ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className={isCompact ? "block text-[8px] font-black uppercase text-[#526260]" : "block text-[9px] font-black uppercase text-[#526260]"}>
                        {chip.label}
                      </span>
                      <span className={isCompact ? "mt-0.5 block truncate text-[11px] font-black text-[#102426]" : "mt-0.5 block min-w-0 truncate text-xs font-black text-[#102426] sm:max-w-[14rem] sm:text-sm"}>
                        {chip.value}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {hasLocatorPick && runnerUpRow && !isCompact && (
            <div className={isCompact ? "mt-2 rounded-lg bg-[#f5f8f1] px-2.5 py-2 ring-1 ring-[#d7e6df]" : "mt-3 rounded-xl bg-[#f5f8f1] px-3 py-2.5 ring-1 ring-[#d7e6df]"}>
              <p className={isCompact ? "text-[9px] font-black uppercase text-[#526260]" : "text-[10px] font-black uppercase text-[#526260]"}>
                Also worth checking
              </p>
              <p className={isCompact ? "mt-0.5 truncate text-[11px] font-black text-[#173f3f]" : "mt-0.5 truncate text-xs font-black text-[#173f3f]"}>
                {getCompareOptionTitle(runnerUpRow)}
              </p>
            </div>
          )}

          {isLocatorPickExpanded && (
            <div className={isCompact ? "mt-3 grid gap-2 rounded-xl bg-[#f5f8f1] p-3 ring-1 ring-[#d7e6df]" : "mt-4 grid gap-3 rounded-2xl bg-[#f5f8f1] p-4 ring-1 ring-[#d7e6df] sm:grid-cols-3"}>
              {standOutItems.slice(0, 3).map((item) => (
                <div key={item.label} className="flex min-w-0 gap-2">
                  <BadgeCheck className={isCompact ? "mt-0.5 h-4 w-4 shrink-0 text-[#1f6f63]" : "mt-0.5 h-5 w-5 shrink-0 text-[#1f6f63]"} />
                  <div className="min-w-0">
                    <p className={isCompact ? "text-[11px] font-black text-[#173f3f]" : "text-xs font-black text-[#173f3f]"}>
                      {item.label}
                    </p>
                    <p className={isCompact ? "mt-0.5 line-clamp-2 text-[10px] font-semibold leading-4 text-[#526260]" : "mt-1 line-clamp-2 text-xs font-semibold leading-5 text-[#526260]"}>
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={isCompact ? "grid gap-1.5" : "grid gap-2"}>
          <Link
            to={locatorPickLink}
            onClick={() => {
              if (locatorPickLink.includes("floor-plans")) {
                rememberFloorPlanSectionTarget();
              }
              onBeforeFloorPlanNavigation?.();
            }}
            className={isCompact ? "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#173f3f] px-3 py-2 text-xs font-black !text-white shadow-sm hover:bg-[#102426] hover:!text-white" : "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#173f3f] px-4 py-3 text-sm font-black !text-white shadow-sm hover:bg-[#102426] hover:!text-white"}
          >
            <span>{hasLocatorPick ? "View pick" : "Add floor plan"}</span>
            <ArrowRight className={isCompact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </Link>
          <Link
            to="/start"
            className={isCompact ? "inline-flex min-h-9 items-center justify-center rounded-lg bg-white px-3 py-2 text-[11px] font-black text-[#173f3f] ring-1 ring-[#a9cfc2] hover:bg-[#f5f8f1]" : "inline-flex min-h-10 items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-black text-[#173f3f] ring-1 ring-[#a9cfc2] hover:bg-[#f5f8f1]"}
          >
            Ask locator
          </Link>
        </div>
      </div>
    </section>
  );
}

function getCompareOptionTitle(row) {
  if (!row) return "Selected option";

  return [row.title, row.propertyName ? "at " + row.propertyName : ""]
    .filter(Boolean)
    .join(" ");
}
function CompareFloorPlanTab({ rows, formatBedroomLabel, isCompact, onRemove }) {
  if (rows.length === 0) {
    return (
      <CompareEmptyState text="No floor plans selected yet. Open a property and tap Compare Floor Plan on the layouts you want to compare." />
    );
  }

  return (
    <div className={isCompact ? "mt-2.5 grid gap-1.5" : "mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"}>
      {rows.map((row) => {
        const hasSpecial = Boolean(row.special && row.special !== "No special listed");

        return (
        <div
          key={row.compareKey}
          className={
            isCompact
              ? "rounded-xl bg-white p-2.5 ring-1 ring-[#d7e6df]"
              : "rounded-2xl bg-[#f5f8f1] p-4 ring-1 ring-[#d7e6df]"
          }
        >
          <div className={isCompact ? "flex gap-2" : "flex gap-3"}>
            <img
              src={row.image || getPropertyPrimaryImage(row.property || {})}
              alt={`${row.floorPlanName} floor plan`}
              className={`${isCompact ? "h-14 w-16 rounded-lg" : "h-20 w-24 rounded-xl"} shrink-0 bg-white object-cover ring-1 ring-[#d7e6df]`}
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={`${isCompact ? "text-xs" : "text-sm"} truncate font-black text-[#102426]`}>
                    {row.floorPlanName}
                  </p>
                  <p className={`${isCompact ? "text-[11px]" : "text-xs"} mt-0.5 truncate font-bold text-[#526260]`}>
                    {row.propertyName}
                  </p>
                </div>

                {!isCompact && (
                  <button
                    type="button"
                    onClick={() => onRemove(row)}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#f4b6aa] bg-[#fff0ea]/80 px-3 py-1 text-xs font-black !text-[#b42318] hover:bg-[#fde1d9] hover:!text-[#8f1d15]"
                  >
                    <Trash2 className="h-3 w-3 shrink-0" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              <p className={`${isCompact ? "mt-0.5 line-clamp-1 text-[11px] leading-4" : "mt-2 text-xs"} font-semibold text-[#526260]`}>
                {formatBedroomLabel(row.beds, row.floorPlanName)} • {row.baths || "Baths not listed"} ba •{" "}
                {row.sqft || "Sq ft not listed"} sq ft
              </p>
            </div>
          </div>

          {hasSpecial && (
            <div className={`${isCompact ? "mt-1.5 rounded-lg bg-[#fff8e6] px-2 py-1.5 ring-1 ring-[#f2d08a]" : "mt-3"}`}>
              <p className={`${isCompact ? "line-clamp-1 text-[11px] leading-4" : "truncate text-xs"} font-black text-[#8a5b0a]`}>
                {row.special}
              </p>
              {isCompact && (
                <p className="mt-0.5 truncate text-[10px] font-bold text-[#526260]">
                  {formatAvailabilityLabel(row.available) || "Availability not listed"}
                </p>
              )}
            </div>
          )}

          <div className={`${isCompact ? "mt-1.5 gap-1.5" : "mt-3 gap-2"} grid grid-cols-2`}>
            <CompareTile label="Listed" value={row.rent || "Contact"} isCompact={isCompact} />
            <CompareTile
              label="Estimated"
              value={row.effectiveRent || row.rent || "Contact"}
              highlight
              isCompact={isCompact}
            />
          </div>

          {isCompact && !hasSpecial && (
            <p className="mt-1.5 truncate text-[10px] font-bold text-[#526260]">
              {formatAvailabilityLabel(row.available) || "Availability not listed"}
            </p>
          )}

          <div className={`${isCompact ? "mt-1.5 grid grid-cols-2 gap-1.5" : "mt-3 grid gap-2 sm:grid-cols-2"}`}>
            <Link
              to={`/properties/${row.propertyId}`}
              className={`${isCompact ? "rounded-lg px-2 py-1.5 text-[11px]" : "rounded-xl px-3 py-2 text-xs"} bg-[#173f3f] text-center font-black text-white hover:bg-[#102426]`}
            >
              View property
            </Link>
            {isCompact ? (
              <button
                type="button"
                onClick={() => onRemove(row)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#f4b6aa] bg-[#fff0ea]/80 px-2 py-1.5 text-center text-[11px] font-black !text-[#b42318] hover:bg-[#fde1d9] hover:!text-[#8f1d15]"
              >
                <Trash2 className="h-3 w-3 shrink-0" />
                <span>Remove</span>
              </button>
            ) : (
              <span className="rounded-xl bg-white px-3 py-2 text-center text-xs font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
                {formatAvailabilityLabel(row.available) || "Availability not listed"}
              </span>
            )}
          </div>
        </div>
        );
      })}
    </div>
  );
}

function ComparePropertiesTab({
  rows,
  getSearchDealScore,
  isCompact,
  isMobileModal,
  onBeforeFloorPlanNavigation,
  onRemove,
}) {
  if (rows.length === 0) {
    return <CompareEmptyState text="No properties selected yet. Tap Compare on properties you want to save side by side." />;
  }

  const isSmallCard = isCompact || isMobileModal;

  return (
    <div className={isSmallCard ? "mt-2.5" : "mt-4"}>
      <div className={isSmallCard ? "grid gap-2" : "grid gap-3 md:grid-cols-2 xl:grid-cols-3"}>
        {rows.map(({ property, priceSummary }) => {
          const floorPlanCount = property.floorPlanCount || 0;
          const hasFloorPlans = floorPlanCount > 0;
          const hasSpecial = isMeaningfulCompareSpecial(priceSummary.specialLabel);
          const propertyLocation =
            property.area || property.neighborhood || property.city || "Dallas area";
          const actionButtonClass = `${isSmallCard ? "rounded-lg px-2 py-1.5 text-[11px]" : "rounded-xl px-3 py-2 text-xs"} flex min-h-9 items-center justify-center whitespace-nowrap text-center font-black leading-none`;
          const selectedPlanLabel =
            floorPlanCount === 1
              ? "1 selected floor plan"
              : floorPlanCount + " selected floor plans";

          return (
            <div
              key={property.id}
              className={
                isSmallCard
                  ? "min-w-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-[#d7e6df]"
                  : "min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#d7e6df]"
              }
            >
              <div className={isSmallCard ? "grid grid-cols-[70px_minmax(0,1fr)] gap-2 p-2.5" : "grid grid-cols-[92px_minmax(0,1fr)] gap-3 p-3"}>
                <img
                  alt={property.name}
                  loading="lazy"
                  decoding="async"
                  className={`${isSmallCard ? "h-[70px] w-[70px] rounded-lg" : "h-[92px] w-[92px] rounded-xl"} bg-[#f5f8f1] object-cover ring-1 ring-[#d7e6df]`}
                  src={getPropertyPrimaryImage(property)}
                />

                <div className="grid min-w-0 content-start gap-1.5">
                  <div className="min-w-0">
                    <p className={`${isSmallCard ? "text-xs" : "text-sm"} truncate font-black text-[#102426]`}>
                      {property.name}
                    </p>
                    <p className={`${isSmallCard ? "text-[11px]" : "text-xs"} mt-0.5 truncate font-bold text-[#526260]`}>
                      {propertyLocation}
                    </p>
                  </div>

                  {hasSpecial && (
                    <p className={`${isSmallCard ? "line-clamp-1 text-[11px]" : "line-clamp-2 text-xs"} font-black leading-4 text-[#8a5b0a]`}>
                      {priceSummary.specialLabel}
                    </p>
                  )}

                  <div className={`${isSmallCard ? "text-[10px]" : "text-[11px]"} font-bold leading-4 ${
                    hasFloorPlans ? "text-[#1f6f63]" : "text-[#8a5b0a]"
                  }`}>
                    {hasFloorPlans
                      ? selectedPlanLabel + " • pricing reflects layouts"
                      : "Add a layout for exact comparison"}
                  </div>
                </div>
              </div>

              <div className={`${isSmallCard ? "grid-cols-2 gap-1.5 px-2.5 pb-2.5" : "grid-cols-2 gap-2 px-3 pb-3"} grid`}>
                <CompareTile
                  label="After special"
                  value={priceSummary.effectiveRentLabel}
                  highlight
                  isCompact={isSmallCard}
                />
                <CompareTile
                  label="Listed"
                  value={priceSummary.normalRentLabel}
                  isCompact={isSmallCard}
                />
              </div>

              <div className={`${isSmallCard ? "grid-cols-2 gap-1.5 px-2.5 py-2.5" : "grid-cols-2 gap-2 px-3 py-3"} grid border-t border-[#edf4ef] bg-[#f5f8f1]`}>
                <Link
                  to={getFloorPlansRoute(property.id)}
                  onClick={() => {
                    rememberFloorPlanSectionTarget();
                    onBeforeFloorPlanNavigation?.();
                  }}
                  className={`${actionButtonClass} border border-[#173f3f] bg-[#173f3f] !text-white hover:bg-[#102426] hover:!text-white`}
                >
                  {hasFloorPlans ? "Add another" : "Add floor plan"}
                </Link>
                <button
                  type="button"
                  onClick={() => onRemove(property.id)}
                  className={`${actionButtonClass} gap-1.5 border border-[#f4b6aa] bg-[#fff0ea]/80 !text-[#b42318] hover:bg-[#fde1d9] hover:!text-[#8f1d15]`}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CompareDetailsTab({ rows, mode, isCompact, onBeforeFloorPlanNavigation }) {
  if (rows.length === 0) {
    return <CompareEmptyState text="Choose floor plans or properties to compare exact details." />;
  }

  return (
    <>
      {isCompact && (
        <div className="mt-2.5 grid gap-1.5">
          {rows.map((row) => (
            <div key={row.id} className="rounded-xl bg-white p-2.5 ring-1 ring-[#d7e6df]">
              <div className="flex gap-2">
                <img
                  src={row.image}
                  alt={`${row.title} ${row.type.toLowerCase()} preview`}
                  className="h-20 w-24 shrink-0 rounded-lg bg-[#f5f8f1] object-cover ring-1 ring-[#d7e6df]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-black text-[#102426]">
                    {row.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-bold text-[#526260]">
                    {row.propertyName}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] font-semibold leading-4 text-[#526260]">
                    {row.beds} • {row.baths} • {row.sqft}
                  </p>
                </div>
              </div>

              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <CompareTile label="Listed" value={row.normalRent} isCompact />
                <CompareTile label="Estimated" value={row.effectiveRent} highlight isCompact />
              </div>

              <p className="mt-1.5 line-clamp-1 rounded-lg bg-[#fff8e6] px-2 py-1.5 text-[11px] font-black leading-4 text-[#8a5b0a] ring-1 ring-[#f2d08a]">
                {row.special}
              </p>

              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <p className="truncate rounded-lg bg-[#f5f8f1] px-2 py-1.5 text-center text-[11px] font-black text-[#173f3f] ring-1 ring-[#d7e6df]">
                  {formatAvailabilityLabel(row.availability) || "Availability not listed"}
                </p>
                <Link
                  to={row.linkTo}
                  onClick={() => {
                    rememberFloorPlanSectionTarget();
                    onBeforeFloorPlanNavigation?.();
                  }}
                  className="rounded-lg bg-[#173f3f] px-2 py-1.5 text-center text-[11px] font-black text-white hover:bg-[#102426]"
                >
                  {row.actionLabel || "View"}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {!isCompact && (
      <div className="mt-4 overflow-x-auto rounded-2xl ring-1 ring-[#d7e6df]">
        <table className="min-w-[960px] w-full border-collapse bg-white text-left text-sm">
          <thead className="bg-[#173f3f] text-white">
            <tr>
              {[
                "Option",
                "Type",
                "Beds",
                "Sq ft",
                "Listed",
                "Estimated",
                "Special",
                "Availability",
                "Action",
              ].map((heading) => (
                <th key={heading} className="px-4 py-3 text-xs font-black uppercase">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className={index % 2 === 0 ? "bg-white" : "bg-[#f5f8f1]"}>
                <td className="px-4 py-4 align-top">
                  <div className="flex min-w-[240px] items-center gap-3">
                    <img
                      src={row.image}
                      alt={`${row.title} ${row.type.toLowerCase()} preview`}
                      className="h-20 w-28 shrink-0 rounded-xl bg-[#f5f8f1] object-cover ring-1 ring-[#d7e6df]"
                    />
                    <div className="min-w-0">
                      <p className="max-w-[160px] truncate font-black text-[#102426]">
                        {row.title}
                      </p>
                      <p className="mt-1 max-w-[160px] truncate text-xs font-bold text-[#526260]">
                        {row.propertyName}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4 align-top text-xs font-black uppercase text-[#1f6f63]">
                  {row.type}
                </td>
                <td className="px-4 py-4 align-top font-bold text-[#102426]">
                  {row.beds}
                  <span className="block text-xs font-semibold text-[#526260]">
                    {row.baths}
                  </span>
                </td>
                <td className="px-4 py-4 align-top font-bold text-[#102426]">{row.sqft}</td>
                <td className="px-4 py-4 align-top font-bold text-[#102426]">{formatCompareRentValue(row.normalRent)}</td>
                <td className="px-4 py-4 align-top font-black text-[#1f6f63]">{formatCompareRentValue(row.effectiveRent)}</td>
                <td className="max-w-[210px] px-4 py-4 align-top text-xs font-bold text-[#8a5b0a]">
                  {row.special}
                </td>
                <td className="max-w-[160px] px-4 py-4 align-top text-xs font-semibold text-[#526260]">
                  {formatAvailabilityLabel(row.availability) || "Availability not listed"}
                </td>
                <td className="px-4 py-4 align-top">
                  <Link
                    to={row.linkTo}
                    onClick={() => {
                      rememberFloorPlanSectionTarget();
                      onBeforeFloorPlanNavigation?.();
                    }}
                    className="inline-flex rounded-xl bg-[#173f3f] px-3 py-2 text-xs font-black text-white hover:bg-[#102426]"
                  >
                    {row.actionLabel || "View"}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </>
  );
}

function CompareTile({ label, value, highlight = false, isCompact = false }) {
  const displayLabel =
    label === "Listed" ? "Listed rent" : label === "Estimated" ? "Estimated rent" : label;
  const displayValue = shouldFormatCompareRentLabel(displayLabel)
    ? formatCompareRentValue(value)
    : value;

  return (
    <div
      className={`${isCompact ? "rounded-lg px-2 py-1.5" : "rounded-xl px-3 py-2"} ${
        highlight
          ? "bg-[#e7f3ee] text-[#1f6f63]"
          : "bg-white text-[#173f3f] ring-1 ring-[#d7e6df]"
      }`}
    >
      <p className={`${isCompact ? "text-[8px]" : "text-[10px]"} whitespace-nowrap font-black uppercase`}>{displayLabel}</p>
      <p className={`${isCompact ? "mt-0.5 text-[10px] sm:text-[11px]" : "mt-1 text-xs sm:text-sm"} whitespace-nowrap font-black leading-tight`}>{displayValue}</p>
    </div>
  );
}
function getLocatorPickReason(locatorPickRow, locatorScoreRows, lowestRentRow, bestSpecialRow) {
  if (!locatorPickRow) return "Strongest overall match";

  const lowestValueRow = locatorScoreRows
    .filter((row) => row.rentPerSqft > 0)
    .sort((firstRow, secondRow) => firstRow.rentPerSqft - secondRow.rentPerSqft)[0];
  const strongestSpecialRow = locatorScoreRows
    .filter((row) => row.specialStrength > 0)
    .sort((firstRow, secondRow) => secondRow.specialStrength - firstRow.specialStrength)[0];

  if (lowestRentRow?.id === locatorPickRow.id) return "Lowest after-special rent";
  if (lowestValueRow?.id === locatorPickRow.id) return "Best value per sq ft";
  if (strongestSpecialRow?.id === locatorPickRow.id || bestSpecialRow?.id === locatorPickRow.id) {
    return "Strongest special";
  }
  if (locatorPickRow.availabilityCount > 1) return "Best value with availability";

  return "Strongest overall match";
}

function shouldFormatCompareRentLabel(label) {
  const labelText = String(label || "").toLowerCase();

  return (
    labelText.includes("rent") ||
    labelText.includes("listed") ||
    labelText.includes("estimated") ||
    labelText.includes("effective") ||
    labelText.includes("after special")
  );
}

function formatCompareRentValue(value) {
  const sanitizedValue = sanitizeRentValue(value, "");
  if (!sanitizedValue) return "Contact";

  const textValue = String(sanitizedValue).trim();
  if (textValue.includes("$")) return textValue;
  if (/contact|verify|varies|call|ask/i.test(textValue)) return textValue;

  const formattedText = textValue.replace(/\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d{3,6}(?:\.\d+)?\b/g, (match) => {
    const numberValue = Number(match.replace(/,/g, ""));

    if (!Number.isFinite(numberValue) || numberValue <= 0) return match;

    return "$" + Math.round(numberValue).toLocaleString();
  });

  return formattedText;
}

function getLocatorScoreRows(rows) {
  const candidates = rows
    .filter(isCompareFloorPlanRow)
    .map((row) => {
      const rentNumber = parseCompareMoney(row.effectiveRent || row.normalRent);
      const listedRentNumber = parseCompareMoney(row.normalRent || row.effectiveRent);
      const sqftNumber = parseCompareNumber(row.sqft);

      if (!(rentNumber > 0 && sqftNumber > 0)) return null;

      return {
        ...row,
        rentNumber,
        listedRentNumber,
        sqftNumber,
        rentPerSqft: rentNumber / sqftNumber,
        specialStrength: getCompareSpecialStrength(row.special),
        availabilityCount: getCompareAvailabilityCount(row.availability),
      };
    })
    .filter(Boolean);

  if (candidates.length === 0) return [];

  return candidates
    .map((row) => ({
      ...row,
      locatorScore:
        getLowerNumberScore(row.rentNumber, candidates.map((candidate) => candidate.rentNumber)) * 0.28 +
        getLowerNumberScore(row.rentPerSqft, candidates.map((candidate) => candidate.rentPerSqft)) * 0.24 +
        getHigherNumberScore(row.specialStrength, candidates.map((candidate) => candidate.specialStrength)) * 0.2 +
        getLowerNumberScore(row.listedRentNumber, candidates.map((candidate) => candidate.listedRentNumber)) * 0.12 +
        getHigherNumberScore(row.availabilityCount, candidates.map((candidate) => candidate.availabilityCount)) * 0.08 +
        getHigherNumberScore(row.sqftNumber, candidates.map((candidate) => candidate.sqftNumber)) * 0.08,
    }))
    .sort((firstRow, secondRow) => secondRow.locatorScore - firstRow.locatorScore);
}

function getLowerNumberScore(value, values) {
  const validValues = values.filter((number) => number > 0);
  const minValue = Math.min(...validValues);
  const maxValue = Math.max(...validValues);

  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue)) return 0;
  if (minValue === maxValue) return 100;

  return ((maxValue - value) / (maxValue - minValue)) * 100;
}

function getHigherNumberScore(value, values) {
  const validValues = values.filter((number) => number > 0);
  const minValue = Math.min(...validValues);
  const maxValue = Math.max(...validValues);

  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue)) return 0;
  if (minValue === maxValue) return 100;

  return ((value - minValue) / (maxValue - minValue)) * 100;
}

function getCompareSpecialStrength(value) {
  const specialText = String(value || "").toLowerCase();
  let score = 0;
  const weeksMatch = specialText.match(/(\d+(?:\.\d+)?)\s*(?:week|weeks)/);
  const dollarsMatch = specialText.match(/\$\s*(\d+(?:,\d{3})*(?:\.\d+)?)/);

  if (weeksMatch) score += Number(weeksMatch[1]) * 12;
  if (dollarsMatch) score += Math.min(Number(dollarsMatch[1].replace(/,/g, "")) / 25, 25);
  if (/free/.test(specialText)) score += 10;
  if (/waiv|waived|app|admin|deposit|\$0|zero deposit|no deposit/.test(specialText)) score += 8;

  return score;
}

function getCompareAvailabilityCount(value) {
  const availabilityText = String(value || "").toLowerCase();
  const numericValue = parseCompareNumber(availabilityText);

  if (numericValue > 0) return Math.min(numericValue, 12);
  if (/available|ready|now/.test(availabilityText)) return 1;

  return 0;
}

function isCompareFloorPlanRow(row) {
  const rowType = String(row?.type || "").toLowerCase();

  return (
    rowType.includes("floor plan") ||
    Boolean(row?.floorPlanId || row?.floorPlanName)
  );
}

function parseCompareMoney(value) {
  const numericValue = String(value || "")
    .replace(/,/g, "")
    .match(/\$?\s*(\d+(?:\.\d+)?)/);

  return numericValue ? Number(numericValue[1]) : 0;
}

function parseCompareNumber(value) {
  const numericValue = String(value || "")
    .replace(/,/g, "")
    .match(/(\d+(?:\.\d+)?)/);

  return numericValue ? Number(numericValue[1]) : 0;
}

function isMeaningfulCompareSpecial(value) {
  const specialText = String(value || "").trim().toLowerCase();

  return Boolean(
    specialText &&
      specialText !== "no special listed" &&
      specialText !== "none listed" &&
      specialText !== "special not listed"
  );
}

function CompareEmptyState({ text }) {
  return (
    <p className="mt-4 rounded-2xl bg-[#f5f8f1] p-4 text-sm font-semibold text-[#526260] ring-1 ring-[#d7e6df]">
      {text}
    </p>
  );
}
