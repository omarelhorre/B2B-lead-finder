import { describe, it, expect } from "vitest";
import { parseArgv } from "../../src/index.js";

describe("parseArgv", () => {
  it("extracts the command as the first positional", () => {
    const { command, ctx } = parseArgv(["run"]);
    expect(command).toBe("run");
    expect(ctx.args).toEqual([]);
  });

  it("treats bare --flag as boolean true", () => {
    const { command, ctx } = parseArgv(["run", "--dry-run"]);
    expect(command).toBe("run");
    expect(ctx.flags["dry-run"]).toBe(true);
  });

  it("parses --key value and --key=value", () => {
    const a = parseArgv(["export", "--status", "sent"]);
    expect(a.ctx.flags["status"]).toBe("sent");

    const b = parseArgv(["export", "--status=replied"]);
    expect(b.ctx.flags["status"]).toBe("replied");
  });

  it("keeps trailing positionals after the command", () => {
    const { command, ctx } = parseArgv(["unsubscribe", "foo@example.ma"]);
    expect(command).toBe("unsubscribe");
    expect(ctx.args).toEqual(["foo@example.ma"]);
  });

  it("splits combined short flags", () => {
    const { ctx } = parseArgv(["-hv"]);
    expect(ctx.flags["h"]).toBe(true);
    expect(ctx.flags["v"]).toBe(true);
  });
});
