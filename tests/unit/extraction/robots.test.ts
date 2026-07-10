import { describe, it, expect } from "vitest";
import { parseRobots } from "../../../src/extraction/robots.js";

const UA = "b2b-lead-finder/0.1";

describe("parseRobots", () => {
  it("allows everything when robots.txt is empty", () => {
    const p = parseRobots("", UA);
    expect(p.isAllowed("/contact")).toBe(true);
  });

  it("honors a wildcard Disallow", () => {
    const p = parseRobots("User-agent: *\nDisallow: /private", UA);
    expect(p.isAllowed("/private/page")).toBe(false);
    expect(p.isAllowed("/contact")).toBe(true);
  });

  it("treats an empty Disallow as allow-all", () => {
    const p = parseRobots("User-agent: *\nDisallow:", UA);
    expect(p.isAllowed("/anything")).toBe(true);
  });

  it("applies longest-match with Allow winning ties", () => {
    const txt = "User-agent: *\nDisallow: /docs\nAllow: /docs/public";
    const p = parseRobots(txt, UA);
    expect(p.isAllowed("/docs/secret")).toBe(false);
    expect(p.isAllowed("/docs/public/x")).toBe(true);
  });

  it("prefers a group targeting our specific user-agent over *", () => {
    const txt = ["User-agent: *", "Disallow: /", "", "User-agent: b2b-lead-finder", "Disallow: /admin"].join("\n");
    const p = parseRobots(txt, UA);
    expect(p.isAllowed("/contact")).toBe(true); // our group allows it
    expect(p.isAllowed("/admin/panel")).toBe(false);
  });

  it("supports $ end-anchors and * wildcards", () => {
    const p = parseRobots("User-agent: *\nDisallow: /*.pdf$", UA);
    expect(p.isAllowed("/files/report.pdf")).toBe(false);
    expect(p.isAllowed("/files/report.pdf?x=1")).toBe(true); // anchored: query after .pdf isn't matched
    expect(p.isAllowed("/contact")).toBe(true);
  });

  it("ignores comments and blank lines", () => {
    const p = parseRobots("# hi\n\nUser-agent: *   # all\nDisallow: /x  # nope\n", UA);
    expect(p.isAllowed("/x")).toBe(false);
  });
});
