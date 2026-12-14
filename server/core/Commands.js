'use strict';

const { cleanText, randomId, randInt } = require('./utils');

const CORE = [
  { name: 'help', aliases: ['h', 'commands', '?'], args: '', description: 'List every command' },
  { name: 'me', aliases: ['emote'], args: '<action>', description: 'Emote, e.g. /me does a little dance' },
  { name: 'roll', aliases: ['dice', 'r'], args: '[sides]', description: 'Roll a die (default 6 sides)' },
  { name: 'flip', aliases: ['coin'], args: '', description: 'Flip a coin' },
  { name: 'pick', aliases: ['choose'], args: '<a, b, c…>', description: 'Pick one option at random' },
  { name: 'players', aliases: ['who', 'online'], args: '', description: 'Who is in this room' },
  { name: 'shrug', aliases: [], args: '[text]', description: 'Append ¯\\_(ツ)_/¯' },
  { name: 'tableflip', aliases: ['flipt'], args: '[text]', description: '(╯°□°)╯︵ ┻━┻' },
  { name: 'clear', aliases: ['cls'], args: '', description: 'Clear your chat window (just for you)' },
];

const STAFF = [
  { name: 'announce', aliases: ['a'], args: '<message>', description: 'Staff: post a 📢 announcement in this room', staff: true },
  { name: 'kick', aliases: [], args: '<name>', description: 'Staff: remove a player from the room', staff: true },
  { name: 'mute', aliases: [], args: '<name> [minutes]', description: 'Staff: mute a player\'s chat', staff: true },
  { name: 'unmute', aliases: [], args: '<name>', description: 'Staff: unmute a player', staff: true },
  { name: 'fx', aliases: [], args: '<effect>', description: 'Staff: troll the room (flip, spin, drunk, confetti, boom, disco…)', staff: true },
];
const FX_OK = new Set(['confetti', 'boom', 'shake', 'flip', 'spin', 'rainbow', 'invert', 'drunk', 'tiny', 'comic', 'disco', 'earthquake']);

function cleanMultiline(text, max) {
  return String(text).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, max);
}

function findCommand(list, name) {
  return list.find((c) => c.name === name || (c.aliases || []).includes(name));
}

class Commands {
  constructor(manager) {
    this.manager = manager;
  }

  static catalog(registry, { staff = false } = {}) {
    return {
      core: CORE,
      staff: staff ? STAFF : [],
      games: Object.fromEntries([...registry.games.values()].map((G) => [G.meta.id, (G.meta.commands || []).filter((c) => !c.hidden)])),
    };
  }

  handle(room, player, text) {
    if (!text.startsWith('/') || text.startsWith('//')) return false;
    const [rawName, ...rest] = text.slice(1).split(/\s+/);
    const name = rawName.toLowerCase();
    const args = rest.join(' ').trim();
    const ctx = this.makeContext(room, player, name, args);
    if (!name) return true;

    const GameClass = this.manager.registry.get(room.gameId);
    const gameCmd = GameClass && findCommand(GameClass.meta.commands || [], name);
    try {
      const locked = this.manager.updateRequired && this.manager.updateRequired();
      if (gameCmd && !(gameCmd.hidden && locked)) {
        GameClass.onCommand(gameCmd.name, args, ctx);
      } else if (gameCmd) {
        ctx.reply(`🔒 ${locked.error}`);
      } else if (findCommand(CORE, name)) {
        this.core(findCommand(CORE, name).name, args, ctx);
      } else if (findCommand(STAFF, name)) {
        if (locked) ctx.reply(`🔒 ${locked.error}`);
        else if (ctx.isStaff) this.staff(findCommand(STAFF, name).name, args, ctx);
        else if (ctx.isStaffView) this.staffView(findCommand(STAFF, name).name, args, ctx);
        else ctx.reply(`Unknown command /${name}. Type /help.`);
      } else {
        ctx.reply(`Unknown command /${name}. Type /help for the list.`);
      }
    } catch (err) {
      console.error(`[${room.code}] /${name} crashed`, err);
      ctx.reply('That command hit an error.');
    }
    return true;
  }

  makeContext(room, player, name, args) {
    const muted = Boolean(this.manager.moderation.mutedUntil(player.id));
    const isStaff = Boolean(player.staff);
    const ctx = {
      room,
      player,
      args,
      isStaff,
      isStaffView: !isStaff && Boolean(player.staffView),
      echo: (text, kind = 'cmd-public') => room.sendTo(player.id, 'room:chat', {
        id: randomId(4), system: true, kind, text: cleanMultiline(text, 600), ts: Date.now(),
      }),
      game: room.game,
      reply: (text) => room.sendTo(player.id, 'room:chat', {
        id: randomId(4), system: true, kind: 'cmd', private: true, text: cleanMultiline(text, 3000), ts: Date.now(),
      }),
      say: (text, kind = 'cmd-public') => {
        if (muted) return ctx.reply('🔇 You are muted.');
        room._pushChat({ id: randomId(4), system: true, kind, text: cleanMultiline(text, 600), ts: Date.now() });
      },
      sayAs: (text) => {
        if (muted) return ctx.reply('🔇 You are muted.');
        room._pushChat({
          id: randomId(4), playerId: player.id, name: player.name, avatar: player.avatar, color: player.color,
          text: cleanText(String(text), 300), ts: Date.now(), staff: player.staffView && !player.incognito, verified: player.verified,
        });
      },
      findPlayer: (q) => {
        const s = String(q || '').toLowerCase().replace(/^@/, '');
        if (!s) return null;
        return room.players.find((p) => p.name.toLowerCase() === s)
          || room.players.find((p) => p.name.toLowerCase().startsWith(s))
          || room.players.find((p) => p.name.toLowerCase().includes(s)) || null;
      },
    };
    return ctx;
  }

  core(name, args, ctx) {
    const { player, room } = ctx;
    switch (name) {
      case 'help': {
        const G = this.manager.registry.get(room.gameId);
        const fmt = (c) => `/${c.name}${c.args ? ` ${c.args}` : ''}${c.aliases && c.aliases.length ? ` (/${c.aliases.join(', /')})` : ''} — ${c.description}`;
        const lines = ['📖 Commands:', ...CORE.map(fmt)];
        const listed = G && (G.meta.commands || []).filter((c) => !c.hidden);
        if (listed && listed.length) lines.push(`${G.meta.icon} ${G.meta.name}:`, ...listed.map(fmt));
        if (ctx.isStaff || ctx.isStaffView) lines.push('🛡️ Staff:', ...STAFF.map(fmt));
        ctx.reply(lines.join('\n'));
        break;
      }
      case 'me':
        if (!ctx.args) return ctx.reply('Usage: /me <action>');
        ctx.say(`${player.avatar} ${player.name} ${ctx.args}`, 'emote');
        break;
      case 'roll': {
        const sides = Math.min(1_000_000, Math.max(2, parseInt(ctx.args, 10) || 6));
        ctx.say(`🎲 ${player.name} rolled ${randInt(1, sides)} (1–${sides})`);
        break;
      }
      case 'flip':
        ctx.say(`🪙 ${player.name} flipped ${Math.random() < 0.5 ? 'heads' : 'tails'}`);
        break;
      case 'pick': {
        const options = ctx.args.split(/\s*[,|]\s*|\s+or\s+/i).map((s) => s.trim()).filter(Boolean);
        if (options.length < 2) return ctx.reply('Usage: /pick pizza, tacos, sushi');
        ctx.say(`🎯 ${player.name} asked me to pick… ${options[randInt(0, options.length - 1)]}!`);
        break;
      }
      case 'players': {
        const list = room.players.map((p) => `${p.avatar} ${p.name}${p.id === room.hostId ? ' 👑' : ''}${p.isBot ? ' (bot)' : ''}${p.connected ? '' : ' (offline)'}`
          + (room.status === 'playing' && !room.game?.isParticipant(p.id) ? ' 👀' : ''));
        ctx.reply(`👥 ${room.players.length}/${room.maxPlayers} in ${room.name}:\n${list.join('\n')}`);
        break;
      }
      case 'shrug':
        ctx.sayAs(`${ctx.args ? `${ctx.args} ` : ''}¯\\_(ツ)_/¯`);
        break;
      case 'tableflip':
        ctx.sayAs(`${ctx.args ? `${ctx.args} ` : ''}(╯°□°)╯︵ ┻━┻`);
        break;
      case 'clear':
        room.sendTo(player.id, 'room:chatClear', {});
        break;
      default:
        ctx.reply('Unknown command.');
    }
  }

  staffView(name, args, ctx) {
    const { room } = ctx;
    const [first, ...more] = args.split(/\s+/);
    const log = (text) => this.manager.moderation.blocked(`${ctx.player.name} (staff, via chat)`, text);
    switch (name) {
      case 'announce':
        if (!args) return ctx.reply('Usage: /announce <message>');
        ctx.echo(`📢 ${cleanText(args, 300)}`, 'staff');
        log(`Said in ${room.code}: "${args}"`);
        break;
      case 'kick': {
        const t = ctx.findPlayer(args);
        if (!t || t.id === ctx.player.id) return ctx.reply(`No player matching "${args}".`);
        ctx.echo(`${t.avatar} ${t.name} was removed by staff.`, 'leave');
        log(`Kicked ${t.name}`);
        break;
      }
      case 'mute': {
        const t = ctx.findPlayer(first);
        if (!t || t.isBot) return ctx.reply(`No player matching "${first || ''}".`);
        const minutes = Math.min(1440, Math.max(1, parseInt(more[0], 10) || 5));
        ctx.reply(`🔇 Muted ${t.name} for ${minutes} min.`);
        log(`Muted ${t.name} for ${minutes} min`);
        break;
      }
      case 'unmute': {
        const t = ctx.findPlayer(args);
        if (!t) return ctx.reply(`No player matching "${args}".`);
        ctx.reply(`🔊 Unmuted ${t.name}.`);
        log(`Unmuted ${t.name}`);
        break;
      }
      case 'fx': {
        const type = (first || '').toLowerCase();
        if (!FX_OK.has(type)) return ctx.reply(`Effects: ${[...FX_OK].join(', ')}`);
        room.sendTo(ctx.player.id, 'fx', { type, duration: Math.min(30, Math.max(2, parseInt(more[0], 10) || 8)) });
        log(`FX ${type} → room ${room.code}`);
        break;
      }
      default:
        ctx.reply('Unknown staff command.');
    }
  }

  staff(name, args, ctx) {
    const { room } = ctx;
    const [first, ...more] = args.split(/\s+/);
    const by = `${ctx.player.name} (staff, via chat)`;
    switch (name) {
      case 'announce':
        if (!args) return ctx.reply('Usage: /announce <message>');
        room.staffSay(args);
        this.manager.moderation.record(by, `Said in ${room.code}: "${args}"`);
        break;
      case 'kick': {
        const t = ctx.findPlayer(args);
        if (!t || t.id === ctx.player.id) return ctx.reply(`No player matching "${args}".`);
        if (!t.isBot) room.sendTo(t.id, 'room:kicked', { reason: 'You were removed by staff.' });
        room.removePlayer(t.id, 'was removed by staff');
        this.manager.moderation.record(by, `Kicked ${t.name}`);
        break;
      }
      case 'mute': {
        const t = ctx.findPlayer(first);
        if (!t || t.isBot) return ctx.reply(`No player matching "${first || ''}".`);
        const minutes = Math.min(1440, Math.max(1, parseInt(more[0], 10) || 5));
        this.manager.moderation.mute(t.id, minutes);
        room.sendTo(t.id, 'toast', { type: 'warn', text: `🔇 A staff member muted your chat for ${minutes} min.` });
        ctx.reply(`🔇 Muted ${t.name} for ${minutes} min.`);
        this.manager.moderation.record(by, `Muted ${t.name} for ${minutes} min`);
        break;
      }
      case 'unmute': {
        const t = ctx.findPlayer(args);
        if (!t) return ctx.reply(`No player matching "${args}".`);
        this.manager.moderation.unmute(t.id);
        room.sendTo(t.id, 'toast', { type: 'success', text: '🔊 You can chat again.' });
        ctx.reply(`🔊 Unmuted ${t.name}.`);
        this.manager.moderation.record(by, `Unmuted ${t.name}`);
        break;
      }
      case 'fx': {
        const type = (first || '').toLowerCase();
        if (!FX_OK.has(type)) return ctx.reply(`Effects: ${[...FX_OK].join(', ')}`);
        room.broadcast('fx', { type, duration: Math.min(30, Math.max(2, parseInt(more[0], 10) || 8)) });
        this.manager.moderation.record(by, `FX ${type} → room ${room.code}`);
        break;
      }
      default:
        ctx.reply('Unknown staff command.');
    }
  }
}

module.exports = Commands;
