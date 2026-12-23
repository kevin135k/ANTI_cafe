export interface PiPRenderData {
  recipeName: string;
  status: 'idle' | 'running' | 'paused' | 'completed';
  currentStepIndex: number;
  totalSteps: number;
  stepSecondsLeft: number;
  stepProgressRatio: number; // 0..1
  overallProgressRatio: number; // 0..1
  totalElapsedSeconds: number;
  totalBrewSeconds: number;
  nowLabel: string;
  nextLabel: string;
  targetWeight: number;
  totalWater: number;
}

export const PIP_LOGICAL_WIDTH = 480;
export const PIP_LOGICAL_HEIGHT = 270;
export const PIP_DPR = 2;

function formatMmSs(totalSecs: number): string {
  const safe = Math.max(0, Math.floor(totalSecs));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}…`;
}

/**
 * Renders a crisp high-DPI (480x270 logical, 960x540 physical) luxury coffee timer card
 * onto the given canvas 2D context for Canvas-to-Video Picture-in-Picture.
 */
export function drawPiPTimerFrame(
  ctx: CanvasRenderingContext2D,
  data: PiPRenderData
): void {
  const W = PIP_LOGICAL_WIDTH;
  const H = PIP_LOGICAL_HEIGHT;

  ctx.save();
  ctx.setTransform(PIP_DPR, 0, 0, PIP_DPR, 0, 0);

  // 1. Background with subtle warm espresso radial glow
  ctx.fillStyle = '#13110f';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(115, 138, 10, 115, 138, 180);
  glow.addColorStop(0, 'rgba(212, 163, 115, 0.14)');
  glow.addColorStop(1, 'rgba(19, 17, 15, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Subtle outer border
  ctx.strokeStyle = '#2b2722';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 16);
  ctx.stroke();

  // 2. Top Header: Recipe Name + Step Pill + Status Badge
  ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  ctx.fillStyle = '#f5efe6';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const titleText = truncateText(ctx, data.recipeName, 230);
  ctx.fillText(titleText, 24, 30);

  // Step pill
  const stepBadgeText = `${data.currentStepIndex + 1}/${data.totalSteps}`;
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const stepBadgeW = Math.max(46, ctx.measureText(stepBadgeText).width + 16);
  const stepBadgeX = W - 24 - stepBadgeW - 76;
  ctx.fillStyle = '#1c1916';
  drawRoundedRect(ctx, stepBadgeX, 19, stepBadgeW, 22, 11);
  ctx.fill();
  ctx.strokeStyle = '#2b2722';
  ctx.stroke();
  ctx.fillStyle = '#d4a373';
  ctx.textAlign = 'center';
  ctx.fillText(stepBadgeText, stepBadgeX + stepBadgeW / 2, 30);

  // Status badge (BREWING / PAUSED / DONE / READY)
  const statusLabel =
    data.status === 'completed'
      ? 'DONE'
      : data.status === 'paused'
        ? 'PAUSED'
        : data.status === 'running'
          ? 'BREWING'
          : 'READY';
  const statusBg =
    data.status === 'completed'
      ? 'rgba(52, 211, 153, 0.18)'
      : data.status === 'paused'
        ? 'rgba(251, 191, 36, 0.18)'
        : data.status === 'running'
          ? 'rgba(212, 163, 115, 0.2)'
          : 'rgba(140, 130, 116, 0.18)';
  const statusFg =
    data.status === 'completed'
      ? '#6ee7b7'
      : data.status === 'paused'
        ? '#fcd34d'
        : data.status === 'running'
          ? '#d4a373'
          : '#b8afa4';

  const statusX = W - 24 - 68;
  ctx.fillStyle = statusBg;
  drawRoundedRect(ctx, statusX, 19, 68, 22, 11);
  ctx.fill();
  ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = statusFg;
  ctx.fillText(statusLabel, statusX + 34, 30);

  // Divider line
  ctx.strokeStyle = 'rgba(43, 39, 34, 0.8)';
  ctx.beginPath();
  ctx.moveTo(24, 50);
  ctx.lineTo(W - 24, 50);
  ctx.stroke();

  // 3. Left Circular Countdown Ring
  const cx = 104;
  const cy = 142;
  const r = 64;

  // Track circle
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#2b2722';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Progress arc
  const clampedStepRatio = Math.max(0, Math.min(1, data.stepProgressRatio));
  if (clampedStepRatio > 0) {
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      r,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * clampedStepRatio
    );
    ctx.strokeStyle = data.status === 'completed' ? '#6ee7b7' : '#d4a373';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Countdown digits (tabular-nums via monospace)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5efe6';
  ctx.font = '600 36px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(formatMmSs(data.stepSecondsLeft), cx, cy - 4);

  ctx.fillStyle = '#8c8274';
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `${formatMmSs(data.totalElapsedSeconds)} / ${formatMmSs(data.totalBrewSeconds)}`,
    cx,
    cy + 24
  );

  // 4. Right Info Column: NOW, NEXT, Target Scale Weight
  const infoX = 194;
  const infoMaxW = W - infoX - 24;

  // NOW pill + label
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(212, 163, 115, 0.18)';
  drawRoundedRect(ctx, infoX, 74, 42, 20, 6);
  ctx.fill();
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#d4a373';
  ctx.textAlign = 'center';
  ctx.fillText('NOW', infoX + 21, 84);

  ctx.textAlign = 'left';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  ctx.fillStyle = '#f5efe6';
  ctx.fillText(truncateText(ctx, data.nowLabel, infoMaxW - 50), infoX + 50, 84);

  // NEXT pill + label
  ctx.fillStyle = '#1c1916';
  drawRoundedRect(ctx, infoX, 108, 42, 18, 5);
  ctx.fill();
  ctx.strokeStyle = '#2b2722';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#8c8274';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT', infoX + 21, 117);

  ctx.textAlign = 'left';
  ctx.font = '500 13px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#b0a699';
  ctx.fillText(truncateText(ctx, data.nextLabel, infoMaxW - 50), infoX + 50, 117);

  // Target Scale Weight Card
  ctx.fillStyle = '#1c1916';
  drawRoundedRect(ctx, infoX, 142, infoMaxW, 62, 12);
  ctx.fill();
  ctx.strokeStyle = '#2b2722';
  ctx.stroke();

  ctx.font = '500 11px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#8c8274';
  ctx.fillText('秤上應為目標重量', infoX + 14, 160);

  ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f5efe6';
  const weightMain = `${data.targetWeight}g`;
  ctx.fillText(weightMain, infoX + 14, 186);

  const mainW = ctx.measureText(weightMain).width;
  ctx.font = '500 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#8c8274';
  ctx.fillText(` / ${data.totalWater}g`, infoX + 16 + mainW, 188);

  // 5. Bottom Overall Progress Bar
  const barX = 24;
  const barY = H - 30;
  const barW = W - 48;
  const barH = 8;

  ctx.fillStyle = '#1c1916';
  drawRoundedRect(ctx, barX, barY, barW, barH, 4);
  ctx.fill();

  const overallRatio = Math.max(0, Math.min(1, data.overallProgressRatio));
  if (overallRatio > 0) {
    ctx.fillStyle = data.status === 'completed' ? '#6ee7b7' : '#d4a373';
    drawRoundedRect(ctx, barX, barY, Math.max(8, barW * overallRatio), barH, 4);
    ctx.fill();
  }

  ctx.restore();
}
