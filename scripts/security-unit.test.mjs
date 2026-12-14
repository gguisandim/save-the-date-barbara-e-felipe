import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { test } from "node:test";
import {
  hasUnexpectedInvitationFields,
  validateInvitationAddress,
} from "../lib/invitation.ts";
import {
  decryptInvitationAddress,
  encryptInvitationAddress,
  getInvitationEncryptionKey,
} from "../lib/invitation-crypto.ts";
import {
  adminConfigured,
  adminSessionExpiresAt,
  adminSessionTokenHash,
  createAdminSession,
  passwordMatches,
  verifyAdminSession,
} from "../lib/admin-session.ts";
import { invitationCsv, invitationExportRows } from "../lib/admin-csv.ts";
import { invitationXlsx } from "../lib/admin-xlsx.ts";
import { getTrustedClientAddress, hasAllowedActionOrigin, hasAllowedOrigin } from "../lib/request-security.ts";

const originalKey = process.env.INVITATION_DATA_KEY;
const originalPassword = process.env.ADMIN_PASSWORD;
const originalVercel = process.env.VERCEL;
const originalTrustProxy = process.env.TRUST_PROXY_HEADERS;
process.env.INVITATION_DATA_KEY = randomBytes(32).toString("base64");

const br = { country: "BR", fullName: "Ana María Çelik", cep: "66000000", street: "Avenida do Mar", number: "12", complement: "", neighborhood: "Centro", city: "Belém", state: "PA" };
const ca = { country: "CA", fullName: "Zoë Chen", cep: "K1A 0B1", street: "123 Main Street", number: "", complement: "Unit 4", neighborhood: "", city: "Ottawa", state: "ON" };
const us = { country: "US", fullName: "李 May", cep: "02108-1234", street: "42 Beacon Street", number: "", complement: "Apt 2", neighborhood: "", city: "Boston", state: "MA" };

test("validates and normalizes all supported countries", () => {
  for (const input of [br, ca, us]) {
    const result = validateInvitationAddress(input);
    assert.equal(result.success, true);
  }
  const canadian = validateInvitationAddress({ ...ca, cep: "k1a0b1" });
  assert.equal(canadian.success, true);
  if (canadian.success) assert.equal(canadian.data.cep, "K1A 0B1");
  assert.equal(validateInvitationAddress({ ...us, state: "ON" }).success, false);
  assert.equal(validateInvitationAddress({ ...br, state: "XX" }).success, false);
});

test("rejects overlong and unexpected input instead of silently truncating it", () => {
  const result = validateInvitationAddress({ ...br, street: "x".repeat(161) });
  assert.equal(result.success, false);
  if (!result.success) assert.ok(result.errors.street);
  assert.equal(hasUnexpectedInvitationFields({ ...br, role: "admin" }), true);
  assert.equal(hasUnexpectedInvitationFields({ ...br, company: "" }), false);
});

test("AES-256-GCM round-trips, uses unique IVs and rejects tampering", () => {
  const encrypted = Array.from({ length: 256 }, () => encryptInvitationAddress(br));
  assert.equal(new Set(encrypted.map(item => item.iv)).size, encrypted.length);
  assert.deepEqual(decryptInvitationAddress(encrypted[0]), br);
  const tag = Buffer.from(encrypted[0].authTag, "base64");
  tag[0] ^= 1;
  assert.throws(() => decryptInvitationAddress({ ...encrypted[0], authTag: tag.toString("base64") }));
  const firstKey = process.env.INVITATION_DATA_KEY;
  process.env.INVITATION_DATA_KEY = randomBytes(32).toString("base64");
  assert.throws(() => decryptInvitationAddress(encrypted[0]));
  process.env.INVITATION_DATA_KEY = firstKey;
});

test("rejects missing, malformed and non-canonical encryption keys", () => {
  const valid = process.env.INVITATION_DATA_KEY;
  delete process.env.INVITATION_DATA_KEY;
  assert.throws(() => getInvitationEncryptionKey());
  process.env.INVITATION_DATA_KEY = "!".repeat(44);
  assert.throws(() => getInvitationEncryptionKey());
  process.env.INVITATION_DATA_KEY = valid;
});

test("admin sessions are unpredictable, expiring, tamper-evident and hashable for revocation", () => {
  process.env.ADMIN_PASSWORD = "correct horse battery staple";
  assert.equal(adminConfigured(), true);
  assert.equal(passwordMatches("correct horse battery staple"), true);
  assert.equal(passwordMatches("wrong password"), false);
  const now = Date.now();
  const session = createAdminSession(now);
  assert.equal(verifyAdminSession(session, now + 1000), true);
  assert.equal(verifyAdminSession(session, now + 9 * 60 * 60 * 1000), false);
  assert.equal(verifyAdminSession(session.slice(0, -1) + (session.endsWith("0") ? "1" : "0"), now), false);
  assert.match(adminSessionTokenHash(session), /^[a-f0-9]{64}$/);
  assert.ok(adminSessionExpiresAt(session));
  process.env.ADMIN_PASSWORD = "too-short";
  assert.equal(adminConfigured(), false);
  assert.equal(verifyAdminSession(session, now), false);
});

function zipEntries(buffer) {
  const entries = new Map();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, method === 8 ? inflateRawSync(compressed).toString("utf8") : compressed.toString("utf8"));
    offset = dataStart + compressedSize;
  }
  return entries;
}

test("CSV and XLSX exports preserve postal codes and neutralize formulas", () => {
  const row = { ...us, id: "test", createdAt: new Date(0).toISOString(), fullName: "  =HYPERLINK(\"https://invalid\")", cep: "01234" };
  const rows = invitationExportRows([row]);
  assert.equal(rows[0].length, 9);
  assert.equal(rows[0].includes("Cadastrado em"), false);
  const csv = invitationCsv([row]);
  assert.match(csv, /"'  =HYPERLINK/);
  assert.match(csv, /"'01234"/);
  const sheet = zipEntries(invitationXlsx([row])).get("xl/worksheets/sheet1.xml");
  assert.ok(sheet);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.match(sheet, /t="inlineStr"/);
  assert.match(sheet, /=HYPERLINK/);
  assert.match(sheet, />01234</);
});

test("proxy and origin checks trust only explicitly controlled infrastructure", () => {
  const headers = new Headers({
    origin: "https://example.com",
    host: "example.com",
    "x-forwarded-proto": "https",
    "x-forwarded-for": "203.0.113.8, 10.0.0.1",
    "x-vercel-forwarded-for": "198.51.100.9",
  });
  delete process.env.VERCEL;
  delete process.env.TRUST_PROXY_HEADERS;
  assert.equal(getTrustedClientAddress(headers), "untrusted-proxy");
  process.env.TRUST_PROXY_HEADERS = "true";
  assert.equal(getTrustedClientAddress(headers), "203.0.113.8");
  process.env.VERCEL = "1";
  assert.equal(getTrustedClientAddress(headers), "198.51.100.9");
  assert.equal(hasAllowedOrigin(headers, "https://example.com"), true);
  assert.equal(hasAllowedActionOrigin(headers), true);
  assert.equal(hasAllowedOrigin(new Headers({ origin: "https://evil.example" }), "https://example.com"), false);
});

test.after(() => {
  if (originalKey === undefined) delete process.env.INVITATION_DATA_KEY; else process.env.INVITATION_DATA_KEY = originalKey;
  if (originalPassword === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = originalPassword;
  if (originalVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = originalVercel;
  if (originalTrustProxy === undefined) delete process.env.TRUST_PROXY_HEADERS; else process.env.TRUST_PROXY_HEADERS = originalTrustProxy;
});

import { addressRevision, validateAddressEdit } from "../lib/admin-address-edit.ts";
const ie = {country:"IE",fullName:"QA Ireland",street:"Example House",complement:"Test townland",city:"Dublin",state:"Dublin",cep:"d6wp993",number:"",neighborhood:""};
test("Irish addresses accept named houses, optional county/Eircode and normalize D6W",()=>{
  const normalized=validateInvitationAddress(ie,"en");
  assert.equal(normalized.success,true);
  assert.equal(normalized.data.cep,"D6W P993");
  assert.equal(normalized.data.state,"DUBLIN");
  assert.equal(validateInvitationAddress({...ie,cep:"",state:""}).success,true);
  assert.equal(validateInvitationAddress({...ie,cep:"a65f4e2"}).data.cep,"A65 F4E2");
});
test("Irish validation rejects invalid Eircodes, county and missing postal town",()=>{
  for(const cep of ["02108","K1A 0B1","D6W P99","D6W P9B3","D6W P9930"]) assert.equal(validateInvitationAddress({...ie,cep}).success,false);
  assert.equal(validateInvitationAddress({...ie,state:"ON"}).success,false);
  assert.equal(validateInvitationAddress({...ie,city:""}).success,false);
  assert.equal(validateInvitationAddress({...ie,street:""}).success,false);
});
test("address editing retains original name and ignores metadata or injected fields",()=>{
  const result=validateAddressEdit(br,{...ie,fullName:"Injected name",id:"bad",createdAt:"bad",role:"admin"});
  assert.equal(result.success,true);
  assert.equal(result.data.fullName,br.fullName);
  assert.equal(result.data.country,"IE");
  assert.equal(result.data.cep,"D6W P993");
  assert.equal(Object.hasOwn(result.data,"id"),false);
  assert.equal(Object.hasOwn(result.data,"role"),false);
  assert.equal(validateAddressEdit(br,{...br,street:""}).success,false);
});
test("edited payload authenticates with a fresh IV and changes the revision",()=>{
  const oldKey=process.env.INVITATION_DATA_KEY;
  process.env.INVITATION_DATA_KEY=randomBytes(32).toString("base64");
  try {
    const initial=encryptInvitationAddress(br);
    const updated=validateAddressEdit(br,{...br,street:"Rua corrigida"});
    assert.equal(updated.success,true);
    const encrypted=encryptInvitationAddress(updated.data);
    assert.notEqual(initial.iv,encrypted.iv);
    assert.notEqual(addressRevision("id",initial.iv),addressRevision("id",encrypted.iv));
    assert.equal(addressRevision("id",initial.iv),addressRevision("id",initial.iv));
    assert.notEqual(addressRevision("other-id",initial.iv),addressRevision("id",initial.iv));
    assert.deepEqual(decryptInvitationAddress(encrypted),updated.data);
  } finally {if(oldKey===undefined) delete process.env.INVITATION_DATA_KEY;else process.env.INVITATION_DATA_KEY=oldKey;}
});
