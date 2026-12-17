'use strict';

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
const Developer = require('./core/Developer');
const DeveloperSigner = require('./core/DeveloperSigner');
const Tunnel = require('./core/Tunnel');
const Parkour = require('./core/Parkour');
const Advent = require('./core/Advent');
const Cuckillion = require('./core/Cuckillion');
const Hub = require('./core/Hub');
const CloudSync = require('./core/CloudSync');
const Lock = require('./core/Lock');
const LockAction = require('./core/LockAction');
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
  const lock = new Lock();
  const auth = new Auth({ port: PORT, lock });
  const accounts = new Accounts(auth);
  const moderation = new Moderation();
  const manager = new RoomManager({ io, registry, stats, wallet, auth, accounts, moderation, lanOrigin, network, lock });
  wallet.attach(io, manager);
  manager.hub = new Hub({ io, manager, wallet, moderation });
  manager.parkour = await new Parkour({ io, manager, wallet }).init();
  (await new Advent({ wallet }).init()).attach(io, manager);
  (await new Cuckillion({ wallet, stats }).init()).attach(io, manager);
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
  const ownOrigins = () => ({
    local: [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, `http://[::1]:${PORT}`],
    lan: [network.lanOrigin, network.mdnsOrigin, network.shortUrl && `http://${network.shortUrl}`].map((o) => String(o || '').trim()).filter(Boolean),
    tunnel: network.publicOrigin || null,
    extra: String(process.env.BULLIS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean),
  });
  manager.developer = new Developer({ io, manager, auth, moderation, staff, origins: ownOrigins });
  const { cloud, line: cloudLine } = CloudSync.create({ accounts, wallet, stats, parkour: manager.parkour, registry }, process.env, lock);
  if (cloud) { manager.cloud = cloud; cloud.wire({ manager, wallet, staff }); }
  lock.setStores([accounts, wallet, stats, manager.parkour]);
  lock.join = async () => {
    if (cloud) return cloud.join();
    if (lock.code) throw new Error('No cloud accounts to load.');
    return null;
  };
  const locker = cloud ? new LockAction({ lock, cloud, auth }) : null;

  Shutdown.saves({ wallet, stats, manager, cloud });
  const updater = new Updater({ io, auth, port: PORT, tunnel, lock, locker });
  const shell = updater.shell(PUBLIC_DIR);

  app.disable('x-powered-by');
  app.use((req, _res, next) => {
    const via = req.headers['x-forwarded-for'];
    if (via && /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(req.socket.remoteAddress)) logVisitor(String(via).split(',')[0].trim(), '🌍 visitor (internet link) from');
    else logVisitor(req.socket.remoteAddress, '👋 visitor from');
    next();
  });
  app.get(['/', '/index.html'], shell);
  app.use(express.static(PUBLIC_DIR, {
    extensions: ['html'],
    setHeaders: (res, file) => { if (/\.(js|mjs|css|html|json)$/i.test(file)) res.setHeader('Cache-Control', 'no-cache'); },
  }));
  app.use('/vendor/three', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'build')));

  app.get('/api/games', (_req, res) => res.json(registry.list()));
  app.get('/api/rooms', (_req, res) => res.json(manager.publicRooms()));
  app.get('/api/qr', async (req, res) => {
    const text = String(req.query.text || '');
    const allowed = [lanOrigin, network.mdnsOrigin, network.publicOrigin, `http://localhost:${PORT}`].filter(Boolean);
    if (text.length > 300 || !allowed.some((o) => text.startsWith(o))) return res.status(400).end();
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0d0e1f', light: '#ffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'max-age=3600').send(svg);
  });
  app.get('/api/lag/echo', (_req, res) => res.set('Cache-Control', 'no-store').status(204).end());
  app.get('/api/health', (_req, res) => res.json({ ok: true, ...manager.serverStats() }));
  app.get('/api/network', (_req, res) => res.json({ ...manager.publicNetwork(), tunnelState: tunnel.state }));

  app.get('*', shell);

  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.error(`\n❌ Port ${PORT} is already in use: is Bullis Games already running?\n`);
    process.exit(76);
  });
  await lock.start();
  lock.onChange((locked, why) => { if (locked && why === 'update') setTimeout(() => updater.check(), 500); });
  server.listen(PORT, HOST, () => {
    if (process.send) process.send({ type: 'ready' });
    updater.start();
    DeveloperSigner.start();
    if (lock.locked) console.log(`   🔒 Update required (no accounts or staff here): ${lock.explain()}`);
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
    if (auth.owner) console.log(`   👑 Owner's computer: staff powers work from http://localhost:${PORT} here.`);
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
