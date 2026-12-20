import {
  HELPER_UPGRADES,
  PLACEABLES,
  PRODUCTS,
  RESOURCES,
  UPGRADES,
  WEAPONS,
  helperCarryFor,
  helperCost,
  helperSpeedFor,
  placeableCost,
  upgradeCost,
  type HelperState,
  type HelperUpgradeId,
  type PlaceableCounts,
  type PlaceableId,
  type ProductId,
  type ResourceId,
  type UpgradeId,
  type WeaponId,
} from './config';
import type { JoystickSide, QualitySetting } from './save';

export interface UiCallbacks {
  onBuy: (id: UpgradeId) => void;
  onBuyHelper: (id: HelperUpgradeId) => void;
  /** Start (or cancel) placement; returns true if the panel should close. */
  onBuyPlaceable: (id: PlaceableId) => boolean;
  onCraft: (id: WeaponId) => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onMusicChange: (on: boolean) => void;
  onJoystickSideChange: (side: JoystickSide) => void;
  onQualityChange: (quality: QualitySetting) => void;
  onSkipTutorial: () => void;
  onPanelToggle: (open: boolean) => void;
}

export interface UiState {
  money: number;
  carrying: Record<ProductId, number>;
  capacity: number;
  /** Units held in the sell drop area / cash pad, and its capacity. */
  dropAreaUnits: number;
  dropAreaCapacity: number;
  levels: Record<UpgradeId, number>;
  muted: boolean;
  musicOn: boolean;
  joystickSide: JoystickSide;
  level: number;
  xp: number;
  xpCurrentLevel: number;
  xpNextLevel: number | null;
  customersServed: number;
  resources: Record<ResourceId, number>;
  weapon: WeaponId;
  ownedWeapons: WeaponId[];
  playerHp: number;
  playerMaxHp: number;
  lotLabel: string | null;
  quality: QualitySetting;
  questText: string | null;
  questStep: number;
  questTotal: number;
  placeableCounts: PlaceableCounts;
  helpers: HelperState;
  clearedLots: number;
  freePads: number;
  pendingPlacement: PlaceableId | null;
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
  private gameOverIcon: HTMLElement;
  private gameOverReason: HTMLElement;
  private gameOverStats: HTMLElement;
  private gameOverRestartBtn: HTMLButtonElement;
  private levelBadge: HTMLElement;
  private xpFill: HTMLElement;
  private xpText: HTMLElement;
  private angryWrap: HTMLElement;
  private angryFill: HTMLElement;
  private angryText: HTMLElement;
  private lastAngryShown = -1;
  private levelBanner: HTMLElement;
  private levelBannerTitle: HTMLElement;
  private levelBannerSub: HTMLElement;
  private bannerTimer: number | undefined;
  private bannerShowing = false;
  private bannerTitle = '';
  private bannerPending: { title: string; sub: string } | null = null;
  private forgeBtn: HTMLButtonElement;
  private craftPanel: HTMLElement;
  private craftRowsEl: HTMLElement;
  private resourceEl: HTMLElement;
  private heartsEl: HTMLElement;
  private lotEl: HTMLElement;
  private questEl: HTMLElement;
  private questTextEl: HTMLElement;
  private questDotsEl: HTMLElement;
  private qualityBtns: Record<QualitySetting, HTMLButtonElement>;
  private musicOnBtn: HTMLButtonElement;
  private musicOffBtn: HTMLButtonElement;
  private lastStateKey = '';
  craftOpen = false;
  private panelMoney: HTMLElement;
  private rowsEl: HTMLElement;
  private helperRowsEl: HTMLElement;
  private helperNoteEl: HTMLElement;
  private placeableRowsEl: HTMLElement;
  private placeableNoteEl: HTMLElement;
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
        <button class="icon-btn" id="forge-btn" aria-label="Forge">⚒️</button>
        <button class="icon-btn" id="settings-btn" aria-label="Settings">⚙️</button>
        <button class="upgrade-btn" id="upgrade-btn">⬆ Upgrades<span class="badge">!</span></button>
      </div>
      <div class="xp-wrap" aria-label="Farm level progress">
        <span class="level-badge" id="level-badge">Lv 1</span>
        <span class="xp-bar"><span class="xp-fill" id="xp-fill"></span></span>
        <span class="xp-text" id="xp-text">0 XP</span>
      </div>
      <div class="angry-wrap" id="angry-wrap" role="progressbar" aria-label="Customer anger" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <span class="angry-icon">😠</span>
        <span class="angry-bar"><span class="angry-fill" id="angry-fill"></span></span>
        <span class="angry-text" id="angry-text">0%</span>
      </div>
      <div class="resource-wrap">
        <span class="pill resource-pill" id="resources">🪵 0 · 🪨 0 · ⛏️ 0</span>
        <span class="pill hearts-pill" id="hearts">❤️❤️❤️❤️❤️</span>
      </div>
      <div class="pill lot-pill" id="lot-pill" hidden></div>
      <div class="quest" id="quest" hidden>
        <div class="quest-main">
          <span class="quest-text" id="quest-text"></span>
          <span class="quest-dots" id="quest-dots"></span>
        </div>
        <button class="quest-skip" id="quest-skip">Skip</button>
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
        <h3 class="panel-section">🤖 Helpers — automate the farm</h3>
        <p class="panel-sub" id="helper-note"></p>
        <div id="helper-rows"></div>
        <h3 class="panel-section">🌻 Placeables — for cleared forest lots</h3>
        <p class="panel-sub" id="placeable-note"></p>
        <div id="placeable-rows"></div>
        <div class="panel-foot">
          <span id="stats"></span>
          <button class="reset-btn" id="reset-btn">Reset progress</button>
        </div>
      </div>
      <div class="panel" id="craft-panel" role="dialog" aria-label="Forge">
        <div class="panel-head">
          <h2>⚒️ Forge</h2>
          <button class="close-btn" id="craft-close-btn" aria-label="Close forge">✕</button>
        </div>
        <p class="panel-sub">Craft weapons from forest resources. Better weapons chop, mine and fight faster. Stand near trees, rocks or creatures — you swing automatically.</p>
        <div id="craft-rows"></div>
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
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-name">Graphics quality</span>
            <div class="setting-desc">Auto lowers resolution/shadows if the frame rate drops. Low is smoothest on older phones.</div>
          </div>
          <div class="segmented" role="group" aria-label="Graphics quality">
            <button class="segment-btn" id="quality-auto-btn">Auto</button>
            <button class="segment-btn" id="quality-high-btn">High</button>
            <button class="segment-btn" id="quality-low-btn">Low</button>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-name">🎵 Music</span>
            <div class="setting-desc">Calm farming music, generated in-game. Separate from the sound-effects mute.</div>
          </div>
          <div class="segmented" role="group" aria-label="Music">
            <button class="segment-btn" id="music-on-btn" aria-pressed="true">On</button>
            <button class="segment-btn" id="music-off-btn" aria-pressed="false">Off</button>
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
          <div class="game-over-icon" id="game-over-icon">🎒</div>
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
    this.forgeBtn = get<HTMLButtonElement>('forge-btn');
    this.craftPanel = get('craft-panel');
    this.craftRowsEl = get('craft-rows');
    this.resourceEl = get('resources');
    this.heartsEl = get('hearts');
    this.lotEl = get('lot-pill');
    this.questEl = get('quest');
    this.questTextEl = get('quest-text');
    this.questDotsEl = get('quest-dots');
    this.qualityBtns = {
      auto: get<HTMLButtonElement>('quality-auto-btn'),
      high: get<HTMLButtonElement>('quality-high-btn'),
      low: get<HTMLButtonElement>('quality-low-btn'),
    };
    this.musicOnBtn = get<HTMLButtonElement>('music-on-btn');
    this.musicOffBtn = get<HTMLButtonElement>('music-off-btn');
    this.upgradeBtn = get<HTMLButtonElement>('upgrade-btn');
    this.scrim = get('scrim');
    this.panel = get('panel');
    this.settingsPanel = get('settings-panel');
    this.joystickLeftBtn = get<HTMLButtonElement>('joystick-left-btn');
    this.joystickRightBtn = get<HTMLButtonElement>('joystick-right-btn');
    this.restartConfirm = get('restart-confirm');
    this.gameOverEl = get('game-over');
    this.gameOverIcon = get('game-over-icon');
    this.gameOverReason = get('game-over-reason');
    this.gameOverStats = get('game-over-stats');
    this.gameOverRestartBtn = get<HTMLButtonElement>('game-over-restart-btn');
    this.angryWrap = get('angry-wrap');
    this.angryFill = get('angry-fill');
    this.angryText = get('angry-text');
    this.levelBadge = get('level-badge');
    this.xpFill = get('xp-fill');
    this.xpText = get('xp-text');
    this.levelBanner = get('level-banner');
    this.levelBannerTitle = get('level-banner-title');
    this.levelBannerSub = get('level-banner-sub');
    this.panelMoney = get('panel-money');
    this.rowsEl = get('upgrade-rows');
    this.helperRowsEl = get('helper-rows');
    this.helperNoteEl = get('helper-note');
    this.placeableRowsEl = get('placeable-rows');
    this.placeableNoteEl = get('placeable-note');
    this.statsEl = get('stats');
    this.resetBtn = get<HTMLButtonElement>('reset-btn');

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.settingsBtn.addEventListener('click', () => this.setSettings(true));
    this.forgeBtn.addEventListener('click', () => this.setCraft(true));
    get<HTMLButtonElement>('craft-close-btn').addEventListener('click', () => this.setCraft(false));
    this.upgradeBtn.addEventListener('click', () => this.setPanel(true));
    get<HTMLButtonElement>('close-btn').addEventListener('click', () => this.setPanel(false));
    get<HTMLButtonElement>('settings-close-btn').addEventListener('click', () => this.setSettings(false));
    this.joystickLeftBtn.addEventListener('click', () => this.callbacks.onJoystickSideChange('left'));
    this.joystickRightBtn.addEventListener('click', () => this.callbacks.onJoystickSideChange('right'));
    this.musicOnBtn.addEventListener('click', () => this.callbacks.onMusicChange(true));
    this.musicOffBtn.addEventListener('click', () => this.callbacks.onMusicChange(false));
    (Object.keys(this.qualityBtns) as QualitySetting[]).forEach((quality) => {
      this.qualityBtns[quality].addEventListener('click', () => this.callbacks.onQualityChange(quality));
    });
    get<HTMLButtonElement>('quest-skip').addEventListener('click', () => this.callbacks.onSkipTutorial());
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
    if (open) {
      this.settingsOpen = false;
      this.craftOpen = false;
    }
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
      this.craftOpen = false;
      this.disarmReset();
    }
    this.settingsOpen = open;
    this.syncPanels();
  }

  setCraft(open: boolean): void {
    if (open) {
      this.panelOpen = false;
      this.settingsOpen = false;
      this.disarmReset();
    }
    this.craftOpen = open;
    this.syncPanels();
  }

  private closePanels(): void {
    this.restartConfirm.hidden = true;
    this.panelOpen = false;
    this.settingsOpen = false;
    this.craftOpen = false;
    this.disarmReset();
    this.syncPanels();
  }

  private syncPanels(): void {
    this.panel.classList.toggle('open', this.panelOpen);
    this.settingsPanel.classList.toggle('open', this.settingsOpen);
    this.craftPanel.classList.toggle('open', this.craftOpen);
    const anyOpen = this.panelOpen || this.settingsOpen || this.craftOpen;
    this.scrim.classList.toggle('open', anyOpen);
    this.callbacks.onPanelToggle(anyOpen);
  }

  /**
   * Customer angry gauge (0–100). Called directly, not via update(),
   * so the bar can move smoothly without rebuilding the panels.
   * Fill goes orange → red; the pill pulses above 70%.
   */
  setAngryGauge(value: number): void {
    const clamped = Math.max(0, Math.min(100, value));
    // Skip DOM writes for sub-tenth changes (called every frame).
    if (Math.abs(clamped - this.lastAngryShown) < 0.1 && this.lastAngryShown >= 0) return;
    this.lastAngryShown = clamped;
    this.angryFill.style.width = `${clamped}%`;
    this.angryFill.style.background =
      clamped > 70
        ? 'linear-gradient(90deg, #f4511e, #e53935)'
        : clamped > 40
          ? 'linear-gradient(90deg, #fb8c00, #f4511e)'
          : 'linear-gradient(90deg, #ffa726, #fb8c00)';
    this.angryText.textContent = `${Math.round(clamped)}%`;
    this.angryWrap.classList.toggle('danger', clamped > 70);
    this.angryWrap.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }

  showGameOver(
    reason: string,
    totalEarned: number,
    customersServed: number,
    icon = '🎒',
    restartLabel = '↻ Restart fresh run',
  ): void {
    this.gameOverIcon.textContent = icon;
    this.gameOverRestartBtn.textContent = restartLabel;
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
    this.showBanner(`⭐ Level ${level} — ${title}!`, unlockLabel);
  }

  /** One small toast at a time: repeats coalesce (timer restarts),
   *  a different toast queues behind it (max one pending, latest wins)
   *  instead of stacking or replacing mid-read. */
  showBanner(title: string, sub: string): void {
    if (this.bannerShowing) {
      if (title === this.bannerTitle) {
        this.armBannerTimer(); // coalesce repeat
      } else {
        this.bannerPending = { title, sub };
      }
      return;
    }
    this.displayBanner(title, sub);
  }

  private displayBanner(title: string, sub: string): void {
    this.bannerShowing = true;
    this.bannerTitle = title;
    this.levelBannerTitle.textContent = title;
    this.levelBannerSub.textContent = sub;
    this.levelBannerSub.hidden = !sub;
    this.levelBanner.hidden = false;
    this.levelBanner.classList.remove('show');
    void this.levelBanner.offsetWidth;
    this.levelBanner.classList.add('show');
    this.armBannerTimer();
  }

  private armBannerTimer(): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      const pending = this.bannerPending;
      this.bannerPending = null;
      if (pending) {
        this.displayBanner(pending.title, pending.sub);
      } else {
        this.bannerShowing = false;
        this.bannerTitle = '';
        this.levelBanner.hidden = true;
        this.levelBanner.classList.remove('show');
      }
    }, 2200);
  }

  /** Observable toast state for diagnostics/tests. */
  toastDebug(): { showing: boolean; queued: boolean; title: string } {
    return { showing: this.bannerShowing, queued: this.bannerPending !== null, title: this.bannerTitle };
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
    // Skip DOM rebuilds when nothing visible changed (called on timers).
    const stateKey = JSON.stringify(state);
    if (stateKey === this.lastStateKey) return;
    this.lastStateKey = stateKey;
    if (state.questText) {
      this.questEl.hidden = false;
      this.questTextEl.textContent = state.questText;
      this.questDotsEl.textContent =
        '●'.repeat(state.questStep) + '○'.repeat(Math.max(0, state.questTotal - state.questStep));
    } else {
      this.questEl.hidden = true;
    }
    (Object.keys(this.qualityBtns) as QualitySetting[]).forEach((quality) => {
      const selected = state.quality === quality;
      this.qualityBtns[quality].classList.toggle('selected', selected);
      this.qualityBtns[quality].setAttribute('aria-pressed', String(selected));
    });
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
    this.musicOnBtn.classList.toggle('selected', state.musicOn);
    this.musicOffBtn.classList.toggle('selected', !state.musicOn);
    this.musicOnBtn.setAttribute('aria-pressed', String(state.musicOn));
    this.musicOffBtn.setAttribute('aria-pressed', String(!state.musicOn));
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
    const dropArea =
      state.dropAreaUnits > 0
        ? ` · 📦 ${state.dropAreaUnits}/${state.dropAreaCapacity}`
        : '';
    this.carryEl.textContent =
      (backpackFull
        ? `🎒 FULL ${parts.join(' ')} · ${total}/${state.capacity}`
        : parts.length
          ? `${parts.join(' ')} · ${total}/${state.capacity}`
          : `🎒 0/${state.capacity}`) + dropArea;

    const helperLevelOf = (id: HelperUpgradeId) =>
      id === 'hire' ? state.helpers.count : id === 'speed' ? state.helpers.speedLevel : state.helpers.carryLevel;
    const anyAffordable =
      UPGRADES.some((def) => {
        const level = state.levels[def.id];
        return level < def.maxLevel && state.money >= upgradeCost(def, level);
      }) ||
      HELPER_UPGRADES.some((def) => {
        const level = helperLevelOf(def.id);
        return (
          level < def.maxLevel &&
          (def.id === 'hire' || state.helpers.count > 0) &&
          state.money >= helperCost(def, level)
        );
      }) ||
      (state.freePads > 0 &&
        PLACEABLES.some(
          (def) => state.money >= placeableCost(def, state.placeableCounts[def.id]),
        ));
    this.upgradeBtn.classList.toggle('has-badge', anyAffordable && !this.panelOpen && !this.settingsOpen && !this.craftOpen);
    this.statsEl.textContent = `Customers served: ${state.customersServed}`;

    this.resourceEl.textContent =
      `🪵 ${state.resources.wood} · 🪨 ${state.resources.stone} · ⛏️ ${state.resources.iron}`;
    const hearts = Math.max(0, Math.ceil((state.playerHp / state.playerMaxHp) * 5));
    this.heartsEl.textContent = '❤️'.repeat(hearts) + '🖤'.repeat(5 - hearts);
    if (state.lotLabel) {
      this.lotEl.hidden = false;
      this.lotEl.textContent = state.lotLabel;
    } else {
      this.lotEl.hidden = true;
    }

    this.craftRowsEl.innerHTML = '';
    for (const def of WEAPONS) {
      const owned = state.ownedWeapons.includes(def.id);
      const equipped = state.weapon === def.id;
      const recipeText = Object.entries(def.recipe)
        .map(([res, qty]) => `${RESOURCES[res as ResourceId].icon}×${qty}`)
        .join(' ');
      const canCraft = Object.entries(def.recipe).every(
        ([res, qty]) => state.resources[res as ResourceId] >= (qty ?? 0),
      );
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-icon">${def.icon}</div>
        <div class="upgrade-info">
          <span class="upgrade-name">${def.name}</span>
          <span class="upgrade-level">${equipped ? 'EQUIPPED' : owned ? 'OWNED' : recipeText}</span>
          <div class="upgrade-desc">Damage ${def.damage} · chop/mine ${def.chopPower} · swing ${(def.cooldownMs / 1000).toFixed(2)}s</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'buy-btn' + (equipped ? ' maxed' : '');
      btn.textContent = equipped ? '✓ Equipped' : owned ? 'Equip' : 'Craft';
      btn.disabled = equipped || (!owned && !canCraft);
      btn.addEventListener('click', () => this.callbacks.onCraft(def.id));
      row.appendChild(btn);
      this.craftRowsEl.appendChild(row);
    }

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
          <span class="upgrade-level">Lv ${level}${maxed ? ' MAX' : ''}</span>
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

    this.helperNoteEl.textContent =
      state.helpers.count === 0
        ? 'Hire a helper to haul goods from fields to each station and collect station cash for you.'
        : `${state.helpers.count} helper${state.helpers.count === 1 ? '' : 's'} working · speed ${helperSpeedFor(state.helpers.speedLevel).toFixed(1)} · carry ${helperCarryFor(state.helpers.carryLevel)} each.`;
    this.helperRowsEl.innerHTML = '';
    for (const def of HELPER_UPGRADES) {
      const level = helperLevelOf(def.id);
      const maxed = level >= def.maxLevel;
      const cost = helperCost(def, level);
      const needsHelper = def.id !== 'hire' && state.helpers.count === 0;
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-icon">${def.icon}</div>
        <div class="upgrade-info">
          <span class="upgrade-name">${def.name}</span>
          <span class="upgrade-level">${def.id === 'hire' ? `×${level}` : `Lv ${level}`}${maxed ? ' MAX' : ''}</span>
          <div class="upgrade-desc">${needsHelper ? 'Hire a helper first' : def.description}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'buy-btn' + (maxed ? ' maxed' : '');
      btn.textContent = maxed ? '✓ Done' : `$${cost}`;
      btn.disabled = maxed || needsHelper || state.money < cost;
      btn.addEventListener('click', () => this.callbacks.onBuyHelper(def.id));
      row.appendChild(btn);
      this.helperRowsEl.appendChild(row);
    }

    this.placeableNoteEl.textContent =
      state.clearedLots === 0
        ? '🌲 Clear a forest lot to place items — each cleared lot has 3 placement pads.'
        : state.freePads === 0
          ? '🌻 All placement pads are full — clear another forest lot for more pads.'
          : `Buy an item, then walk to a glowing pad in a cleared lot to place it (${state.freePads} free pad${state.freePads === 1 ? '' : 's'}).`;
    this.placeableRowsEl.innerHTML = '';
    for (const def of PLACEABLES) {
      const owned = state.placeableCounts[def.id];
      const cost = placeableCost(def, owned);
      const pending = state.pendingPlacement === def.id;
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="upgrade-icon">${def.icon}</div>
        <div class="upgrade-info">
          <span class="upgrade-name">${def.name}</span>
          <span class="upgrade-level">${owned > 0 ? `placed ×${owned}` : ''}</span>
          <div class="upgrade-desc">${def.description}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'buy-btn' + (pending ? ' maxed' : '');
      btn.textContent = pending ? '✕ Cancel' : `$${cost}`;
      btn.disabled = !pending && (state.freePads === 0 || state.money < cost);
      btn.addEventListener('click', () => {
        if (this.callbacks.onBuyPlaceable(def.id)) this.setPanel(false);
      });
      row.appendChild(btn);
      this.placeableRowsEl.appendChild(row);
    }
  }
}
