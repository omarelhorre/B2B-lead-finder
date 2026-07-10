import { describe, it, expect } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { CsvLeadSource } from "../../../src/leads/csv-source.js";
import { createLeadSource } from "../../../src/leads/factory.js";
import { LeadSourceError, type Lead } from "../../../src/leads/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const sampleCsv = resolve(here, "../../fixtures/leads/sample.csv");

async function collect(source: { discover(): AsyncIterable<Lead> }): Promise<Lead[]> {
  const out: Lead[] = [];
  for await (const lead of source.discover()) out.push(lead);
  return out;
}

describe("CsvLeadSource", () => {
  it("yields only valid rows and skips invalid ones", async () => {
    const leads = await collect(new CsvLeadSource({ filePath: sampleCsv }));
    // Boulangerie Atlas + Riad Zitoune are valid; the nameless & bad-url rows are skipped.
    expect(leads.map((l) => l.businessName)).toEqual(["Boulangerie Atlas", "Riad Zitoune"]);
  });

  it("maps columns and preserves the raw website (scheme added later)", async () => {
    const leads = await collect(new CsvLeadSource({ filePath: sampleCsv }));
    const riad = leads.find((l) => l.businessName === "Riad Zitoune")!;
    expect(riad).toMatchObject({ website: "riadzitoune.ma", country: "MA", city: "Marrakech", niche: "hotellerie", source: "csv" });
  });

  it("throws a clear error when the file is missing", async () => {
    const source = new CsvLeadSource({ filePath: resolve(here, "does-not-exist.csv") });
    await expect(collect(source)).rejects.toThrow(LeadSourceError);
  });

  it("throws on invalid rows when skipInvalid is false", async () => {
    const source = new CsvLeadSource({ filePath: sampleCsv, skipInvalid: false });
    await expect(collect(source)).rejects.toThrow(/row 3|required/);
  });
});

describe("createLeadSource", () => {
  it("builds a CsvLeadSource by default", () => {
    const source = createLeadSource({ filePath: sampleCsv });
    expect(source.name).toBe("csv");
  });
});
