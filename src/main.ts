import { Game } from './game/Game';
import './style.css';

const container = document.getElementById('game');
const uiRoot = document.getElementById('ui');
if (!container || !uiRoot) throw new Error('Missing #game or #ui element');

const game = new Game(container, uiRoot);

// Dev-console access for debugging/tuning (e.g. `farmpod` in the browser console).
(window as unknown as { farmpod: Game }).farmpod = game;
