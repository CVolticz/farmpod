import * as THREE from 'three';

/**
 * Canvas-texture sprites for order/stock bubbles and floating text.
 * Sprites always face the camera, which is exactly what HUD-in-world
 * elements want in an isometric game.
 */
export class Bubble {
  readonly sprite: THREE.Sprite;
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(bgColor = '#ffffff', textColor = '#4e342e', scale = 1) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 288;
    this.canvas.height = 160;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: false });
    this.sprite = new THREE.Sprite(material);
    this.sprite.scale.set(1.9 * scale, 1.06 * scale, 1);
    this.sprite.renderOrder = 50;
    this.bgColor = bgColor;
    this.textColor = textColor;
  }

  private bgColor: string;
  private textColor: string;

  /**
   * Redraw only when something visibly changed.
   * `patienceRatio` (0..1) draws a patience bar under the text when provided.
   */
  setText(text: string, patienceRatio?: number): void {
    const ratioKey = patienceRatio === undefined ? '' : String(Math.round(patienceRatio * 24));
    const key = `${text}|${ratioKey}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    // Bubble body + tail.
    const x = 34;
    const y = 14;
    const w = width - 68;
    const h = 104;
    const r = 34;
    ctx.fillStyle = this.bgColor;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(width / 2 - 18, y + h - 4);
    ctx.lineTo(width / 2 + 18, y + h - 4);
    ctx.lineTo(width / 2, height - 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.textColor;
    ctx.font = 'bold 54px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, y + h / 2 - (patienceRatio === undefined ? 0 : 14));

    if (patienceRatio !== undefined) {
      const barW = 150;
      const barX = width / 2 - barW / 2;
      const barY = y + h - 34;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, 14, 7);
      ctx.fill();
      const ratio = Math.max(0, Math.min(1, patienceRatio));
      ctx.fillStyle = ratio > 0.45 ? '#51cf66' : ratio > 0.2 ? '#ffa726' : '#e53935';
      if (ratio > 0) {
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW * ratio, 14, 7);
        ctx.fill();
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    (this.sprite.material as THREE.SpriteMaterial).dispose();
  }
}

/** One-shot floating text sprite (e.g. "+1", "+$24"). Caller animates + disposes. */
export function createFloatText(text: string, color = '#2b8a3e'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '900 62px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeText(text, 128, 56);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 56);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  sprite.scale.set(1.7, 0.74, 1);
  sprite.renderOrder = 60;
  return sprite;
}

export function disposeSprite(sprite: THREE.Sprite): void {
  const material = sprite.material as THREE.SpriteMaterial;
  material.map?.dispose();
  material.dispose();
}
