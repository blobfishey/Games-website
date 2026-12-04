'use strict';

const http = require('http');
const os = require('os');

/**
 * Makes the server easy to reach on the office Wi-Fi without typing an IP:
 *
 *  1. mDNS: answers "bullis.local" queries on the local network with this machine's IP
 *     (same mechanism printers and AirPlay use). Works on Mac, iPhone, Windows 10+, Linux;
 *     some Android browsers don't support .local names — the QR code / IP link covers those.
 *  2. Port 80 → 3000 redirect, so people can type just "bullis.local" (no ":3000").
 *
 * Both are best-effort: if the network blocks multicast or port 80 is taken, the IP still works.
 * Change the name with BULLIS_HOSTNAME=games (→ games.local).
 */

function lanAddress() {
  const candidates = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal);
  // Prefer typical Wi-Fi/Ethernet private ranges over VPN/virtual adapters.
  const score = (a) => (/^192\.168\./.test(a) ? 3 : /^10\./.test(a) ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 1 : 0);
  candidates.sort((a, b) => score(b.address) - score(a.address));
  return candidates[0] ? candidates[0].address : null;
}

/**
 * Log the first contact from each other device (once per 10 min per address), so you can tell
 * from the console whether coworkers' devices are reaching this machine at all.
 */
const lastSeen = new Map();
function logVisitor(address, what) {
  const ip = String(address || '').replace(/^::ffff:/, '');
  if (!ip || ip === '127.0.0.1' || ip === '::1' || ip === lanAddress()) return;
  const key = `${what}|${ip}`;
  if (Date.now() - (lastSeen.get(key) || 0) < 10 * 60_000) return;
  lastSeen.set(key, Date.now());
  console.log(`  ${what} ${ip}  (${new Date().toLocaleTimeString()})`);
}

function startMdns(hostname) {
  return new Promise((resolve) => {
    let mdns;
    try {
      mdns = require('multicast-dns')();
    } catch (err) {
      resolve({ ok: false, error: err.message });
      return;
    }
    const name = hostname.toLowerCase();
    mdns.on('error', (err) => resolve({ ok: false, error: err.message }));
    mdns.on('query', (query, rinfo) => {
      const ip = lanAddress();
      if (!ip) return;
      const asked = query.questions.some((q) => q.name.toLowerCase() === name && (q.type === 'A' || q.type === 'ANY'));
      if (!asked) return;
      mdns.respond({ answers: [{ name: hostname, type: 'A', ttl: 120, data: ip }] });
      logVisitor(rinfo && rinfo.address, `📡 ${hostname} lookup from`);
    });
    mdns.on('ready', () => resolve({ ok: true, mdns }));
    // multicast-dns has no "ready" in some versions — assume ok shortly after creation.
    setTimeout(() => resolve({ ok: true, mdns }), 300);
  });
}

function startRedirect(port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      logVisitor(req.socket.remoteAddress, '👋 visitor (via port 80) from');
      const host = String(req.headers.host || 'localhost').replace(/:\d+$/, '');
      res.writeHead(302, { Location: `http://${host}:${port}${req.url || '/'}` });
      res.end();
    });
    server.once('error', (err) => resolve({ ok: false, error: err.code || err.message }));
    server.listen(80, '0.0.0.0', () => resolve({ ok: true, server }));
  });
}

async function setupNetwork(port) {
  const hostname = `${(process.env.BULLIS_HOSTNAME || 'bullis').replace(/\.local$/i, '')}.local`;
  const ip = lanAddress();
  const result = {
    ip,
    lanOrigin: ip ? `http://${ip}:${port}` : null,
    hostname,
    mdnsOrigin: null,
    shortUrl: null,
  };
  if (!ip || process.env.BULLIS_MDNS === '0') return result;

  const [mdns, redirect] = await Promise.all([
    startMdns(hostname),
    process.env.BULLIS_PORT80 === '0' ? { ok: false } : startRedirect(port),
  ]);
  if (mdns.ok) {
    result.mdnsOrigin = `http://${hostname}:${port}`;
    result.shortUrl = redirect.ok ? hostname : `${hostname}:${port}`;
  }
  result.port80 = redirect.ok;
  return result;
}

module.exports = { setupNetwork, lanAddress, logVisitor };
