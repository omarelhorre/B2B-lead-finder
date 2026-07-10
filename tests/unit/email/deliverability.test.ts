import { describe, it, expect } from "vitest";
import { checkDeliverability, type TxtResolver } from "../../../src/email/deliverability.js";

const fullResolver: TxtResolver = async (name) => {
  if (name === "acme.ma") return [["v=spf1 include:_spf.example ~all"]];
  if (name === "default._domainkey.acme.ma") return [["v=DKIM1; k=rsa; p=ABC"]];
  if (name === "_dmarc.acme.ma") return [["v=DMARC1; p=quarantine"]];
  throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
};

describe("checkDeliverability", () => {
  it("detects SPF, DKIM, and DMARC when present", async () => {
    const report = await checkDeliverability("acme.ma", { resolveTxt: fullResolver });
    expect(report.spf.found).toBe(true);
    expect(report.dkim.found).toBe(true);
    expect(report.dmarc.found).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("joins multi-chunk TXT records before matching", async () => {
    const chunked: TxtResolver = async (name) =>
      name === "acme.ma" ? [["v=spf1 ", "include:_spf.example ~all"]] : Promise.reject(new Error("nope"));
    const report = await checkDeliverability("acme.ma", { resolveTxt: chunked });
    expect(report.spf.found).toBe(true);
  });

  it("reports missing records and ok=false", async () => {
    const none: TxtResolver = async () => {
      throw new Error("ENOTFOUND");
    };
    const report = await checkDeliverability("acme.ma", { resolveTxt: none });
    expect(report.spf.found).toBe(false);
    expect(report.dmarc.found).toBe(false);
    expect(report.ok).toBe(false);
  });

  it("ok is false when DMARC is missing even if SPF is present", async () => {
    const spfOnly: TxtResolver = async (name) =>
      name === "acme.ma" ? [["v=spf1 ~all"]] : Promise.reject(new Error("nope"));
    const report = await checkDeliverability("acme.ma", { resolveTxt: spfOnly });
    expect(report.spf.found).toBe(true);
    expect(report.ok).toBe(false);
  });
});
