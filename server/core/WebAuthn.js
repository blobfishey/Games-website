'use strict';

const crypto = require('crypto');

const ALGS = { ES256: -7, EdDSA: -8, RS256: -257 };
const FLAG = { UP: 0x01, UV: 0x04, AT: 0x40, ED: 0x80 };
const MAX_DEPTH = 8;

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s, max = 4096) => {
  if (typeof s !== 'string' || !s.length || s.length > max || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  return Buffer.from(s, 'base64url');
};
const sha256 = (data) => crypto.createHash('sha256').update(data).digest();
const same = (a, b) => {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function cborDecode(buf) {
  let pos = 0;
  const need = (n) => { if (pos + n > buf.length) throw new Error('cbor'); };
  const uint = (info) => {
    if (info < 24) return info;
    if (info === 24) { need(1); return buf[pos++]; }
    if (info === 25) { need(2); const v = buf.readUInt16BE(pos); pos += 2; return v; }
    if (info === 26) { need(4); const v = buf.readUInt32BE(pos); pos += 4; return v; }
    if (info === 27) { need(8); const v = buf.readBigUInt64BE(pos); pos += 8; if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('cbor'); return Number(v); }
    throw new Error('cbor');
  };
  const item = (depth) => {
    if (depth > MAX_DEPTH) throw new Error('cbor');
    need(1);
    const b = buf[pos++];
    const major = b >> 5; const info = b & 31;
    if (major === 0) return uint(info);
    if (major === 1) return -1 - uint(info);
    if (major === 2) { const n = uint(info); need(n); const v = buf.subarray(pos, pos + n); pos += n; return Buffer.from(v); }
    if (major === 3) { const n = uint(info); need(n); const v = buf.toString('utf8', pos, pos + n); pos += n; return v; }
    if (major === 4) { const n = uint(info); if (n > 64) throw new Error('cbor'); const out = []; for (let i = 0; i < n; i++) out.push(item(depth + 1)); return out; }
    if (major === 5) {
      const n = uint(info); if (n > 64) throw new Error('cbor');
      const out = new Map();
      for (let i = 0; i < n; i++) { const k = item(depth + 1); if (out.has(k)) throw new Error('cbor'); out.set(k, item(depth + 1)); }
      return out;
    }
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22) return null;
    }
    throw new Error('cbor');
  };
  const value = item(0);
  return { value, length: pos };
}

function coseToKey(cose) {
  if (!(cose instanceof Map)) return null;
  const kty = cose.get(1); const alg = cose.get(3);
  let jwk;
  if (kty === 2 && alg === ALGS.ES256 && cose.get(-1) === 1) {
    const x = cose.get(-2); const y = cose.get(-3);
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) return null;
    jwk = { kty: 'EC', crv: 'P-256', x: b64u(x), y: b64u(y) };
  } else if (kty === 1 && alg === ALGS.EdDSA && cose.get(-1) === 6) {
    const x = cose.get(-2);
    if (!Buffer.isBuffer(x) || x.length !== 32) return null;
    jwk = { kty: 'OKP', crv: 'Ed25519', x: b64u(x) };
  } else if (kty === 3 && alg === ALGS.RS256) {
    const n = cose.get(-1); const e = cose.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256) return null;
    jwk = { kty: 'RSA', n: b64u(n), e: b64u(e) };
  } else return null;
  try {
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    return { alg, key, spki: b64u(key.export({ type: 'spki', format: 'der' })) };
  } catch { return null; }
}

function keyFromSpki(spki, alg) {
  const der = unb64u(spki, 1200);
  if (!der) return null;
  try {
    const key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
    const t = key.asymmetricKeyType;
    if (alg === ALGS.ES256 && t === 'ec' && key.asymmetricKeyDetails.namedCurve === 'prime256v1') return key;
    if (alg === ALGS.EdDSA && t === 'ed25519') return key;
    if (alg === ALGS.RS256 && t === 'rsa' && key.asymmetricKeyDetails.modulusLength >= 2048) return key;
    return null;
  } catch { return null; }
}

function parseAuthData(buf, { attested = false } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) return null;
  const out = { rpIdHash: buf.subarray(0, 32), flags: buf[32], counter: buf.readUInt32BE(33) };
  if (!attested) return (out.flags & FLAG.AT) ? null : out;
  if (!(out.flags & FLAG.AT) || buf.length < 55) return null;
  const idLen = buf.readUInt16BE(53);
  if (idLen < 16 || idLen > 1023 || buf.length < 55 + idLen) return null;
  out.credId = Buffer.from(buf.subarray(55, 55 + idLen));
  let decoded;
  try { decoded = cborDecode(buf.subarray(55 + idLen)); } catch { return null; }
  if (55 + idLen + decoded.length !== buf.length && !(out.flags & FLAG.ED)) return null;
  out.cose = decoded.value;
  return out;
}

function parseClientData(buf, type) {
  if (!Buffer.isBuffer(buf) || buf.length > 2048) return null;
  let cd;
  try { cd = JSON.parse(buf.toString('utf8')); } catch { return null; }
  if (!cd || typeof cd !== 'object' || cd.type !== type || typeof cd.challenge !== 'string' || typeof cd.origin !== 'string') return null;
  if (cd.crossOrigin === true || cd.topOrigin !== undefined) return null;
  return cd;
}

function rpIdFor(origin) {
  try {
    const u = new URL(origin);
    if (u.origin !== origin) return null;
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === 'localhost')) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || u.hostname.startsWith('[')) return null;
    return u.hostname;
  } catch { return null; }
}

function verifyRegistration({ clientDataJSON, attestationObject }, { challenge, origin }) {
  const cdBuf = unb64u(clientDataJSON, 3000);
  const aoBuf = unb64u(attestationObject, 6000);
  const rpId = rpIdFor(origin);
  if (!cdBuf || !aoBuf || !rpId) return null;
  const cd = parseClientData(cdBuf, 'webauthn.create');
  if (!cd || !same(cd.challenge, challenge) || cd.origin !== origin) return null;
  let ao;
  try { const d = cborDecode(aoBuf); if (d.length !== aoBuf.length) return null; ao = d.value; } catch { return null; }
  if (!(ao instanceof Map) || typeof ao.get('fmt') !== 'string' || !Buffer.isBuffer(ao.get('authData'))) return null;
  const ad = parseAuthData(ao.get('authData'), { attested: true });
  if (!ad || !same(ad.rpIdHash, sha256(rpId))) return null;
  if (!(ad.flags & FLAG.UP) || !(ad.flags & FLAG.UV)) return null;
  const k = coseToKey(ad.cose);
  if (!k) return null;
  return { rpId, origin, id: b64u(ad.credId), spki: k.spki, alg: k.alg, counter: ad.counter };
}

function verifyAssertion({ id, clientDataJSON, authenticatorData, signature }, { challenge, origin, cred }) {
  const cdBuf = unb64u(clientDataJSON, 3000);
  const adBuf = unb64u(authenticatorData, 2048);
  const sig = unb64u(signature, 1024);
  if (!cdBuf || !adBuf || !sig || typeof id !== 'string' || !same(id, cred.id)) return null;
  const cd = parseClientData(cdBuf, 'webauthn.get');
  if (!cd || !same(cd.challenge, challenge) || cd.origin !== origin || cd.origin !== cred.origin) return null;
  const ad = parseAuthData(adBuf);
  if (!ad || !same(ad.rpIdHash, sha256(cred.rpId))) return null;
  if (!(ad.flags & FLAG.UP) || !(ad.flags & FLAG.UV)) return null;
  const key = keyFromSpki(cred.spki, cred.alg);
  if (!key) return null;
  const data = Buffer.concat([adBuf, sha256(cdBuf)]);
  let good = false;
  try {
    if (cred.alg === ALGS.ES256) good = crypto.verify('sha256', data, { key, dsaEncoding: 'der' }, sig);
    else if (cred.alg === ALGS.RS256) good = crypto.verify('sha256', data, key, sig);
    else if (cred.alg === ALGS.EdDSA) good = crypto.verify(null, data, key, sig);
  } catch { good = false; }
  return good ? { counter: ad.counter } : null;
}

const counterOk = (stored, got) => (Number(stored) || 0) === 0 && got === 0 ? true : got > (Number(stored) || 0);

module.exports = {
  ALGS, FLAG, cborDecode, coseToKey, keyFromSpki, parseAuthData, rpIdFor, verifyRegistration, verifyAssertion, counterOk, b64u, unb64u, sha256, same,
};
