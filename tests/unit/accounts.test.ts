import { describe, expect, it } from "vitest";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import { Accounts } from "../../relay/accounts";
import { newSecret, publicKeyOf, signEvent } from "../../src/lib/events";
import { verifyAttestation } from "../../src/lib/account";
import { buildView } from "../../src/lib/state";
import { joinAnswer, joinRequest, mayJoin, openAnswer } from "../../src/lib/lobby";

function service() {
  const kv = new Map<string, unknown>();
  const mail: { to: string; subject: string }[] = [];
  const accounts = new Accounts(
    { get: async <T>(k: string) => kv.get(k) as T | undefined, put: async (k, v) => void kv.set(k, structuredClone(v)), delete: async (k) => void kv.delete(k) },
    { send: async (to, subject) => void mail.push({ to, subject }) },
    bytesToHex(randomBytes(32))
  );
  return { accounts, mail };
}

const at = 1_765_000_000_000;

describe("account service", () => {
  it("doesn't count emails that failed to send toward the hourly limit", async () => {
    const kv = new Map<string, unknown>();
    let fail = true;
    const accounts = new Accounts(
      { get: async <T>(k: string) => kv.get(k) as T | undefined, put: async (k, v) => void kv.set(k, structuredClone(v)), delete: async (k) => void kv.delete(k) },
      { send: async () => { if (fail) throw new Error("Couldn't send the email. Try again in a minute."); } },
      bytesToHex(randomBytes(32))
    );
    for (let i = 0; i < 8; i++) await expect(accounts.start({ email: "ann@studio.com" }, at + i)).rejects.toThrow("Couldn't send");
    fail = false;
    for (let i = 0; i < 5; i++) await accounts.start({ email: "ann@studio.com" }, at + 10 + i);
    await expect(accounts.start({ email: "ann@studio.com" }, at + 20)).rejects.toThrow("Too many codes");
  });

  it("checks the code and signs an attestation for the computer", async () => {
    const { accounts, mail } = service();
    await accounts.start({ email: " Ann@Studio.com " }, at);
    expect(mail[0].to).toBe("ann@studio.com");
    const code = /(\d{6})/.exec(mail[0].subject)![1];
    const secret = newSecret();
    const device = publicKeyOf(secret);
    const { ed25519 } = await import("@noble/curves/ed25519.js");
    const { sha256 } = await import("@noble/hashes/sha2.js");
    const { utf8ToBytes, hexToBytes } = await import("@noble/hashes/utils.js");
    const sign = (c: string) => bytesToHex(ed25519.sign(sha256(utf8ToBytes(`atrium-signin:ann@studio.com:${c}:${at}`)), hexToBytes(secret)));
    const wrong = code === "123456" ? "654321" : "123456";
    await expect(accounts.verify({ email: "ann@studio.com", code: wrong, device, at, sig: sign(wrong) }, at)).rejects.toThrow("isn't right");
    const res = (await accounts.verify({ email: "ann@studio.com", code, device, at, sig: sign(code) }, at)) as { att: unknown };
    expect(verifyAttestation(res.att, accounts.publicKey, device)).toBe(true);
    expect(verifyAttestation(res.att, accounts.publicKey, publicKeyOf(newSecret()))).toBe(false);
    // A code works once.
    await expect(accounts.verify({ email: "ann@studio.com", code, device, at, sig: sign(code) }, at)).rejects.toThrow();
  });

  it("limits how many codes one email gets", async () => {
    const { accounts } = service();
    for (let i = 0; i < 5; i += 1) await accounts.start({ email: "a@b.co" }, at + i);
    await expect(accounts.start({ email: "a@b.co" }, at + 10)).rejects.toThrow("Too many");
  });
});

describe("joining by signing in", () => {
  const { accounts } = service();
  const ann = newSecret();
  const bo = newSecret();
  const bo2 = newSecret();
  const eve = newSecret();
  const att = (s: string, email: string) => accounts.attest(email, publicKeyOf(s), at);
  const key = accounts.publicKey;

  it("treats two computers with one email as one person, and lets in only invited or known emails", () => {
    const now = at + 1000;
    const events = [
      signEvent({ kind: "profile", room: "workspace", content: "Ann", tags: [["acct", JSON.stringify(att(ann, "ann@s.co"))]], at }, ann),
      signEvent({ kind: "member", room: "workspace", content: "", tags: [["invite", "bo@s.co"]], at: at + 1 }, ann),
      signEvent({ kind: "profile", room: "workspace", content: "Bo", tags: [["acct", JSON.stringify(att(bo, "bo@s.co"))]], at: at + 2 }, bo),
      signEvent({ kind: "profile", room: "workspace", content: "Bo", tags: [["acct", JSON.stringify(att(bo2, "bo@s.co"))]], at: at + 3 }, bo2)
    ];
    const view = buildView(events, null, key);
    expect(view.personOf.get(publicKeyOf(bo2))).toBe(publicKeyOf(bo));
    expect(view.emails.get(publicKeyOf(bo))).toBe("bo@s.co");

    const bo3 = newSecret();
    expect(mayJoin(signEvent({ ...joinRequestDraft(bo3, att(bo3, "bo@s.co")), at: now }, bo3), view, key, now)).toBe(true);
    expect(mayJoin(signEvent({ ...joinRequestDraft(eve, att(eve, "eve@s.co")), at: now }, eve), view, key, now)).toBe(false);
    // A forged attestation doesn't count.
    const forged = { ...att(eve, "eve@s.co"), email: "bo@s.co" };
    expect(mayJoin(signEvent({ ...joinRequestDraft(eve, forged), at: now }, eve), view, key, now)).toBe(false);

    const removed = buildView([...events, signEvent({ kind: "member", room: "workspace", content: "", tags: [["remove", publicKeyOf(bo)]], at: at + 5 }, ann)], null, key);
    expect(mayJoin(signEvent({ ...joinRequestDraft(bo3, att(bo3, "bo@s.co")), at: now }, bo3), removed, key, now)).toBe(false);
  });

  it("seals the key for the one computer that asked", () => {
    const wk = bytesToHex(randomBytes(32));
    const answer = joinAnswer(ann, publicKeyOf(bo), wk, 2);
    expect(openAnswer(answer, bo)).toEqual({ key: wk, epoch: 2 });
    expect(openAnswer(answer, eve)).toBeNull();
    expect(joinRequest(bo, att(bo, "bo@s.co"), "Bo").kind).toBe("join");
  });
});

function joinRequestDraft(_secret: string, a: unknown) {
  return { kind: "join" as const, room: "lobby", content: "", tags: [["acct", JSON.stringify(a)]] };
}
