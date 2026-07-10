import { describe, it, expect } from "vitest";
import { countWords } from "../../../src/ai/types.js";
import { renderBody, renderSubject, renderComplianceFooter, withFooter } from "../../../src/email/template.js";
import type { TemplateVars } from "../../../src/email/template.js";

const vars: TemplateVars = {
  businessName: "Boulangerie Atlas",
  observation: "Le site n'est pas en HTTPS.",
  sender: { name: "Omar El Horre", company: "Omar El Horre — Développement Web", email: "contact@omar.ma", phone: "+212 6 00" },
  socialProof: "j'ai développé la plateforme AQLUMA et plusieurs sites pour des indépendants",
  callWindow: "9h–midi",
};

describe("template", () => {
  it("subject names the business honestly", () => {
    expect(renderSubject(vars)).toBe("Une remarque sur le site de Boulangerie Atlas");
  });

  it("body includes the observation, social proof, and call window", () => {
    const body = renderBody(vars);
    expect(body).toContain("Boulangerie Atlas");
    expect(body).toContain("AQLUMA");
    expect(body).toContain("9h–midi");
    expect(body).toMatch(/HTTPS/i);
  });

  it("the fallback body stays well under 120 words", () => {
    expect(countWords(renderBody(vars))).toBeLessThan(120);
  });

  it("footer identifies the sender and gives a working STOP opt-out", () => {
    const footer = renderComplianceFooter(vars.sender);
    expect(footer).toContain("Omar El Horre");
    expect(footer).toContain("contact@omar.ma");
    expect(footer).toMatch(/STOP/);
  });

  it("withFooter appends the footer after the body", () => {
    const full = withFooter("Bonjour", vars.sender);
    expect(full.startsWith("Bonjour")).toBe(true);
    expect(full).toMatch(/STOP/);
  });
});
