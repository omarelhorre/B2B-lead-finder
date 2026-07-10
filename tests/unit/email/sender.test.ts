import { describe, it, expect } from "vitest";
import { EmailSender, type MailTransport } from "../../../src/email/sender.js";

const baseCfg = {
  fromName: "Omar El Horre",
  fromEmail: "contact@omar.ma",
  replyTo: "reply@omar.ma",
  smtp: { host: "127.0.0.1", port: 587, secure: false },
};

function recordingTransport(result?: { accepted?: unknown[]; rejected?: unknown[] }) {
  const calls: Parameters<MailTransport["sendMail"]>[0][] = [];
  const transport: MailTransport = {
    async sendMail(opts) {
      calls.push(opts);
      return { messageId: opts.messageId, accepted: result?.accepted ?? [opts.to], rejected: result?.rejected ?? [] };
    },
    async verify() {
      return true;
    },
  };
  return { transport, calls };
}

describe("EmailSender", () => {
  it("sends with correct from/replyTo and a List-Unsubscribe header", async () => {
    const { transport, calls } = recordingTransport();
    const sender = new EmailSender(baseCfg, { transport });
    const res = await sender.send({ to: "client@shop.ma", subject: "Bonjour", text: "corps" });

    expect(calls).toHaveLength(1);
    const sent = calls[0]!;
    expect(sent.from).toEqual({ name: "Omar El Horre", address: "contact@omar.ma" });
    expect(sent.replyTo).toBe("reply@omar.ma");
    expect(sent.headers["List-Unsubscribe"]).toContain("mailto:contact@omar.ma");
    expect(res.accepted).toBe(true);
    expect(res.messageId).toMatch(/@omar\.ma>$/);
  });

  it("marks the result not-accepted when the recipient is rejected", async () => {
    const { transport } = recordingTransport({ accepted: [], rejected: ["client@shop.ma"] });
    const sender = new EmailSender(baseCfg, { transport });
    const res = await sender.send({ to: "client@shop.ma", subject: "x", text: "y" });
    expect(res.accepted).toBe(false);
  });

  it("does not touch the transport in dry-run", async () => {
    const throwing: MailTransport = {
      async sendMail() {
        throw new Error("must not be called");
      },
    };
    const sender = new EmailSender({ ...baseCfg, dryRun: true }, { transport: throwing });
    const res = await sender.send({ to: "client@shop.ma", subject: "x", text: "y" });
    expect(res).toMatchObject({ dryRun: true, accepted: true });
  });
});
