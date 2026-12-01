import { formatCardPrice, getCardFacts } from '/utils/cardFacts.mjs';

const story = document.querySelector('.story');
const opening = story.querySelector('.opening');
const continuation = story.querySelector('.continuation');
const chapters = [...story.querySelectorAll('.chapter')];
const rail = document.querySelector('.rail');
const track = rail.querySelector('.track');
const thumb = rail.querySelector('.thumb');
const readout = rail.querySelector('.readout');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const productId = '68815059aec5163c';
let currentSegment = 0;
let queuedFrame = 0;

function factNode(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

async function loadCardFacts() {
  const status = document.querySelector('[data-fact-status]');
  const list = document.querySelector('[data-fact-rows]');
  try {
    const response = await fetch('/editorial-runtime.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Card data request failed');
    const { cards } = await response.json();
    const card = cards?.find(card => card.id === productId);
    if (!card) throw new Error('Card not found');

    const rows = getCardFacts(card).map(row => {
      const item = document.createElement('div');
      const content = document.createElement('dd');
      for (const line of row.lines) content.append(factNode('p', line));
      if (row.sourceUrl) {
        const link = factNode('a', '查看原始来源');
        link.href = row.sourceUrl;
        content.append(link);
      }
      if (row.checkedAt) content.append(factNode('p', '核对于 ' + row.checkedAt, 'fact-date'));
      if (!row.lines.length && !row.sourceUrl) content.textContent = '—';
      item.append(factNode('dt', row.label), content);
      return item;
    });
    list.replaceChildren(...rows);
    status.hidden = true;
    const quote = document.querySelector('[data-quote]');
    quote.textContent = formatCardPrice(card.price) ?? '官方未标价';
    quote.hidden = false;
    if (!motionPreference.matches) scheduleProgress();
  } catch {
    status.textContent = '卡片事实加载失败，请刷新重试。';
  }
}

function setSegment(segment) {
  if (segment === currentSegment) return;
  currentSegment = segment;
  story.dataset.segment = String(segment);
  document.documentElement.toggleAttribute('data-light', segment === 3);
  chapters.forEach((chapter, index) => {
    const active = index + 1 === segment;
    chapter.toggleAttribute('data-active', active);
    chapter.inert = !active;
  });
  readout.textContent = String(segment).padStart(2, '0') + ' / 04';
}

function updateProgress() {
  queuedFrame = 0;
  const travel = document.documentElement.scrollHeight - window.innerHeight;
  const p = travel > 0 ? Math.min(1, Math.max(0, window.scrollY / travel)) : 0;
  const tailTop = continuation.offsetTop;
  const remaining = Math.max(1, continuation.offsetHeight - window.innerHeight);
  const sectionProgress = Math.max(0, (window.scrollY - tailTop) / remaining);
  const tailVisible = Math.max(opening.offsetHeight, tailTop - window.innerHeight / 2);
  setSegment(window.scrollY < tailVisible ? 1 : 2 + Math.min(2, Math.floor(sectionProgress * 3)));
  thumb.style.transform = 'translateY(' + p * 278 + 'px)';
  track.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  story.style.setProperty('--turn', (-14 + 30 * p) + 'deg');
  story.style.setProperty('--tilt', (3 - 8 * p) + 'deg');
  story.style.setProperty('--scale', String(1 - .1 * p));
  story.style.setProperty('--drift', ((.5 - p) * 26) + 'px');
}

function scheduleProgress() {
  if (!queuedFrame) queuedFrame = requestAnimationFrame(updateProgress);
}

function applyMotionPreference() {
  window.removeEventListener('scroll', scheduleProgress);
  window.removeEventListener('resize', scheduleProgress);
  if (queuedFrame) cancelAnimationFrame(queuedFrame);
  queuedFrame = 0;
  currentSegment = 0;
  const animate = !motionPreference.matches;
  story.classList.toggle('motion', animate);
  rail.hidden = !animate;
  if (animate) {
    window.addEventListener('scroll', scheduleProgress, { passive: true });
    window.addEventListener('resize', scheduleProgress);
    updateProgress();
  } else {
    delete story.dataset.segment;
    document.documentElement.removeAttribute('data-light');
    chapters.forEach(chapter => { chapter.inert = false; });
  }
}

motionPreference.addEventListener('change', applyMotionPreference);
applyMotionPreference();
loadCardFacts();
