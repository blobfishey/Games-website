import { toast } from '../../js/core/ui.js';
import { createMini } from './play/mini.js';
import { buildLounge } from './play/lounge.js';
import { buildDarts } from './play/darts.js';
import { buildHockey } from './play/hockey.js';
import { buildKitchen } from './den/kitchen.js';
import { buildMemories } from './den/memories.js';
import { buildCozy } from './den/cozy.js';

export function buildDen(ctx) {
  const den = { ...ctx, say: (text) => toast(text, 'info', 2600) };
  const mini = createMini(den);
  buildCozy(den);
  buildLounge(den, mini);
  buildDarts(den, mini);
  buildHockey(den, mini);
  buildKitchen(den);
  buildMemories(den);
  ctx.mini = mini;
}
