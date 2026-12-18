import { PRODUCTS, UPGRADES, upgradeCost, type ProductId, type UpgradeId } from './config';

export interface UiCallbacks {
  onBuy: (id: UpgradeId) => void;
  onReset: () => void;
  onToggleMute: () => void;
  onPanelToggle: (open: boolean) => void;
}

export interface UiState {
  money: number;
  carrying: Record<ProductId, number>;
  capacity: number;
  levels: Record<UpgradeId, number>;
  muted: boolean;
  customersServed: number;
}

/**
 * HTML overlay for HUD + upgrade panel. Crisp text, real buttons,
 * and it stays out of the canvas's way: the overlay root ignores pointer
 * events, only buttons/panel capture them, so joystick touches pass
 * through to the canvas everywhere else.
 */
export class GameUi {
  private moneyEl: HTMLElement;
  private moneyPill: HTMLElement;
  private carryEl: HTMLElement;
  private hintEl: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private upgradeBtn: HTMLButtonElement;
  private scrim: HTMLElement;
  private panel: HTMLElement;
  private panelMoney: HTMLElement;
  private rowsEl: HTMLElement;
  private statsEl: HTMLElement;
  private resetBtn: HTMLButtonElement;
  private resetArmed = false;
  private resetTimer: number | undefined;
  panelOpen = false;

  constructor(root: HTMLElement, private callbacks: UiCallbacks) {
    root.innerHTML = `
      <div class="hud">
        <div class="title">FarmPod</div>
        <div class="pill" id="carry-pill">🎒 0/6</div>
        <div class="pill" id="money-pill"><span class="money-icon">$</span><span id="money">0</span></div>
        <button class="icon-btn" id="mute-btn" aria-label="Toggle sound">🔊</button>
        <button class="upgrade-btn" id="upgrade-btn">⬆ Upgrades<span class="badge">!</span></button>
      </div>
      <div class="hint" id="hint">Drag anywhere to move</div>
      <div class="scrim" id="scrim"></div>
      <div class="panel" id="panel" role="dialog" aria-label="Upgrades">
        <div class="panel-head">
          <h2>⬆ Upgrades</h2>
          <span class="panel-money" id="panel-money">$0</span>
          <button class="close-btn" id="close-btn" aria-label="Close">✕</button>
        </div>
        <p class="panel-sub">Game paused while you shop. Upgrades save automatically.</p>
        <div id="upgrade-rows"></div>
        <div class="panel-foot">
          <span id="stats"></span>
          <button class="reset-btn" id="reset-btn">Reset progress</button>
        </div>
      </div>
    `;

    const get = <T extends HTMLElement>(id: string): T => {
      const el = root.querySelector<T>(`#${id}`);
      if (!el) throw new Error(`UI element #${id} missing`);
      return el;
    };

    this.moneyEl = get('money');
    this.moneyPill = get('money-pill');
    this.carryEl = get('carry-pill');
    this.hintEl = get('hint');
    this.muteBtn = get<HTMLButtonElement>('mute-btn');
    this.upgradeBtn = get<HTMLButtonElement>('upgrade-btn');
    this.scrim = get('scrim');
    this.panel = get('panel');
    this.panelMoney = get('panel-money');
    this.rowsEl = get('upgrade-rows');
    this.statsEl = get('stats');
    this.resetBtn = get<HTMLButtonElement>('reset-btn');

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.upgradeBtn.addEventListener('click', () => this.setPanel(true));
    get<HTMLButtonElement>('close-btn').addEventListener('click', () => this.setPanel(false));
    this.scrim.addEventListener('click', () => this.setPanel(false));
    this.resetBtn.addEventListener('click', () => this.handleReset());
  }

  private handleReset(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.resetBtn.textContent = 'Tap again to confirm';
      this.resetBtn.classList.add('confirm');
      window.clearTimeout(this.resetTimer);
      this.resetTimer = window.setTimeout(() => this.disarmReset(), 3000);
      return;
    }
    this.disarmReset();
    this.callbacks.onReset();
    this.setPanel(false);
  }

  private disarmReset(): void {
    this.resetArmed = false;
    this.resetBtn.textContent = 'Reset progress';
    this.resetBtn.classList.remove('confirm');
  }

  setPanel(open: boolean): void {
    if (this.panelOpen === open) return;
    this.panelOpen = open;
    this.panel.classList.toggle('open', open);
    this.scrim.classList.toggle('open', open);
    if (!open) this.disarmReset();
    this.callbacks.onPanelToggle(open);
  }

  setHint(text: string): void {
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
  }

  popMoney(): void {
    this.moneyPill.classList.remove('pop');
    // Restart the CSS animation.
    void this.moneyPill.offsetWidth;
    this.moneyPill.classList.add('pop');
  }

  update(state: UiState): void {
    this.moneyEl.textContent = String(state.money);
    this.panelMoney.textContent = `$${state.money}`;
    this.muteBtn.textContent = state.muted ? '🔇' : '🔊';

    const parts: string[] = [];
    let total = 0;
    for (const product of Object.values(PRODUCTS)) {
      const count = state.carrying[product.id];
      total += count;
      if (count > 0) parts.push(`${product.icon}×${count}`);
    }
    this.carryEl.textContent = parts.length
      ? `${parts.join(' ')} · ${total}/${state.capacity}`
      : `🎒 0/${state.capacity}`;

    const anyAffordable = UPGRADES.some((def) => {
      const level = state.levels[def.id];
      return level < def.maxLevel && state.money >= upgradeCost(def, level);
    });
    this.upgradeBtn.classList.toggle('has-badge', anyAffordable && !this.panelOpen);
    this.statsEl.textContent = `Customers served: ${state.customersServed}`;

    this.rowsEl.innerHTML = '';
    for (const def of UPGRADES) {
      const level = state.levels[def.id];
      const maxed = level >= def.maxLevel;
      const cost = upgradeCost(def, level);
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-icon">${def.icon}</div>
        <div class="upgrade-info">
          <span class="upgrade-name">${def.name}</span>
          <span class="upgrade-level">${maxed && def.maxLevel === 1 ? 'OWNED' : `Lv ${level}${maxed ? ' MAX' : ''}`}</span>
          <div class="upgrade-desc">${def.description}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'buy-btn' + (maxed ? ' maxed' : '');
      btn.textContent = maxed ? '✓ Done' : `$${cost}`;
      btn.disabled = maxed || state.money < cost;
      btn.addEventListener('click', () => this.callbacks.onBuy(def.id));
      row.appendChild(btn);
      this.rowsEl.appendChild(row);
    }
  }
}
