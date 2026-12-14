'use strict';

// (first: from here on, Ctrl+C and friends save what's waiting before the server goes)
const Shutdown = require('./core/Shutdown');
Shutdown.listen();

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const GameRegistry = require('./core/GameRegistry');
const RoomManager = require('./core/RoomManager');
const Stats = require('./core/Stats');
const Wallet = require('./core/Wallet');
const Auth = require('./core/Auth');
const Accounts = require('./core/Accounts');
const Moderation = require('./core/Moderation');
const Staff = require('./core/Staff');
const Tunnel = require('./core/Tunnel');
const Parkour = require('./core/Parkour');
const Advent = require('./core/Advent');
const CloudSync = require('./core/CloudSync');
const Updater = require('./core/Updater');
const { setupNetwork, logVisitor } = require('./core/Network');
const QRCode = require('qrcode');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

async function main() {
  console.log('\n💣 Bullis Games is starting...');
  const registry = new GameRegistry();
  await registry.loadAll();
  const stats = new Stats(registry);
  const wallet = new Wallet({ registry });

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10_000, pingTimeout: 8_000 });

  const network = await setupNetwork(PORT);
  const { lanOrigin } = network;
  const auth = new Auth();
  const accounts = new Accounts(auth);
  const moderation = new Moderation();
  const manager = new RoomManager({ io, registry, stats, wallet, auth, accounts, moderation, lanOrigin, network });
  wallet.attach(io, manager);
  // 🧗 parkour practice (Run from Verity): its quick subservers, on these same sockets (core/Parkour.js)
  manager.parkour = await new Parkour({ io, manager, wallet }).init();
  // 🎄 the Christmas advent calendar (December 14–31): its doors and gifts (core/Advent.js, core/advent-gifts.js)
  (await new Advent({ wallet }).init()).attach(io, manager);
  // the internet link (optional, through ngrok): for devices that can't reach this computer over the Wi-Fi
  const tunnel = new Tunnel(PORT, (t) => {
    network.publicOrigin = t.state === 'on' ? t.url : null;
    network.tunnel = t.info();
    io.emit('server:network', manager.publicNetwork());
    if (t.state === 'on') console.log(`\n   🌍 Internet link: ${t.url}   (works from any network; anyone with it can join, so share it carefully)\n`);
    else if (t.state === 'error') console.log(`\n   🌍 Internet link didn't start: ${t.error}\n`);
    else if (t.state === 'off') console.log('   🌍 Internet link off.');
  });
  network.tunnel = tunnel.info();
  const staff = new Staff({ io, manager, auth, moderation, registry, stats, tunnel });
  // cloud-linked accounts, if data/cloud.json is there: the same accounts on every server with the key (core/CloudSync.js)
  const { cloud, line: cloudLine } = CloudSync.create({ accounts, wallet, stats, parkour: manager.parkour, registry });
  if (cloud) { manager.cloud = cloud; cloud.wire({ manager, wallet, staff }); }

  Shutdown.saves({ wallet, stats, manager, cloud });
  // push updates (core/Updater.js): this server's version, the update buttons, and auto-update under `npm start`
  const updater = new Updater({ io, auth, port: PORT, tunnel });
  const shell = updater.shell(PUBLIC_DIR);

  app.disable('x-powered-by');
  app.use((req, _res, next) => {
    const via = req.headers['x-forwarded-for'];
    if (via && /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(req.socket.remoteAddress)) logVisitor(String(via).split(',')[0].trim(), '🌍 visitor (internet link) from');
    else logVisitor(req.socket.remoteAddress, '👋 visitor from');
    next();
  });
  app.get(['/', '/index.html'], shell);
  // (the browser checks every file with the server before using its copy, so a reload never mixes old and new code)
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
  // 3D engine for games like Bullis Craft, served locally so it works on locked-down networks.
  app.use('/vendor/three', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'build')));

  app.get('/api/games', (_req, res) => res.json(registry.list()));
  app.get('/api/rooms', (_req, res) => res.json(manager.publicRooms()));
  // QR code (SVG) for invite links — only for links that point at this server.
  app.get('/api/qr', async (req, res) => {
    const text = String(req.query.text || '');
    const allowed = [lanOrigin, network.mdnsOrigin, network.publicOrigin, `http://localhost:${PORT}`].filter(Boolean);
    if (text.length > 300 || !allowed.some((o) => text.startsWith(o))) return res.status(400).end();
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0d0e1f', light: '#ffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'max-age=3600').send(svg);
  });
  // (a tiny reply for the lag check: a round trip that doesn't wait behind the game's own updates: core/Lag.js)
  app.get('/api/lag/echo', (_req, res) => res.set('Cache-Control', 'no-store').status(204).end());
  app.get('/api/health', (_req, res) => res.json({ ok: true, ...manager.serverStats() }));
  // How to reach this server (the same info every browser gets), plus whether the internet link is on, starting,
  // off or failed. The Dock launcher (launcher/) reads it to open the internet link.
  app.get('/api/network', (_req, res) => res.json({ ...manager.publicNetwork(), tunnelState: tunnel.state }));

  // Single-page app: every other route serves the shell (e.g. /room/ABCD).
  app.get('*', shell);

  // (its own exit code: the launcher mustn't take a port that's in use for a broken update)
  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.error(`\n❌ Port ${PORT} is already in use: is Bullis Games already running?\n`);
    process.exit(76);
  });
  server.listen(PORT, HOST, () => {
    if (process.send) process.send({ type: 'ready' });
    updater.start();
    console.log(`\n✅ Bullis Games running at http://localhost:${PORT}`);
    if (network.shortUrl) console.log(`   📶 Coworkers on the Wi-Fi can type: ${network.shortUrl}   (or ${lanOrigin})`);
    else if (lanOrigin) console.log(`   📶 Coworkers on the Wi-Fi can join at ${lanOrigin}`);
    console.log('   (Other devices that reach this server show up below as 👋 / 📡 lines.)');
    console.log(auth.googleClientId
      ? `   🔐 Google sign-in: ON${auth.allowedDomain ? ` (only @${auth.allowedDomain})` : ''} · staff emails: ${auth.staffEmails().length}`
      : '   🔐 Google sign-in: off (add googleClientId to data/config.json to enable)');
    console.log(auth.staffKeyHashed
      ? '   🛡️  Staff key: set (stored only as a hash)'
      : `   🛡️  Staff key: ${auth.staffKey}  (also in data/staff-key.txt — keep it secret)`);
    console.log(process.env.BULLIS_TUNNEL === '1'
      ? '   🌍 Starting the internet link…'
      : '   🌍 Someone can\'t get in over the Wi-Fi? Start an internet link: npm run share (or the staff panel → Settings).');
    console.log('');
    if (process.env.BULLIS_TUNNEL === '1') tunnel.start();
    if (cloud) cloud.hello().then((l) => { console.log(l); cloud.start(); });
    else console.log(cloudLine);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
