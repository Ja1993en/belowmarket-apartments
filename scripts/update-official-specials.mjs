import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERIFIED_SPECIALS = {
  alton: {
    label: "Up to 8 weeks free on select units",
    sourceUrl: "https://www.thealtonoaklawn.com/floorplans/",
    terms: "Apply by December 15, 2026. Select units; restrictions apply.",
    expiresAt: "2026-12-15",
  },
  "ash-at-the-branch": {
    label: "3% rent discount + waived application fee for qualifying employers",
    sourceUrl: "https://www.liveattheash.com/preferred-employer-discount-program/",
    terms: "Only available to qualifying employers and professions.",
  },
  "ava-apartment-homes": {
    label: "2 months free + $99 application and administration fee",
    sourceUrl: "https://www.avadallas.com/floorplans",
    terms: "Limited-time offer; restrictions and eligibility requirements apply.",
  },
  "cedar-at-the-branch": {
    label: "Up to 1 month free rent",
    sourceUrl: "https://www.liveatcedar.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "copper-bishop-arts": {
    label: "Up to 12 weeks free",
    sourceUrl: "https://copperbishoparts.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "inwood-on-the-park": {
    label: "Up to 8 weeks free base rent",
    sourceUrl: "https://inwoodonthepark.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "maa-cathedral-arts": {
    label: "8 weeks free",
    sourceUrl: "https://www.maac.com/texas/dallas/maa-cathedral-arts/",
    terms: "Select homes; restrictions apply.",
  },
  "mirasol-park-lane": {
    label: "Up to 8 weeks free",
    sourceUrl: "https://www.mirasolparklane.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "miro-dallas": {
    label: "4 weeks free base rent on select homes",
    sourceUrl: "https://livemiro.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "mosaic-dallas": {
    label: "8 weeks free on vacant homes + free move with look and lease",
    sourceUrl: "https://www.livemosaicdallas.com/floorplans/",
    terms: "Vacant homes and look-and-lease requirements; restrictions apply.",
  },
  "oak-and-ellum": {
    label: "Up to 6 weeks free base rent",
    sourceUrl: "https://oakandellum.com/floorplans/",
    terms: "Select homes; preferred-employer discount may also be available.",
  },
  "parkview-turtle-creek-by-hanover": {
    label: "6 weeks free + $1,000 off with a 12-month lease",
    sourceUrl: "https://www.parkviewturtlecreek.com/dallas/parkview-turtle-creek-by-hanover/conventional/",
    terms: "12-month lease; select homes and restrictions apply.",
  },
  "sophia-loren": {
    label: "Up to 1 month free rent",
    sourceUrl: "https://www.liveattheloren.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "the-23": {
    label: "Up to 8 weeks free on select homes",
    sourceUrl: "https://www.the23dallas.com/apartments/tx/dallas/floor-plans",
    terms: "Select homes; a separate one-month offer may apply to 12+ month leases.",
  },
  "the-armstrong-at-knox": {
    label: "2 weeks free base rent",
    sourceUrl: "https://thearmstrongatknox.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "the-flynn-at-live-oak": {
    label: "8 weeks free base rent",
    sourceUrl: "https://theflynnliveoak.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "the-monte": {
    label: "Up to 6 weeks free rent",
    sourceUrl: "https://www.liveatthemonte.com/floorplans/",
    terms: "Select homes; restrictions apply.",
  },
  "the-statler-residences": {
    label: "$1,000 look-and-lease special + up to 6 weeks free",
    sourceUrl: "https://statlerresidences.com/floorplans/",
    terms: "Look-and-lease and select-home restrictions apply.",
  },
  "trinity-singleton": {
    label: "10 weeks free with a 16+ month lease",
    sourceUrl: "https://www.thetrinitydallas.com/floorplans/",
    terms: "16-month or longer lease on select floor plans; restrictions apply.",
  },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const options = parseArguments(process.argv.slice(2));
const env = {
  ...loadEnvFile(path.join(projectRoot, ".env")),
  ...loadEnvFile(path.join(projectRoot, ".env.local")),
  ...process.env,
};
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing VITE_SUPABASE_URL and a Supabase service-role or anon key.");
}

if (options.restore) await restoreBackup(options.restore);
else await updateSpecials();

async function updateSpecials() {
  const rows = await getCurrentProperties();
  const liveIds = new Set(rows.map((row) => row.id));
  const unknownIds = Object.keys(VERIFIED_SPECIALS).filter((id) => !liveIds.has(id));

  if (!rows.length) throw new Error("No live properties found.");
  if (unknownIds.length) {
    throw new Error(`Verified-special configuration does not match a live property: ${unknownIds.join(", ")}`);
  }

  const checkedAt = new Date().toISOString();
  const updates = rows.map((row) => buildSpecialUpdate(row, checkedAt));
  const verified = updates.filter((update) => update.property.specialVerificationStatus === "verified");

  console.log("Official property-special audit");
  console.log(`Mode: ${options.apply ? "APPLY" : "DRY RUN"}`);
  console.log(`Live properties checked: ${updates.length}`);
  console.log(`Current verified offers: ${verified.length}`);
  console.log(`No current verifiable offer published: ${updates.length - verified.length}`);
  console.log("");

  for (const update of updates) {
    console.log(`- ${update.property.name}: ${update.property.special || "no verified offer published"}`);
  }

  if (!options.apply) {
    console.log("\nDry run only. No Supabase rows were changed.");
    console.log("Run with --apply after reviewing this report.");
    return;
  }

  const backupPath = createBackup(rows);
  console.log(`\nBackup created: ${backupPath}`);

  for (const update of updates) {
    await upsertPropertyRow(update.row, update.property);
    console.log(`Updated ${update.property.name}.`);
  }

  const verifiedRows = await getCurrentProperties();
  const published = verifiedRows.filter((row) => Boolean(row.data?.special));
  const stale = verifiedRows.filter((row) => {
    const expected = VERIFIED_SPECIALS[row.id]?.label || "";
    return (row.data?.special || "") !== expected || row.data?.lastSpecialCheckedAt !== checkedAt;
  });

  if (verifiedRows.length !== rows.length || published.length !== verified.length || stale.length) {
    throw new Error(
      `Post-update verification failed: ${verifiedRows.length}/${rows.length} rows; ` +
        `${published.length}/${verified.length} offers; ${stale.length} stale row(s). ` +
        `Restore with --restore=${backupPath}`
    );
  }

  console.log(`\nApplied and verified ${verifiedRows.length} property update(s).`);
  console.log(`Published ${published.length} current official offers.`);
  console.log(`Undo command: node scripts/update-official-specials.mjs --restore=${backupPath}`);
}

function buildSpecialUpdate(row, checkedAt) {
  const existing = { ...(row.data || {}), id: row.id, name: row.data?.name || row.name };
  const verified = VERIFIED_SPECIALS[row.id] || null;
  const floorPlans = Array.isArray(existing.floorPlans)
    ? existing.floorPlans.map(clearPlanSpecial)
    : existing.floorPlans;

  const property = {
    ...existing,
    special: verified?.label || "",
    currentSpecial: verified?.label || "",
    specials: verified
      ? [{
          label: verified.label,
          sourceUrl: verified.sourceUrl,
          terms: verified.terms || "",
          expiresAt: verified.expiresAt || "",
          verifiedAt: checkedAt,
        }]
      : [],
    freeWeeks: 0,
    rentCreditSpecial: "",
    effectiveRent: "",
    effectiveRentNumber: "",
    savings: "",
    monthlyConcession: "",
    belowMarketPercent: "",
    specialAppliesToAllPlans: false,
    specialSourceUrl: verified?.sourceUrl || "",
    specialVerificationStatus: verified ? "verified" : "not-published-or-not-verifiable",
    lastSpecialVerifiedAt: verified ? checkedAt : "",
    lastSpecialCheckedAt: checkedAt,
    floorPlans,
  };

  return { row, property };
}

function clearPlanSpecial(plan) {
  if (!plan || typeof plan !== "object") return plan;

  return {
    ...plan,
    special: "",
    currentSpecial: "",
    specials: [],
    freeWeeks: 0,
    rentCreditSpecial: "",
    effectiveRent: "",
    effectiveRentNumber: "",
    savings: "",
    monthlyConcession: "",
    belowMarketPercent: "",
    availableUnits: Array.isArray(plan.availableUnits)
      ? plan.availableUnits.map(clearUnitSpecial)
      : plan.availableUnits,
  };
}

function clearUnitSpecial(unit) {
  if (!unit || typeof unit !== "object") return unit;

  return {
    ...unit,
    special: "",
    currentSpecial: "",
    specials: [],
    freeWeeks: 0,
    rentCreditSpecial: "",
    effectiveRent: "",
    effectiveRentNumber: "",
    savings: "",
    monthlyConcession: "",
    belowMarketPercent: "",
  };
}

function createBackup(rows) {
  const backupDirectory = path.join(projectRoot, "work");
  fs.mkdirSync(backupDirectory, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDirectory, `official-specials-backup-${timestamp}.json`);
  fs.writeFileSync(backupPath, `${JSON.stringify(rows, null, 2)}\n`);
  return backupPath;
}

async function restoreBackup(filePath) {
  const absolutePath = path.resolve(filePath);
  const rows = JSON.parse(fs.readFileSync(absolutePath, "utf8"));
  if (!Array.isArray(rows) || !rows.length) throw new Error("Backup must contain at least one property row.");

  console.log(`Restoring ${rows.length} property row(s) from ${absolutePath}`);
  for (const row of rows) {
    await upsertRawRow(row);
    console.log(`Restored ${row.name || row.id}.`);
  }
  console.log("Restore complete.");
}

async function getCurrentProperties() {
  const response = await supabaseFetch(
    "/rest/v1/properties?select=id,name,status,city,state,zipcode,management_company_id,updated_at,data&status=eq.Live&order=name.asc"
  );
  return response.json();
}

async function upsertPropertyRow(row, property) {
  await upsertRawRow({
    id: row.id,
    name: property.name,
    status: row.status || property.status || "Live",
    city: row.city || property.city || "",
    state: row.state || property.state || "",
    zipcode: row.zipcode || property.zipcode || "",
    management_company_id: row.management_company_id || property.managementCompanyId || null,
    data: property,
    updated_at: new Date().toISOString(),
  });
}

async function upsertRawRow(row) {
  await supabaseFetch("/rest/v1/properties?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(row),
  });
}

async function supabaseFetch(pathname, init = {}) {
  const response = await fetch(`${supabaseUrl}${pathname}`, {
    ...init,
    headers: {
      accept: "application/json",
      apikey: supabaseKey,
      authorization: `Bearer ${supabaseKey}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${await response.text()}`);
  return response;
}

function parseArguments(args) {
  const parsed = { apply: false, restore: "" };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--apply") parsed.apply = true;
    else if (argument.startsWith("--restore=")) parsed.restore = argument.slice(10);
    else if (argument === "--restore") parsed.restore = args[++index] || "";
    else throw new Error(`Unknown option: ${argument}`);
  }
  if (parsed.apply && parsed.restore) throw new Error("Use either --apply or --restore, not both.");
  return parsed;
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return Object.fromEntries(
    fs.readFileSync(filePath, "utf8").split(/\r?\n/).map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separatorIndex = line.indexOf("=");
        return [line.slice(0, separatorIndex).trim(), line.slice(separatorIndex + 1).trim().replace(/^(['"])(.*)\1$/, "$2")];
      })
  );
}
