// Phone-first launcher: one game fills the screen, swipe left/up to page between them.
// Only installed when the pointer is coarse, so the desktop launcher keeps scrolling.
import { IS_TOUCH } from './platform.js';

const SWIPE_THRESHOLD = 46;        // px of travel before a drag counts as a page turn
const FAST_FLICK = 0.45;           // px per ms that pages without reaching the threshold
const RUBBER_BAND = 0.32;          // resistance when dragging past the first/last game
const CLICK_AFTER_DRAG_MS = 400;   // window in which a drag's trailing click is ignored
// The voxel world reports its own screen name rather than its launcher key.
const SCREEN_TO_CARD = { game: 'minecraft' };

export function installLauncherPager() {
  if (!IS_TOUCH) return null;
  const screen = document.querySelector('#launcher-screen');
  const viewport = document.querySelector('.game-list');
  const chrome = document.querySelector('.launcher-pager-chrome');
  if (!screen || !viewport) return null;
  const cards = [...viewport.querySelectorAll('[data-game-card]')];
  if (!cards.length) return null;

  // The paged element cannot be the overflow:hidden element: translating it would also
  // translate its clip box and hide every card. So wrap the cards in a track.
  const list = document.createElement('div');
  list.className = 'pager-track';
  list.setAttribute('role', 'presentation');
  while (viewport.firstElementChild) list.append(viewport.firstElementChild);
  viewport.append(list);
  const bar = screen.querySelector('.launcher-bottom');
  // The swipe hint has to clear a bottom bar that wraps differently at every width,
  // so publish its measured height for the CSS to sit on top of.
  const measureBar = () => {
    const height = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
    if (height > 0) screen.style.setProperty('--pager-bar-h', `${height}px`);
  };

  const dotsWrap = chrome?.querySelector('.launcher-dots');
  const counter = chrome?.querySelector('.launcher-counter');
  const live = chrome?.querySelector('.launcher-live');
  let index = 0;
  let drag = null;
  let remember = null;
  let swallowClick = false;
  let swallowClicksUntil = 0;

  screen.classList.add('launcher-pager');
  if (chrome) chrome.hidden = false;

  // Announce a frame later: the region is unhidden in this same task, and a write that
  // lands before screen readers see the region is silently dropped.
  const announce = (text) => { if (live) requestAnimationFrame(() => { live.textContent = text; }); };

  // Transient "swipe to browse" overlay, dismissed by the first page turn.
  const hint = document.createElement('p');
  hint.className = 'launcher-swipe-hint';
  hint.textContent = 'Swipe left or up · tap to play';
  screen.append(hint);

  function gameName(card) {
    return card.querySelector('h2')?.textContent.trim() || card.dataset.gameCard || 'game';
  }

  // One dot per game; the dots double as a jump-to list.
  const dots = cards.map((card, i) => {
    if (!dotsWrap) return null;
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.dataset.dot = String(i);
    dot.setAttribute('aria-label', `Show ${gameName(card)}`);
    dotsWrap.append(dot);
    return dot;
  });

  function go(next, { animate = true, announce: say = true } = {}) {
    index = Math.max(0, Math.min(cards.length - 1, next));
    list.classList.toggle('no-anim', !animate);
    list.style.transform = `translate3d(${-index * 100}%, 0, 0)`;
    if (!animate) requestAnimationFrame(() => list.classList.remove('no-anim'));
    cards.forEach((card, i) => {
      const active = i === index;
      card.classList.toggle('pager-active', active);
      if ('inert' in card) card.inert = !active;      // keep off-screen games out of tab order
    });
    dots.forEach((dot, i) => {
      dot?.classList.toggle('active', i === index);
      if (i === index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    if (counter) counter.textContent = `${index + 1} / ${cards.length}`;
    if (say) announce(`${gameName(cards[index])}, game ${index + 1} of ${cards.length}`);
  }

  function settle() {
    drag = null;
    viewport.classList.remove('dragging');
    list.classList.remove('no-anim');
  }

  function launch(card) {
    const button = card?.querySelector('[data-action="launch"]');
    if (button) button.click();
  }

  // Deliberately no setPointerCapture: capturing on the viewport retargets the click that
  // follows a tap, so Play / View / Copy inside the cards would never fire.
  viewport.addEventListener('pointerdown', (event) => {
    // A drag whose pointerup and pointercancel both went missing would wedge swipes for
    // good, so an ancient one is dropped instead of blocking the new gesture.
    if (drag && performance.now() - drag.time > 1500) settle();
    if (drag || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    swallowClick = false;                        // this gesture's own click must survive
    drag = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY,
      dx: 0, dy: 0, moved: 0, axis: null, time: performance.now(),
      target: event.target instanceof Element ? event.target : null,
    };
    viewport.classList.add('dragging');
  });

  window.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.dx = dx;
    drag.dy = dy;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (!drag.axis && drag.moved > 8) drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    // Horizontal is the natural pager; a vertical drag pages the same way.
    const travel = drag.axis === 'y' ? dy : dx;
    const atEdge = (index === 0 && travel > 0) || (index === cards.length - 1 && travel < 0);
    const shift = atEdge ? travel * RUBBER_BAND : travel;
    const percent = (shift / (viewport.clientWidth || 1)) * 100;
    list.classList.add('no-anim');
    list.style.transform = `translate3d(${-index * 100 + percent}%, 0, 0)`;
    if (drag.moved > 8) event.preventDefault();
  }, { passive: false });

  function finish(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const gesture = drag;
    settle();                                     // clear first: launch() dispatches a click
    const speed = gesture.moved / Math.max(1, performance.now() - gesture.time);
    const wasTap = gesture.moved < 10;
    const axis = gesture.axis || (Math.abs(gesture.dx) >= Math.abs(gesture.dy) ? 'x' : 'y');
    const travel = axis === 'y' ? gesture.dy : gesture.dx;
    const flick = speed > FAST_FLICK && gesture.moved > 18;
    const past = Math.abs(travel) > SWIPE_THRESHOLD;
    const interactive = gesture.target?.closest('button, a, input, select, [role="button"]');

    if (wasTap && !interactive) {
      launch(cards[index]);
      return;
    }
    const from = index;
    if (travel < 0 && (past || flick)) go(index + 1);
    else if (travel > 0 && (past || flick)) go(index - 1);
    else go(index);
    if (index !== from) hint.hidden = true;      // a rubber band at the edge keeps the hint
    // A swipe that ends over a control must not also activate it.
    if (!wasTap && interactive) {
      swallowClick = true;
      swallowClicksUntil = performance.now() + CLICK_AFTER_DRAG_MS;
    }
  }

  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', (event) => {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    settle();
    go(index);
  });
  addEventListener('blur', () => {
    if (!drag) return;
    settle();
    go(index);
  });

  viewport.addEventListener('click', (event) => {
    if (!swallowClick || performance.now() >= swallowClicksUntil) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  dotsWrap?.addEventListener('click', (event) => {
    const dot = event.target.closest('[data-dot]');
    if (dot) go(Number(dot.dataset.dot));
  });

  document.addEventListener('keydown', (event) => {
    if (!screen.classList.contains('active')) return;
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.matches('input, select, textarea')) return;
    if (document.querySelector('.dialog-backdrop.open')) return;   // a dialog owns the keys
    const map = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (event.key in map) {
      go(index + map[event.key]);
      event.preventDefault();
    } else if (event.key === 'Home') {
      go(0);
      event.preventDefault();
    } else if (event.key === 'End') {
      go(cards.length - 1);
      event.preventDefault();
    }
  });

  // Coming back from a game lands on the game you just left.
  const app = document.getElementById('app');
  new MutationObserver(() => {
    const screenName = app?.dataset.screen;
    if (screenName && screenName !== 'launcher') {
      const key = SCREEN_TO_CARD[screenName] || screenName;
      if (cards.some((card) => card.dataset.gameCard === key)) remember = key;
    } else if (screenName === 'launcher') {
      const target = cards.findIndex((card) => card.dataset.gameCard === remember);
      go(target < 0 ? index : target, { animate: false });
      measureBar();            // the bar may have wrapped differently while a game was up
    }
  }).observe(app, { attributes: true, attributeFilter: ['data-screen'] });

  addEventListener('resize', () => { go(index, { animate: false, announce: false }); measureBar(); }, { passive: true });

  measureBar();
  go(0, { animate: false });
  measureBar();
  return { go, get index() { return index; } };
}
