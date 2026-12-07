// Self-contained Shadow-DOM styles for <pond-action-bowl>. Host pages can theme via CSS custom properties.

export const WIDGET_CSS = /* css */ `
:host {
  display: block;
  font-family: var(--pond-font, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif);
  color: var(--pond-ink, #1d1b16);
  --bg: var(--pond-bg, #fbf6ea);
  --paper: var(--pond-surface, #fffdf7);
  --ink: var(--pond-ink, #1d1b16);
  --muted: var(--pond-muted, #5d574b);
  --line: var(--pond-line, #d9cfb8);
  --accent: var(--pond-accent, #2a6f7c);
  --warm: var(--pond-warm, #c8553d);
  --radius: var(--pond-radius, 10px);
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }

.wrap {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1rem;
  color: var(--ink);
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: .35rem .8rem;
  margin-bottom: .55rem;
}
.head h2 {
  font-family: Georgia, 'Iowan Old Style', serif;
  font-size: 1.35rem;
  margin: 0;
  line-height: 1.2;
}
.head p {
  margin: .2rem 0 0;
  font-size: .9rem;
  color: var(--muted);
}
.mode-toggle {
  font: inherit;
  font-size: .84rem;
  font-weight: 600;
  padding: .35rem .75rem;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--paper);
  color: var(--ink);
  cursor: pointer;
}
.mode-toggle:hover { border-color: var(--accent); color: var(--accent); }

.stage {
  position: relative;
  width: 100%;
  height: var(--pond-height, min(62vh, 520px));
  min-height: 320px;
  background: #4a2e18;
  border-radius: calc(var(--radius) - 2px);
  border: 1px solid var(--line);
  overflow: hidden;
}
.canvas-slot {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.hud {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: .5rem;
  gap: .4rem;
}
.hud-top, .hud-bottom {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: .4rem;
}
.hud-bottom { align-items: flex-end; }
.hud-group { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
.hud-key-slot { position: relative; max-width: calc(100% - 7rem); }

.hud-btn {
  pointer-events: auto;
  font: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .38rem;
  min-height: 36px;
  min-width: 36px;
  padding: .3rem .68rem;
  border-radius: 999px;
  border: 1px solid rgb(29 27 22 / .2);
  background: rgb(255 253 247 / .9);
  color: var(--ink);
  font-size: .84rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 2px 8px rgb(29 27 22 / .18);
  backdrop-filter: blur(8px);
}
.hud-btn:hover { background: var(--paper); border-color: rgb(29 27 22 / .4); }
.hud-btn.icon { padding: 0; width: 36px; height: 36px; }
.hud-btn[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.hud-btn.stir { background: rgb(200 85 61 / .94); color: #fffdf7; border-color: rgb(145 48 28 / .55); }
.hud-btn.spit { color: var(--warm); border-color: rgb(200 85 61 / .45); }

.hud-pill {
  display: inline-flex;
  align-items: center;
  gap: .3rem;
  padding: .26rem .6rem;
  border-radius: 999px;
  border: 1px solid rgb(29 27 22 / .15);
  background: rgb(255 253 247 / .88);
  color: var(--muted);
  font-size: .78rem;
  box-shadow: 0 1px 4px rgb(29 27 22 / .12);
}
.hud-pill.btn { pointer-events: auto; cursor: pointer; font-weight: 600; color: var(--accent); }

.hover-tip {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 3;
  pointer-events: none;
  max-width: 16rem;
  padding: .42rem .65rem;
  border-radius: 8px;
  background: rgb(29 27 22 / .93);
  color: #fbf6ea;
  font-size: .8rem;
  line-height: 1.32;
  box-shadow: 0 4px 14px rgb(0 0 0 / .26);
}
.hover-cat { font-weight: 700; color: #ffe3a3; display: flex; flex-wrap: wrap; gap: .3rem; align-items: center; }
.hover-badge { font-size: .68rem; padding: .04rem .35rem; border-radius: 99px; background: rgb(255 255 255 / .18); color: #fff; }
.hover-title { font-weight: 600; margin-top: .1rem; }
.hover-desc { color: #e6dfd1; font-size: .75rem; margin-top: .15rem; }

.key-panel {
  pointer-events: auto;
  position: absolute;
  top: calc(100% + .38rem);
  left: 0;
  width: min(21rem, calc(100vw - 2.4rem));
  padding: .7rem .85rem;
  border-radius: 10px;
  border: 1px solid rgb(29 27 22 / .2);
  background: rgb(255 253 247 / .97);
  color: var(--ink);
  box-shadow: 0 8px 24px rgb(29 27 22 / .22);
  font-size: .82rem;
}
.key-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: .35rem; }
.key-close { min-width: 28px; min-height: 28px; border-radius: 99px; border: 1px solid var(--line); background: transparent; cursor: pointer; font-size: 1rem; }
.key-list { list-style: none; padding: 0; margin: .3rem 0; display: flex; flex-direction: column; gap: .35rem; }
.key-list li { display: flex; align-items: center; gap: .45rem; }

.dot {
  --c: #5b8fa3;
  display: inline-block;
  flex: none;
  width: 1.05rem;
  height: 1.05rem;
  border-radius: 50%;
  border: 1px solid rgb(0 0 0 / .32);
  background: radial-gradient(circle at 32% 28%, #fff 0 9%, transparent 10%), radial-gradient(circle at 40% 35%, color-mix(in srgb, var(--c), #fff 35%), var(--c) 70%);
}
.dot.striped { background: radial-gradient(circle at 32% 22%, #fff 0 8%, transparent 9%), repeating-linear-gradient(90deg, #fff 0 3px, var(--c) 3px 6px) 0 50% / 100% 30% no-repeat, var(--c); }
.dot.frosted { background: color-mix(in srgb, var(--c), #fff 62%); border-style: dashed; }
.dot.gold { background: linear-gradient(transparent 38%, #e8b53a 38% 62%, transparent 62%), radial-gradient(circle at 40% 35%, color-mix(in srgb, var(--c), #fff 40%), var(--c) 72%); }
.dot.woven { background: radial-gradient(circle at 32% 22%, #fff 0 8%, transparent 9%), repeating-linear-gradient(45deg, #fff 0 3px, var(--c) 3px 6px) 0 50% / 100% 34% no-repeat, color-mix(in srgb, var(--c), #fff 20%); }
.dot.small { width: .75rem; height: .75rem; }
.dot.glow { box-shadow: 0 0 0 2px #ffe58a, 0 0 6px 3px #ffd24a; }

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: .38rem;
  align-items: center;
  margin: .6rem 0 .2rem;
}
.chip {
  font: inherit;
  font-size: .85rem;
  padding: .3rem .72rem;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--paper);
  color: var(--ink);
  cursor: pointer;
}
.chip.active { background: var(--accent); border-color: var(--accent); color: #fffdf7; font-weight: 600; }

.list-box {
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: calc(var(--radius) - 2px);
  padding: .65rem .85rem;
  margin-top: .5rem;
}
.list-ul { list-style: none; padding: 0; margin: 0; }
.list-row {
  display: flex;
  align-items: center;
  gap: .7rem;
  padding: .55rem 0;
  border-bottom: 1px solid var(--line);
}
.list-row:last-child { border-bottom: 0; }
.list-icon { font-size: 1.45rem; width: 2rem; text-align: center; flex: none; }
.list-body { flex: 1; min-width: 0; }
.list-body strong { display: block; font-size: .95rem; }
.list-body p { margin: .15rem 0 0; font-size: .84rem; color: var(--muted); }

.tray {
  margin-top: .85rem;
  padding-top: .75rem;
  border-top: 1px solid var(--line);
}
.tray-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  margin-bottom: .5rem;
}
.tray-head h3 {
  font-family: Georgia, 'Iowan Old Style', serif;
  font-size: 1.08rem;
  margin: 0;
}
.tray-empty { font-size: .88rem; color: var(--muted); margin: .2rem 0; }
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: .65rem;
}
.action-card {
  background: var(--paper);
  border: 1.5px solid var(--line);
  border-radius: 8px;
  padding: .8rem .9rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: .65rem;
  box-shadow: 0 2px 6px rgb(29 27 22 / .05);
}
.action-card.opened { border-color: #4f8c66; background: #f6fcf8; }
.card-top { display: flex; gap: .55rem; align-items: flex-start; }
.card-icon { font-size: 1.55rem; line-height: 1.1; flex: none; }
.card-title { font-weight: 700; font-size: .98rem; line-height: 1.25; }
.card-meta { display: flex; flex-wrap: wrap; gap: .3rem; margin-top: .22rem; }
.pill {
  font-size: .73rem;
  padding: .05rem .45rem;
  border-radius: 99px;
  border: 1px solid var(--line);
  color: var(--muted);
  background: var(--bg);
}
.pill.urgent { border-color: var(--warm); color: var(--warm); font-weight: 700; }
.pill.done { border-color: #4f8c66; color: #2d6241; background: #e9f7ee; font-weight: 600; }
.card-desc { font-size: .86rem; color: var(--muted); margin: .35rem 0 0; line-height: 1.4; }
.card-actions { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; }

.cta {
  font: inherit;
  font-size: .88rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: .44rem .85rem;
  border-radius: 6px;
  border: 2px solid var(--c, var(--accent));
  background: var(--c, var(--accent));
  color: #fffdf7;
  text-decoration: none;
  cursor: pointer;
}
.cta:hover { filter: brightness(0.94); }
.btn-quiet {
  font: inherit;
  font-size: .82rem;
  padding: .4rem .68rem;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}
.btn-quiet:hover { border-color: var(--ink); color: var(--ink); }

.status-bar {
  font-size: .83rem;
  color: var(--muted);
  min-height: 1.2em;
  margin-top: .45rem;
}

@media (max-width: 34rem) {
  .wrap { padding: .65rem; }
  .hud-hint { display: none; }
}
`;
