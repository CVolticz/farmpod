import { PRODUCTS, UPGRADES, upgradeCost, type ProductId, type UpgradeId } from './config';
import type { JoystickSide } from './save';

export interface UiCallbacks {
  onBuy: (id: UpgradeId) => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onJoystickSideChange: (side: JoystickSide) => void;
  onPanelToggle: (open: boolean) => void;
}

export interface UiState {
  money: number;
  carrying: Record<ProductId, number>;
  capacity: number;
  levels: Record<UpgradeId, number>;
  muted: boolean;
  joystickSide: JoystickSide;
  level: number;
  xp: number;
  xpCurrentLevel: number;
  xpNextLevel: number | null;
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
  private settingsBtn: HTMLButtonElement;
  private upgradeBtn: HTMLButtonElement;
  private scrim: HTMLElement;
  private panel: HTMLElement;
  private settingsPanel: HTMLElement;
  private joystickLeftBtn: HTMLButtonElement;
  private joystickRightBtn: HTMLButtonElement;
  private restartConfirm: HTMLElement;
  private gameOverEl: HTMLElement;
  private gameOverReason: HTMLElement;
  private gameOverStats: HTMLElement;
  private levelBadge: HTMLElement;
  private xpFill: HTMLElement;
  private xpText: HTMLElement;
  private levelBanner: HTMLElement;
  private levelBannerTitle: HTMLElement;
  private levelBannerSub: HTMLElement;
  private bannerTimer: number | undefined;
  private panelMoney: HTMLElement;
  private rowsEl: HTMLElement;
  private statsEl: HTMLElement;
  private resetBtn: HTMLButtonElement;
  private resetArmed = false;
  private resetTimer: number | undefined;
  panelOpen = false;
  settingsOpen = false;

  constructor(root: HTMLElement, private callbacks: UiCallbacks) {
    root.innerHTML = `
      <div class="hud">
        <div class="title">FarmPod</div>
        <div class="pill" id="carry-pill">🎒 0/6</div>
        <div class="pill" id="money-pill"><span class="money-icon">$</span><span id="money">0</span></div>
        <button class="icon-btn" id="mute-btn" aria-label="Toggle sound">🔊</button>
        <button class="icon-btn" id="settings-btn" aria-label="Settings">⚙️</button>
        <button class="upgrade-btn" id="upgrade-btn">⬆ Upgrades<span class="badge">!</span></button>
      </div>
      <div class="xp-wrap" aria-label="Farm level progress">
        <span class="level-badge" id="level-badge">Lv 1</span>
        <span class="xp-bar"><span class="xp-fill" id="xp-fill"></span></span>
        <span class="xp-text" id="xp-text">0 XP</span>
      </div>
      <div class="hint" id="hint">Drag on the right side to move</div>
      <div class="level-banner" id="level-banner" hidden>
        <div class="level-banner-title" id="level-banner-title">⭐ Level 2!</div>
        <div class="level-banner-sub" id="level-banner-sub"></div>
      </div>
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
      <div class="panel settings-panel" id="settings-panel" role="dialog" aria-label="Settings">
        <div class="panel-head">
          <h2>⚙️ Settings</h2>
          <button class="close-btn" id="settings-close-btn" aria-label="Close settings">✕</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-name">Joystick side</span>
            <div class="setting-desc">Right by default. Choose Left for left-handed play.</div>
          </div>
          <div class="segmented" role="group" aria-label="Joystick side">
            <button class="segment-btn" id="joystick-left-btn" aria-pressed="false">Left</button>
            <button class="segment-btn" id="joystick-right-btn" aria-pressed="true">Right</button>
          </div>
        </div>
        <div class="setting-row restart-row">
          <div class="setting-info">
            <span class="setting-name">Restart run</span>
            <div class="setting-desc">Reset money, backpack, upgrades and progress. Settings are kept.</div>
          </div>
          <button class="restart-btn" id="restart-btn">↻ Restart</button>
        </div>
        <div class="restart-confirm" id="restart-confirm" hidden>
          <span>Restart run? Progress will reset.</span>
          <button class="confirm-btn" id="restart-confirm-btn">Confirm</button>
          <button class="cancel-btn" id="restart-cancel-btn">Cancel</button>
        </div>
      </div>
      <div class="game-over" id="game-over" role="alertdialog" aria-label="Game over" hidden>
        <div class="game-over-card">
          <div class="game-over-icon">🎒</div>
          <h2>Game Over</h2>
          <p class="game-over-reason" id="game-over-reason"></p>
          <div class="game-over-stats" id="game-over-stats"></div>
          <button class="game-over-restart" id="game-over-restart-btn">↻ Restart fresh run</button>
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
    this.settingsBtn = get<HTMLButtonElement>('settings-btn');
    this.upgradeBtn = get<HTMLButtonElement>('upgrade-btn');
    this.scrim = get('scrim');
    this.panel = get('panel');
    this.settingsPanel = get('settings-panel');
    this.joystickLeftBtn = get<HTMLButtonElement>('joystick-left-btn');
    this.joystickRightBtn = get<HTMLButtonElement>('joystick-right-btn');
    this.restartConfirm = get('restart-confirm');
    this.gameOverEl = get('game-over');
    this.gameOverReason = get('game-over-reason');
    this.gameOverStats = get('game-over-stats');
    this.levelBadge = get('level-badge');
    this.xpFill = get('xp-fill');
    this.xpText = get('xp-text');
    this.levelBanner = get('level-banner');
    this.levelBannerTitle = get('level-banner-title');
    this.levelBannerSub = get('level-banner-sub');
    this.panelMoney = get('panel-money');
    this.rowsEl = get('upgrade-rows');
    this.statsEl = get('stats');
    this.resetBtn = get<HTMLButtonElement>('reset-btn');

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.settingsBtn.addEventListener('click', () => this.setSettings(true));
    this.upgradeBtn.addEventListener('click', () => this.setPanel(true));
    get<HTMLButtonElement>('close-btn').addEventListener('click', () => this.setPanel(false));
    get<HTMLButtonElement>('settings-close-btn').addEventListener('click', () => this.setSettings(false));
    this.joystickLeftBtn.addEventListener('click', () => this.callbacks.onJoystickSideChange('left'));
    this.joystickRightBtn.addEventListener('click', () => this.callbacks.onJoystickSideChange('right'));
    get<HTMLButtonElement>('restart-btn').addEventListener('click', () => {
      this.restartConfirm.hidden = false;
    });
    get<HTMLButtonElement>('restart-cancel-btn').addEventListener('click', () => {
      this.restartConfirm.hidden = true;
    });
    get<HTMLButtonElement>('restart-confirm-btn').addEventListener('click', () => {
      this.restartConfirm.hidden = true;
      this.setSettings(false);
      this.callbacks.onRestart();
    });
    get<HTMLButtonElement>('game-over-restart-btn').addEventListener('click', () => {
      this.hideGameOver();
      this.callbacks.onRestart();
    });
    this.scrim.addEventListener('click', () => this.closePanels());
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
    this.callbacks.onRestart();
    this.setPanel(false);
  }

  private disarmReset(): void {
    this.resetArmed = false;
    this.resetBtn.textContent = 'Reset progress';
    this.resetBtn.classList.remove('confirm');
  }

  setPanel(open: boolean): void {
    if (open) this.settingsOpen = false;
    if (this.panelOpen === open && !open) {
      this.syncPanels();
      return;
    }
    this.panelOpen = open;
    if (!open) this.disarmReset();
    this.syncPanels();
  }

  setSettings(open: boolean): void {
    if (!open) this.restartConfirm.hidden = true;
    if (open) {
      this.panelOpen = false;
      this.disarmReset();
    }
    this.settingsOpen = open;
    this.syncPanels();
  }

  private closePanels(): void {
    this.restartConfirm.hidden = true;
    this.panelOpen = false;
    this.settingsOpen = false;
    this.disarmReset();
    this.syncPanels();
  }

  private syncPanels(): void {
    this.panel.classList.toggle('open', this.panelOpen);
    this.settingsPanel.classList.toggle('open', this.settingsOpen);
    this.scrim.classList.toggle('open', this.panelOpen || this.settingsOpen);
    this.callbacks.onPanelToggle(this.panelOpen || this.settingsOpen);
  }

  showGameOver(reason: string, totalEarned: number, customersServed: number): void {
    this.gameOverReason.textContent = reason;
    this.gameOverStats.innerHTML =
      `<div><strong>$${totalEarned}</strong><span>earned</span></div>` +
      `<div><strong>${customersServed}</strong><span>customers served</span></div>`;
    this.gameOverEl.hidden = false;
  }

  hideGameOver(): void {
    this.gameOverEl.hidden = true;
  }

  showLevelBanner(level: number, title: string, unlockLabel: string): void {
    this.levelBannerTitle.textContent = `⭐ Level ${level} — ${title}!`;
    this.levelBannerSub.textContent = `Unlocked: ${unlockLabel} · farm expanded`;
    this.levelBanner.hidden = false;
    this.levelBanner.classList.remove('show');
    void this.levelBanner.offsetWidth;
    this.levelBanner.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.levelBanner.hidden = true;
      this.levelBanner.classList.remove('show');
    }, 3400);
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

  moneyScreenPosition(): { x: number; y: number } {
    const rect = this.moneyPill.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  update(state: UiState): void {
    this.levelBadge.textContent = `Lv ${state.level}`;
    if (state.xpNextLevel === null) {
      this.xpFill.style.width = '100%';
      this.xpText.textContent = `${state.xp} XP · MAX`;
    } else {
      const span = Math.max(1, state.xpNextLevel - state.xpCurrentLevel);
      const progress = Math.min(1, Math.max(0, (state.xp - state.xpCurrentLevel) / span));
      this.xpFill.style.width = `${Math.round(progress * 100)}%`;
      this.xpText.textContent = `${state.xp}/${state.xpNextLevel} XP`;
    }
    this.moneyEl.textContent = String(state.money);
    this.panelMoney.textContent = `$${state.money}`;
    this.muteBtn.textContent = state.muted ? '🔇' : '🔊';
    const joystickOnLeft = state.joystickSide === 'left';
    this.joystickLeftBtn.classList.toggle('selected', joystickOnLeft);
    this.joystickRightBtn.classList.toggle('selected', !joystickOnLeft);
    this.joystickLeftBtn.setAttribute('aria-pressed', String(joystickOnLeft));
    this.joystickRightBtn.setAttribute('aria-pressed', String(!joystickOnLeft));

    const parts: string[] = [];
    let total = 0;
    for (const product of Object.values(PRODUCTS)) {
      const count = state.carrying[product.id];
      total += count;
      if (count > 0) parts.push(`${product.icon}×${count}`);
    }
    const backpackFull = total >= state.capacity;
    this.carryEl.classList.toggle('full', backpackFull);
    this.carryEl.textContent = backpackFull
      ? `🎒 FULL ${parts.join(' ')} · ${total}/${state.capacity}`
      : parts.length
        ? `${parts.join(' ')} · ${total}/${state.capacity}`
        : `🎒 0/${state.capacity}`;

    const anyAffordable = UPGRADES.some((def) => {
      const level = state.levels[def.id];
      if (def.id === 'coop' && state.level < 2) return false;
      return level < def.maxLevel && state.money >= upgradeCost(def, level);
    });
    this.upgradeBtn.classList.toggle('has-badge', anyAffordable && !this.panelOpen && !this.settingsOpen);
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
          <span class="upgrade-level">${def.id === 'coop' && state.level < 2 ? 'LOCKED' : maxed && def.maxLevel === 1 ? 'OWNED' : `Lv ${level}${maxed ? ' MAX' : ''}`}</span>
          <div class="upgrade-desc">${def.description}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'buy-btn' + (maxed ? ' maxed' : '');
      const levelLocked = def.id === 'coop' && state.level < 2;
      btn.textContent = maxed ? '✓ Done' : levelLocked ? '🔒 Lv 2' : `$${cost}`;
      btn.disabled = maxed || levelLocked || state.money < cost;
      btn.addEventListener('click', () => this.callbacks.onBuy(def.id));
      row.appendChild(btn);
      this.rowsEl.appendChild(row);
    }
  }
}
