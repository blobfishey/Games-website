'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const CONFIG_FILE = path.join(__dirname, '..', '..', 'data', 'config.json');

/**
 * The internet link (optional): a tunnel to this server, for people whose devices can't reach it over the Wi-Fi
 * (a guest or BYOD network that's walled off from the main one, a VPN, a web filter, a Mac browser without Local
 * Network access, a phone on mobile data). It's https, so browsers that insist on https are happy too. Anyone with
 * the link can join while it's on. Turn it on with `npm run share` (BULLIS_TUNNEL=1) or from the staff panel.
 *
 * Two providers (data/config.json → "tunnel": { … }, re-read every time it starts; or the env vars):
 *
 *  - Cloudflare (cloudflared; used when it's installed, unless provider says otherwise). No "you are about to
 *    visit" page.
 *      · No setup: a quick tunnel, a new https://four-random-words.trycloudflare.com each time.
 *      · Your own domain (short, never changes): a named tunnel. With the domain on Cloudflare, once:
 *          cloudflared tunnel login; cloudflared tunnel create bullis; cloudflared tunnel route dns bullis play.example.com
 *        then "tunnel": { "cloudflareTunnel": "bullis", "url": "https://play.example.com" }.
 *  - ngrok (provider "ngrok"): needs a free account token (ngrok config add-authtoken …). Free accounts get one
 *    fixed domain (dashboard → Domains): "tunnel": { "provider": "ngrok", "ngrokDomain": "your-name.ngrok-free.app" }.
 *    Free ngrok shows its "you are about to visit" page once per browser; paid plans don't.
 *
 * onChange(tunnel) runs whenever its state changes: tunnel.state 'off' | 'starting' | 'on' | 'error', tunnel.url
 * (when on), tunnel.error (a sentence a person can act on), tunnel.provider.
 */
class Tunnel {
  constructor(port, onChange = () => {}) {
    this.port = port;
    this.onChange = onChange;
    this.proc = null;
    this.state = 'off';
    this.url = null;
    this.error = null;
    this.provider = null;
    process.on('exit', () => { if (this.proc) this.proc.kill(); });
  }

  info() {
    return { state: this.state, url: this.url, error: this.error, provider: this.provider };
  }

  /** Which provider, and how to run it. */
  plan() {
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')).tunnel || {}; } catch { /* (no config: the defaults) */ }
    const env = process.env;
    const cloudflared = env.BULLIS_CLOUDFLARED || 'cloudflared';
    const ngrok = env.BULLIS_NGROK || 'ngrok';
    const has = (cmd) => { try { return spawnSync(cmd, ['--version'], { stdio: 'ignore', timeout: 5000 }).status === 0; } catch { return false; } };
    let provider = String(env.BULLIS_TUNNEL_PROVIDER || cfg.provider || 'auto').toLowerCase();
    if (provider === 'auto') provider = has(cloudflared) ? 'cloudflare' : 'ngrok';
    const origin = `http://localhost:${this.port}`;
    if (provider === 'cloudflare') {
      const name = env.BULLIS_CLOUDFLARE_TUNNEL || cfg.cloudflareTunnel;
      const url = env.BULLIS_TUNNEL_URL || cfg.url;
      if (name && url) return { provider, cmd: cloudflared, args: ['tunnel', '--no-autoupdate', 'run', '--url', origin, name], fixed: url.replace(/\/$/, '') };
      return { provider, cmd: cloudflared, args: ['tunnel', '--no-autoupdate', '--url', origin] };
    }
    const domain = env.BULLIS_NGROK_DOMAIN || cfg.ngrokDomain;
    const d = domain ? [`--url=${/^https?:\/\//.test(domain) ? domain : `https://${domain}`}`] : [];
    return { provider: 'ngrok', cmd: ngrok, args: ['http', String(this.port), '--log', 'stdout', '--log-format', 'json', ...d] };
  }

  start() {
    if (this.proc) return;
    const p = this.plan();
    this.provider = p.provider;
    this.set('starting', null, null);
    let proc;
    try {
      proc = spawn(p.cmd, p.args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      this.set('error', null, err.message);
      return;
    }
    this.proc = proc;
    let lastErr = '';
    const onLine = (line) => {
      if (p.provider === 'ngrok') {
        let j;
        try { j = JSON.parse(line); } catch { return; }
        if (typeof j.url === 'string' && /^https:\/\//.test(j.url)) this.up(j.url);
        else if (j.lvl === 'eror' || j.lvl === 'crit') lastErr = String(j.err || j.msg || '');
        return;
      }
      // cloudflared: a quick tunnel prints its address; a named one says it's connected
      const m = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !p.fixed) this.up(m[0]);
      else if (p.fixed && /Registered tunnel connection/i.test(line)) this.up(p.fixed);
      else if (/\b(ERR|error|failed)\b/i.test(line)) lastErr = line.replace(/^\S+\s+ERR\s+/, '').trim();
    };
    for (const stream of [proc.stdout, proc.stderr]) {
      let buf = '';
      stream.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
      });
    }
    proc.on('error', (err) => {
      if (this.proc !== proc) return;
      this.proc = null;
      clearTimeout(this.timer);
      const what = p.provider === 'ngrok' ? 'ngrok' : 'cloudflared';
      this.set('error', null, err.code === 'ENOENT' ? `${what} isn't installed on this computer (brew install ${what}).` : err.message);
    });
    proc.on('close', () => { // (after its output's all in)
      if (this.proc !== proc) return;
      this.proc = null;
      clearTimeout(this.timer);
      if (this.state !== 'off') this.set('error', null, friendly(lastErr) || `${p.provider === 'ngrok' ? 'ngrok' : 'cloudflared'} stopped.`);
    });
    this.timer = setTimeout(() => {
      if (this.state === 'starting') { this.stop(); this.set('error', null, friendly(lastErr) || "The tunnel didn't start in time."); }
    }, 30_000);
  }

  up(url) {
    if (this.state === 'on' && this.url === url) return;
    clearTimeout(this.timer);
    this.set('on', url, null);
  }

  stop() {
    clearTimeout(this.timer);
    const p = this.proc;
    this.proc = null;
    if (p) p.kill();
    this.set('off', null, null);
  }

  set(state, url, error) {
    this.state = state; this.url = url; this.error = error;
    try { this.onChange(this); } catch (err) { console.error('tunnel onChange failed', err); }
  }
}

/** The providers' errors, as something to do about them. */
function friendly(msg) {
  if (!msg) return '';
  if (/authtoken|ERR_NGROK_4018|authentication failed|verified account/i.test(msg)) {
    return 'ngrok needs your (free) account token: sign up at ngrok.com, then run "ngrok config add-authtoken YOUR_TOKEN" once.';
  }
  if (/ERR_NGROK_108|simultaneous|limited to 1/i.test(msg)) return 'ngrok is already running somewhere else on your account (the free plan allows one). Close it and try again.';
  if (/ERR_NGROK_(313|319|320)|domain .*(not|reserved)/i.test(msg)) return `ngrok won't use that domain: check "ngrokDomain" in data/config.json matches the one in your ngrok dashboard (${msg.slice(0, 120)})`;
  if (/cert\.pem|origin certificate|tunnel credentials/i.test(msg)) return 'cloudflared isn\'t set up for that named tunnel yet: run "cloudflared tunnel login", then create it (see the README).';
  return msg.length > 220 ? `${msg.slice(0, 220)}…` : msg;
}

module.exports = Tunnel;
