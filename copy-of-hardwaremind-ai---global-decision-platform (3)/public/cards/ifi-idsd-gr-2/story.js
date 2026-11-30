const story = document.querySelector('.story');
const chapters = [...story.querySelectorAll('.chapter')];
const frames = [...story.querySelectorAll('.chapter .frame:not(.frame-ghost)')];
const rail = document.querySelector('.rail');
const track = rail.querySelector('.track');
const thumb = rail.querySelector('.thumb');
const readout = rail.querySelector('.readout');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const staticDetail = '/cards/68815059aec5163c';
let currentSegment = 0;
let queuedFrame = 0;
let quoteRequested = false;

async function requestQuote() {
  if (quoteRequested) return;
  quoteRequested = true;
  try {
    const response = await fetch('/editorial-runtime.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { cards } = await response.json();
    const price = cards?.find(card => '/cards/' + card.id === staticDetail)?.price;
    if (price?.value == null || !price.currency) return;
    const quote = document.querySelector('[data-quote]');
    quote.textContent = [price.currency, price.value, price.type].filter(Boolean).join(' ');
    quote.hidden = false;
  } catch {
    // A missing feed leaves the official channel and the original detail link usable.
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
  if (segment === 4) requestQuote();
}

function updateProgress() {
  queuedFrame = 0;
  const travel = document.documentElement.scrollHeight - window.innerHeight;
  const p = travel > 0 ? Math.min(1, Math.max(0, window.scrollY / travel)) : 0;
  setSegment(Math.min(3, Math.floor(p * 4)) + 1);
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
    requestQuote();
  }
}

if (frames.length === 3) {
  for (const frame of frames) {
    frame.addEventListener('error', () => window.location.replace(staticDetail), { once: true });
    if (frame.complete && frame.naturalWidth === 0) window.location.replace(staticDetail);
  }
  motionPreference.addEventListener('change', applyMotionPreference);
  applyMotionPreference();
} else {
  window.location.replace(staticDetail);
}
