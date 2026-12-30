import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Attestation, SavedWorkspace } from "../src/lib/account";
import { attestationBytes, normalizeEmail, requestBytes, validWorkspace } from "../src/lib/account.js";

// The account service: it proves you own an email (a 6-digit code) and then
// signs a short statement that a computer's key belongs to that email. It
// also remembers which workspaces each email was invited to or is in (id,
// name, relay, owner), so a new computer can find them, and keeps locked
// copies of workspace keys for people who come in while nobody is online
// (src/lib/locks.ts). It can't open those, and never sees messages or a
// workspace key. Shared by the Worker and the dev relay.

export interface AccountStore {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Mailer {
  send(to: string, subject: string, text: string): Promise<void>;
}

const CODE_MS = 10 * 60_000;
const MAX_TRIES = 5;
const MAX_CODES_PER_HOUR = 5;
const MAX_WORKSPACES = 50;
const REQ_SKEW_MS = 5 * 60_000;
const INVITE_LOCK_MS = 14 * 24 * 3600_000;
const MAX_LOCKS_PER_DAY = 100;
const MAX_RELOCK = 40;
/** A workspace's starter (src/lib/starter.ts), sealed, in base64. */
const MAX_STARTER = 250_000;
const MAX_STARTERS_PER_DAY = 300;
const HEX64 = /^[0-9a-f]{64}$/;

/** A locked copy of a workspace key, under the public key it's locked for. */
interface Lock {
  /** Only this email gets it. */
  email: string;
  box: string;
  epoch: number;
  /** Hash of the token that may replace or drop it: someone who holds the key inside can work it out. */
  write: string;
  /** Invites only: when it stops working. A recovery code's box stays. */
  until?: number;
  /** Invites only: the one computer that used it. */
  usedBy?: string;
}

interface PendingCode {
  hash: string;
  until: number;
  tries: number;
  sent: number[];
}

type Json = Record<string, unknown>;

export class Accounts {
  constructor(
    private store: AccountStore,
    private mailer: Mailer,
    /** The relay's signing key, hex (a Worker secret). */
    private secret: string
  ) {}

  get publicKey(): string {
    return bytesToHex(ed25519.getPublicKey(hexToBytes(this.secret)));
  }

  private codeHash(email: string, code: string) {
    return bytesToHex(sha256(utf8ToBytes(`atrium-code:${this.secret}:${email}:${code}`)));
  }

  async start(body: Json, now = Date.now()): Promise<Json> {
    const email = normalizeEmail(body.email);
    if (!email) throw new Problem(400, "That doesn't look like an email address.");
    const prev = await this.store.get<PendingCode>(`code:${email}`);
    const sent = (prev?.sent ?? []).filter((t) => now - t < 3600_000);
    if (sent.length >= MAX_CODES_PER_HOUR) throw new Problem(429, "Too many codes for this email. Try again in an hour.");
    const code = String(100000 + (new DataView(randomBytes(4).buffer).getUint32(0) % 900000));
    await this.store.put(`code:${email}`, { hash: this.codeHash(email, code), until: now + CODE_MS, tries: 0, sent: [...sent, now] } satisfies PendingCode);
    try {
      await this.mailer.send(email, `Your Atrium code: ${code}`, `Your Atrium sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.\n`);
    } catch (e) {
      // An email that never went out doesn't count toward the hourly limit.
      if (prev) await this.store.put(`code:${email}`, { ...prev, sent } satisfies PendingCode);
      else await this.store.delete(`code:${email}`);
      throw e;
    }
    return { ok: true };
  }

  async verify(body: Json, now = Date.now()): Promise<Json> {
    const email = normalizeEmail(body.email);
    const { code, device, at, sig } = body as { code?: string; device?: string; at?: number; sig?: string };
    if (!email || typeof code !== "string" || typeof device !== "string" || !/^[0-9a-f]{64}$/.test(device)) throw new Problem(400, "Bad request");
    checkDeviceSig(device, `atrium-signin:${email}:${code}`, at, sig, now);
    const pending = await this.store.get<PendingCode>(`code:${email}`);
    if (!pending || pending.until < now || pending.tries >= MAX_TRIES) throw new Problem(401, "That code has expired. Ask for a new one.");
    if (pending.hash !== this.codeHash(email, code.trim())) {
      await this.store.put(`code:${email}`, { ...pending, tries: pending.tries + 1 });
      throw new Problem(401, "That code isn't right.");
    }
    await this.store.delete(`code:${email}`);
    const att = this.attest(email, device, now);
    return { att, workspaces: await this.list(email) };
  }

  attest(email: string, device: string, at: number): Attestation {
    const sig = bytesToHex(ed25519.sign(attestationBytes({ email, device, at }), hexToBytes(this.secret)));
    return { v: 1, email, device, at, sig };
  }

  /** A signed request from a signed-in computer: returns its email. */
  private signedEmail(path: string, body: Json, now: number): string {
    const att = body.att as Attestation | undefined;
    if (!att || typeof att.email !== "string" || typeof att.device !== "string") throw new Problem(401, "Sign in first.");
    let ok = false;
    try {
      ok = ed25519.verify(hexToBytes(att.sig), attestationBytes(att), hexToBytes(this.publicKey));
    } catch {
      ok = false;
    }
    if (!ok) throw new Problem(401, "Sign in again.");
    checkDeviceSig(att.device, requestText(path, body), body.at as number, body.sig as string, now);
    return att.email;
  }

  private async list(email: string): Promise<SavedWorkspace[]> {
    return (await this.store.get<SavedWorkspace[]>(`ws:${email}`)) ?? [];
  }

  private async add(email: string, ws: SavedWorkspace) {
    const list = (await this.list(email)).filter((w) => w.id !== ws.id);
    await this.store.put(`ws:${email}`, [...list, ws].slice(-MAX_WORKSPACES));
  }

  async workspaces(body: Json, now = Date.now()): Promise<Json> {
    return { workspaces: await this.list(this.signedEmail("/auth/workspaces", body, now)) };
  }

  /** Remember a workspace this person made or joined. */
  async remember(body: Json, now = Date.now()): Promise<Json> {
    const email = this.signedEmail("/auth/remember", body, now);
    if (!validWorkspace(body.workspace)) throw new Problem(400, "Bad workspace");
    await this.add(email, { ...body.workspace, invitedBy: undefined });
    return { ok: true };
  }

  async forget(body: Json, now = Date.now()): Promise<Json> {
    const email = this.signedEmail("/auth/forget", body, now);
    await this.store.put(`ws:${email}`, (await this.list(email)).filter((w) => w.id !== body.id));
    return { ok: true };
  }

  /** Put a workspace on someone's list and email them. Teammates' computers
   *  still check the invite (a signed event from an admin) before letting
   *  anyone in, so a made-up invite gets nobody anywhere. */
  async invite(body: Json, now = Date.now()): Promise<Json> {
    const from = this.signedEmail("/auth/invite", body, now);
    const to = normalizeEmail(body.email);
    if (!to || !validWorkspace(body.workspace)) throw new Problem(400, "Bad request");
    const key = `invites-sent:${from}`;
    const sent = ((await this.store.get<number[]>(key)) ?? []).filter((t) => now - t < 86400_000);
    if (sent.length >= 50) throw new Problem(429, "That's a lot of invites for one day. Try again tomorrow.");
    await this.store.put(key, [...sent, now]);
    const ws = body.workspace;
    const fromName = typeof body.fromName === "string" ? body.fromName.slice(0, 60) : from;
    await this.add(to, { ...ws, invitedBy: fromName });
    await this.mailer.send(
      to,
      `${fromName} invited you to ${ws.name} on Atrium`,
      `${fromName} (${from}) invited you to ${ws.name}, a team chat on Atrium.\n\nGet Atrium at https://forme.md, open it and sign in with this email (${to}). The invite will be waiting.\n${body.link === true ? `\n${fromName} also has an invite link for you. Open it once Atrium is installed to get in right away. It isn't in this email on purpose: it unlocks the team's messages, which Atrium's server can't read.\n` : ""}`
    );
    return { ok: true };
  }

  private tokenHash(token: unknown): string {
    if (typeof token !== "string" || !HEX64.test(token)) throw new Problem(400, "Bad request");
    return bytesToHex(sha256(utf8ToBytes(`atrium-lock-token:${token}`)));
  }

  /** Keep a locked box for an email: an invite's (someone else's email; works
   *  once, for two weeks) or this person's own recovery code's. */
  async lock(body: Json, now = Date.now()): Promise<Json> {
    const from = this.signedEmail("/auth/lock", body, now);
    const email = body.email === undefined ? from : normalizeEmail(body.email);
    const { pub, box, epoch } = body;
    if (!email || typeof pub !== "string" || !HEX64.test(pub) || !validBox(box) || !validEpoch(epoch)) throw new Problem(400, "Bad request");
    const write = this.tokenHash(body.write);
    const invite = body.email !== undefined;
    const prev = await this.store.get<Lock>(`lock:${pub}`);
    if (prev) {
      // Your own box is yours to replace (not with an older key); an invite's needs the key that's in it.
      const mine = !invite && prev.until === undefined && prev.email === from && prev.epoch <= epoch;
      if (!mine && prev.write !== write) throw new Problem(409, "That's already in use.");
    }
    if (invite) {
      const key = `locks-made:${from}`;
      const made = ((await this.store.get<number[]>(key)) ?? []).filter((t) => now - t < 86400_000);
      if (made.length >= MAX_LOCKS_PER_DAY) throw new Problem(429, "That's a lot of invites for one day. Try again tomorrow.");
      await this.store.put(key, [...made, now]);
    }
    await this.store.put(`lock:${pub}`, { email, box, epoch, write, ...(invite ? { until: now + INVITE_LOCK_MS } : {}) } satisfies Lock);
    return { ok: true };
  }

  /** Hand a box to the email it's for. An invite's goes to one computer only. */
  async unlock(body: Json, now = Date.now()): Promise<Json> {
    const email = this.signedEmail("/auth/unlock", body, now);
    if (typeof body.pub !== "string" || !HEX64.test(body.pub)) throw new Problem(400, "Bad request");
    const id = `lock:${body.pub}`;
    const lock = await this.store.get<Lock>(id);
    // The same answer whether it's missing, spent or somebody else's.
    if (!lock || lock.email !== email) return { box: null };
    if (lock.until !== undefined) {
      if (lock.until < now) {
        await this.store.delete(id);
        return { box: null };
      }
      const device = (body.att as Attestation).device;
      if (lock.usedBy && lock.usedBy !== device) return { box: null };
      if (!lock.usedBy) await this.store.put(id, { ...lock, usedBy: device } satisfies Lock);
    }
    return { box: lock.box };
  }

  /** The workspace key changed: replace boxes with ones that hold the new key,
   *  and drop those nobody should open. Any teammate's computer may ask,
   *  signed in or not; it shows it holds the key that's in each box. */
  async relock(body: Json, now = Date.now()): Promise<Json> {
    const { writes, items, drop, epoch } = body as { writes?: unknown; items?: unknown; drop?: unknown; epoch?: unknown };
    if (!Array.isArray(writes) || writes.length > 20 || !Array.isArray(items) || items.length > MAX_RELOCK || !Array.isArray(drop) || drop.length > MAX_RELOCK || !validEpoch(epoch)) throw new Problem(400, "Bad request");
    const held = new Set(writes.map((w) => this.tokenHash(w)));
    const write = this.tokenHash(body.write);
    for (const pub of drop) {
      if (typeof pub !== "string" || !HEX64.test(pub)) continue;
      const lock = await this.store.get<Lock>(`lock:${pub}`);
      if (lock && held.has(lock.write)) await this.store.delete(`lock:${pub}`);
    }
    for (const item of items as { pub?: unknown; box?: unknown }[]) {
      if (!item || typeof item.pub !== "string" || !HEX64.test(item.pub) || !validBox(item.box)) continue;
      const id = `lock:${item.pub}`;
      const lock = await this.store.get<Lock>(id);
      if (!lock || !held.has(lock.write)) continue;
      if (lock.until !== undefined && lock.until < now) await this.store.delete(id);
      else if (epoch > lock.epoch) await this.store.put(id, { ...lock, box: item.box, epoch, write } satisfies Lock);
    }
    return { ok: true };
  }

  /** Keep what a newcomer needs to see a workspace, sealed with its key. Found
   *  by a token only someone with that key can make. */
  async starter(body: Json, now = Date.now()): Promise<Json> {
    const from = this.signedEmail("/auth/starter", body, now);
    const { box, old } = body;
    if (typeof box !== "string" || box.length > MAX_STARTER || !/^[A-Za-z0-9+/=]+$/.test(box) || !Array.isArray(old) || old.length > 20) throw new Problem(400, "Bad request");
    const id = this.tokenHash(body.write);
    const key = `starters-kept:${from}`;
    const day = Math.floor(now / 86400_000);
    const kept = (await this.store.get<{ day: number; n: number }>(key)) ?? { day, n: 0 };
    const n = kept.day === day ? kept.n + 1 : 1;
    if (n > MAX_STARTERS_PER_DAY) throw new Problem(429, "Too many changes for one day.");
    await this.store.put(key, { day, n });
    await this.store.put(`starter:${id}`, box);
    for (const t of old) if (this.tokenHash(t) !== id) await this.store.delete(`starter:${this.tokenHash(t)}`);
    return { ok: true };
  }

  async getStarter(body: Json): Promise<Json> {
    return { box: (await this.store.get<string>(`starter:${this.tokenHash(body.write)}`)) ?? null };
  }

  async handle(path: string, body: Json, now = Date.now()): Promise<Json> {
    switch (path) {
      case "/auth/start":
        return this.start(body, now);
      case "/auth/verify":
        return this.verify(body, now);
      case "/auth/workspaces":
        return this.workspaces(body, now);
      case "/auth/remember":
        return this.remember(body, now);
      case "/auth/forget":
        return this.forget(body, now);
      case "/auth/invite":
        return this.invite(body, now);
      case "/auth/lock":
        return this.lock(body, now);
      case "/auth/unlock":
        return this.unlock(body, now);
      case "/auth/relock":
        return this.relock(body, now);
      case "/auth/starter":
        return this.starter(body, now);
      case "/auth/starter/get":
        return this.getStarter(body);
    }
    throw new Problem(404, "Not found");
  }
}

export class Problem extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

function validBox(v: unknown): v is string {
  return typeof v === "string" && v.length <= 600 && /^[A-Za-z0-9+/=]+$/.test(v);
}

function validEpoch(v: unknown): v is number {
  return Number.isInteger(v) && (v as number) >= 0;
}

function requestText(path: string, body: Json): string {
  const { sig: _s, at: _a, ...rest } = body;
  return new TextDecoder().decode(requestBytes(path, rest));
}

function checkDeviceSig(device: string, text: string, at: unknown, sig: unknown, now: number) {
  if (typeof at !== "number" || Math.abs(now - at) > REQ_SKEW_MS || typeof sig !== "string") throw new Problem(401, "Your computer's clock looks wrong.");
  let ok = false;
  try {
    ok = ed25519.verify(hexToBytes(sig), sha256(utf8ToBytes(`${text}:${at}`)), hexToBytes(device));
  } catch {
    ok = false;
  }
  if (!ok) throw new Problem(401, "Bad signature");
}

/** The HTTP side, the same for the Worker and the dev relay. */
export async function accountsResponse(accounts: Accounts, request: Request): Promise<Response> {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
  const path = new URL(request.url).pathname;
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (path === "/auth/key") return Response.json({ key: accounts.publicKey }, { headers: cors });
  if (request.method !== "POST") return new Response("POST only", { status: 405, headers: cors });
  try {
    const text = await request.text();
    if (text.length > (path === "/auth/starter" ? MAX_STARTER + 10_000 : 20_000)) throw new Problem(413, "Too big");
    return Response.json(await accounts.handle(path, JSON.parse(text)), { headers: cors });
  } catch (e) {
    const status = e instanceof Problem ? e.status : 400;
    return Response.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status, headers: cors });
  }
}
