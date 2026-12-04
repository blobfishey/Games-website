// Bullis Craft — blocky player models for other people in the world.

const SKIN = 0xe2b48c;
const PANTS = 0x3b4a8c;
const SHOES = 0x2a2a33;
const HAIR = 0x4a3020;

function box(T, w, h, d, color) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color }));
  m.userData.base = new T.Color(color); // the client re-tints this every frame for lighting
  return m;
}

/** A limb that swings from its top (pivot group at the joint). */
function limb(T, w, h, d, color, bottomColor) {
  const pivot = new T.Group();
  const upper = box(T, w, h * 0.8, d, color);
  upper.position.y = -h * 0.4;
  const lower = box(T, w, h * 0.2, d, bottomColor ?? color);
  lower.position.y = -h * 0.9;
  pivot.add(upper, lower);
  return pivot;
}

function nameTag(T, name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px Nunito, system-ui, sans-serif, "Noto Color Emoji"';
  const w = Math.min(248, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.beginPath();
  g.roundRect((256 - w) / 2, 8, w, 46, 12);
  g.fill();
  g.fillStyle = color || '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128, 32);
  const tex = new T.CanvasTexture(c);
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 20;
  return s;
}

export function makeAvatar(T, { name, color }) {
  const root = new T.Group();
  const body = new T.Group(); // everything except the name tag (sneak tilt)
  root.add(body);
  const shirt = new T.Color(color || '#8b5cf6').getHex();

  const legL = limb(T, 0.25, 0.75, 0.25, PANTS, SHOES);
  const legR = limb(T, 0.25, 0.75, 0.25, PANTS, SHOES);
  legL.position.set(-0.125, 0.75, 0);
  legR.position.set(0.125, 0.75, 0);

  const torso = box(T, 0.5, 0.75, 0.25, shirt);
  torso.position.y = 1.125;

  const armL = limb(T, 0.25, 0.75, 0.25, shirt, SKIN);
  const armR = limb(T, 0.25, 0.75, 0.25, shirt, SKIN);
  armL.position.set(-0.375, 1.5, 0);
  armR.position.set(0.375, 1.5, 0);

  const head = new T.Group();
  head.position.y = 1.5;
  const skull = box(T, 0.5, 0.5, 0.5, SKIN);
  skull.position.y = 0.25;
  const hair = box(T, 0.52, 0.14, 0.52, HAIR);
  hair.position.y = 0.46;
  const back = box(T, 0.52, 0.3, 0.06, HAIR);
  back.position.set(0, 0.32, 0.24);
  const eyeL = box(T, 0.08, 0.08, 0.02, 0x1d1d33);
  const eyeR = box(T, 0.08, 0.08, 0.02, 0x1d1d33);
  eyeL.position.set(-0.11, 0.27, -0.255);
  eyeR.position.set(0.11, 0.27, -0.255);
  head.add(skull, hair, back, eyeL, eyeR);

  const offhand = new T.Group(); // shield in the left hand
  offhand.position.set(0, -0.55, -0.12);
  armL.add(offhand);
  const held = new T.Group(); // filled with a mini block when holding one
  held.position.set(0, -0.7, -0.15);
  armR.add(held);

  // Armor: slightly bigger boxes over the body, tinted by material, shown per slot.
  const armorBox = (parent, w, h, d, y, z = 0) => {
    const m = box(T, w, h, d, 0xffffff);
    m.position.set(0, y, z);
    m.visible = false;
    parent.add(m);
    return m;
  };
  const armor = [
    [armorBox(head, 0.58, 0.32, 0.58, 0.38)],
    [armorBox(body, 0.58, 0.8, 0.33, 1.125), armorBox(armL, 0.3, 0.42, 0.3, -0.2), armorBox(armR, 0.3, 0.42, 0.3, -0.2)],
    [armorBox(legL, 0.29, 0.52, 0.29, -0.26), armorBox(legR, 0.29, 0.52, 0.29, -0.26), armorBox(body, 0.56, 0.16, 0.3, 0.8)],
    [armorBox(legL, 0.3, 0.22, 0.3, -0.64), armorBox(legR, 0.3, 0.22, 0.3, -0.64)],
  ];

  body.add(legL, legR, torso, armL, armR, head);
  body.scale.setScalar(0.9);

  const tag = nameTag(T, name, color);
  tag.position.y = 2.05;
  root.add(tag);

  let phase = 0;
  let swing = 0;
  return {
    root,
    held,
    offhand,
    setName(newName, newColor) {
      root.remove(this.tag || tag);
      this.tag = nameTag(T, newName, newColor);
      this.tag.position.y = 2.05;
      root.add(this.tag);
    },
    swing() { swing = 1; },
    /** colors: 4 armor colours (helmet, chest, legs, boots) or null for none. */
    setArmor(colors) {
      armor.forEach((parts, i) => parts.forEach((m) => {
        m.visible = Boolean(colors[i]);
        if (colors[i]) m.userData.base = new T.Color(colors[i]);
      }));
    },
    /** Light the model like the world around it (0–1). */
    tint(b) {
      body.traverse((o) => { if (o.material && o.userData.base) o.material.color.copy(o.userData.base).multiplyScalar(b); });
    },
    /** Animate for this frame. speed = horizontal blocks/second. */
    animate(dt, speed, pitch, flags) {
      const moving = Math.min(1, speed / 4);
      phase += dt * (4 + speed * 2.2);
      const a = Math.sin(phase) * 0.9 * moving;
      legL.rotation.x = a;
      legR.rotation.x = -a;
      armL.rotation.x = -a * 0.8;
      swing = Math.max(0, swing - dt * 4);
      armR.rotation.x = a * 0.8 + Math.sin(swing * Math.PI) * 1.4; // +x swings the hand forward (-z)
      armR.rotation.z = 0;
      armL.rotation.z = 0;
      if (flags & 32) { armL.rotation.x = 0.9; armL.rotation.z = -0.5; } // blocking with a shield
      if (flags & 64) { armR.rotation.x = 1.5 + pitch; armL.rotation.x = 1.5 + pitch; armL.rotation.z = -0.35; } // drawing a bow
      head.rotation.x = pitch; // models face -z, so +x rotation tips the face upward
      const sneaking = flags & 1;
      body.rotation.x = sneaking ? -0.22 : 0;
      body.position.y = sneaking ? -0.12 : 0;
    },
    dispose() {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
    },
  };
}
