// Renders a game's `meta.settings` schema as a form. Games get this for free.
import { h } from './ui.js';

/**
 * @param {object[]} schema
 * @param {object} values
 * @param {{ editable: boolean, onChange: (key, value) => void, unbounded?: boolean }} opts
 *   unbounded (staff): numbers accept any value — no min/max, no rounding.
 * @returns {{ el: HTMLElement, update(values): void }}
 */
export function settingsForm(schema, values, { editable, onChange, unbounded = false, idPrefix = 'set' }) {
  const setters = {};
  const el = h('div.settings-form');

  for (const f of schema) {
    const id = `${idPrefix}-${f.key}`;
    const title = f.description || '';
    if (f.type === 'boolean') {
      const input = h('input', { type: 'checkbox', id, checked: Boolean(values[f.key]), disabled: !editable,
        onchange: () => onChange(f.key, input.checked) });
      setters[f.key] = (v) => { input.checked = Boolean(v); };
      el.append(h('label.setting.bool', { for: id, title },
        h('span.label', f.label),
        h('span.switch', input, h('span.track'))));
    } else if (f.type === 'select') {
      const sel = h('select.select', { id, disabled: !editable, onchange: () => onChange(f.key, sel.value) },
        f.options.map((o) => h('option', { value: o.value }, o.label)));
      sel.value = values[f.key];
      setters[f.key] = (v) => { if (document.activeElement !== sel) sel.value = v; };
      el.append(h('div.setting', { title }, h('label.label', { for: id }, f.label), sel,
        f.description && h('div.hint', f.description)));
    } else if (f.type === 'number') {
      const step = f.step || 1;
      const input = h('input', {
        id, type: 'number', value: values[f.key], disabled: !editable,
        min: unbounded ? null : f.min, max: unbounded ? null : f.max, step: unbounded ? 'any' : step,
        onchange: () => commit(Number(input.value)),
      });
      const commit = (v) => {
        if (!Number.isFinite(v)) v = values[f.key];
        if (unbounded) v = Number(v.toFixed(6));
        else v = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, v));
        input.value = v;
        onChange(f.key, v);
      };
      const minus = h('button', { type: 'button', disabled: !editable, 'aria-label': `Decrease ${f.label}`,
        onclick: () => commit(Number(input.value) - step) }, '−');
      const plus = h('button', { type: 'button', disabled: !editable, 'aria-label': `Increase ${f.label}`,
        onclick: () => commit(Number(input.value) + step) }, '+');
      setters[f.key] = (v) => { if (document.activeElement !== input) input.value = v; };
      el.append(h('div.setting', { title }, h('label.label', { for: id }, f.label),
        h(`div.stepper${unbounded ? '.unbounded' : ''}`, minus, input, plus)));
    } else if (f.type === 'text') {
      const input = h('input.input', { id, value: values[f.key] ?? '', maxlength: f.maxLength || 200, disabled: !editable,
        onchange: () => onChange(f.key, input.value) });
      setters[f.key] = (v) => { if (document.activeElement !== input) input.value = v ?? ''; };
      el.append(h('div.setting', { title }, h('label.label', { for: id }, f.label), input));
    }
  }

  return {
    el,
    update(next) {
      values = next;
      for (const [k, set] of Object.entries(setters)) if (k in next) set(next[k]);
    },
  };
}
