// Draws the 1080 x 1350 share picture on a canvas: the headline numbers, the
// name and the avatar.

import { MONTHS_LONG, formatCompact, formatNumber, plural } from './format.js';

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;
const DISPLAY = '"Segoe UI Black", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Inter", "Roboto", "Helvetica Neue", Arial, sans-serif';
const BODY = '"Segoe UI", -apple-system, BlinkMacSystemFont, "Inter", "Roboto", "Helvetica Neue", Arial, sans-serif';

const COLOR = {
  bg: '#0a0a0c',
  panel: '#17171d',
  line: '#2e2e39',
  text: '#f6f3ec',
  muted: '#a3a1b0',
  lime: '#c9f73a',
  pink: '#ff4f9b',
  violet: '#6d4dff',
  orange: '#ff7b31',
};

/**
 * @param {ReturnType<typeof import('./wrapped.js').buildWrapped>} model
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawShareCard(model) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const avatar = await loadImage(model.user.avatarUrl);

  drawBackdrop(ctx);
  write(ctx, 'GITHUB WRAPPED', MARGIN, 118, { size: 30, color: COLOR.lime, spacing: 7 });
  write(ctx, String(model.year), MARGIN - 8, 322, { size: 236, color: COLOR.text, spacing: -10 });

  drawAvatar(ctx, avatar, model.user, MARGIN, 392, 148);
  write(ctx, model.user.name, 256, 462, { size: 56, color: COLOR.text, maxWidth: 750 });
  write(ctx, `@${model.user.login}`, 258, 514, { size: 32, weight: 600, family: BODY, color: COLOR.muted, maxWidth: 750 });

  write(ctx, formatNumber(model.headline.value), MARGIN - 8, 800, { size: 250, color: COLOR.lime, spacing: -12, maxWidth: 940 });
  write(ctx, model.headline.label, MARGIN, 866, { size: 44, color: COLOR.text, maxWidth: 936 });

  const tileWidth = (WIDTH - MARGIN * 2 - 48) / 3;
  highlights(model).forEach(([label, value], index) => {
    drawTile(ctx, MARGIN + index * (tileWidth + 24), 930, tileWidth, 176, label, value);
  });

  write(ctx, 'THIS YEAR YOU WERE', MARGIN, 1196, { size: 24, color: COLOR.muted, spacing: 5 });
  write(ctx, model.persona.title, MARGIN, 1266, { size: 68, color: COLOR.pink, spacing: -2, maxWidth: 936 });
  return canvas;
}

// Three numbers that add something to the headline, in order of preference.
// Streak and best month only count when the calendar covers the whole year.
function highlights(model) {
  const { totals, streak, languages, peakMonth, calendar } = model;
  const wholeYear = calendar.coverageStart === null;
  const options = [
    wholeYear && streak.length >= 3 && ['Longest streak', `${streak.length} ${plural(streak.length, 'day')}`],
    languages.items.length > 0 && ['Top language', languages.items[0].name],
    ['Pull requests', formatCompact(totals.prs)],
    wholeYear && peakMonth !== null && ['Best month', MONTHS_LONG[peakMonth]],
    ['Stars', formatCompact(totals.stars)],
    ['Followers', formatCompact(totals.followers)],
  ];
  return options.filter(Boolean).slice(0, 3);
}

function drawBackdrop(ctx) {
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = COLOR.violet;
  ctx.beginPath();
  ctx.arc(960, 150, 360, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = COLOR.pink;
  ctx.lineWidth = 46;
  ctx.beginPath();
  ctx.arc(1010, 640, 130, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = COLOR.orange;
  ctx.save();
  ctx.translate(752, 566);
  ctx.rotate(0.32);
  roundedRect(ctx, -44, -44, 88, 88, 22);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = COLOR.lime;
  ctx.beginPath();
  ctx.arc(WIDTH + 20, HEIGHT + 20, 190, 0, Math.PI * 2);
  ctx.fill();
}

function drawAvatar(ctx, image, user, x, y, size) {
  ctx.fillStyle = COLOR.lime;
  roundedRect(ctx, x + 10, y + 10, size, size, 36);
  ctx.fill();

  ctx.save();
  roundedRect(ctx, x, y, size, size, 36);
  ctx.clip();
  ctx.fillStyle = COLOR.panel;
  ctx.fillRect(x, y, size, size);
  if (image) {
    ctx.drawImage(image, x, y, size, size);
  } else {
    write(ctx, user.login.slice(0, 1).toUpperCase(), x + size / 2, y + size * 0.7, { size: 96, color: COLOR.text, align: 'center' });
  }
  ctx.restore();
}

function drawTile(ctx, x, y, width, height, label, value) {
  ctx.fillStyle = COLOR.panel;
  roundedRect(ctx, x, y, width, height, 28);
  ctx.fill();
  ctx.strokeStyle = COLOR.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  write(ctx, label.toUpperCase(), x + 26, y + 54, { size: 20, color: COLOR.muted, spacing: 3, maxWidth: width - 52 });
  write(ctx, value, x + 26, y + 130, { size: 60, color: COLOR.text, spacing: -1, maxWidth: width - 52 });
}

// Draws one line of text, shrinking it until it fits maxWidth.
function write(ctx, text, x, y, { size, color, weight = 900, family = DISPLAY, spacing = 0, maxWidth, align = 'left' }) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = `${spacing}px`;
  let fitted = size;
  ctx.font = `${weight} ${fitted}px ${family}`;
  while (maxWidth && fitted > 14 && ctx.measureText(text).width > maxWidth) {
    fitted -= 2;
    ctx.font = `${weight} ${fitted}px ${family}`;
  }
  ctx.fillText(text, x, y);
  ctx.letterSpacing = '0px';
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

// A missing or blocked avatar resolves to null and the card shows an initial.
function loadImage(source) {
  return new Promise((resolve) => {
    if (!source) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}
