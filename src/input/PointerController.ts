export const UV_TOUCH_OFFSET_Y = -45;

export interface AimPoint {
  active: boolean;
  x: number;
  y: number;
  rawX: number;
  rawY: number;
  isTouchOffset: boolean;
}

/**
 * Binds unified Pointer Events on the elevator canvas for UV flashlight dragging.
 * Applies a -45px Y-axis offset for touch/pen pointers so the user's finger never occludes the beam.
 */
export function bindCanvasPointerAim(
  canvas: HTMLCanvasElement,
  onAimChange: (point: AimPoint) => void
): () => void {
  let activePointerId: number | null = null;

  const toAimPoint = (e: PointerEvent, active: boolean): AimPoint => {
    const rect = canvas.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    const isTouchOffset = e.pointerType !== 'mouse';
    const x = Math.max(8, Math.min(rect.width - 8, rawX));
    const y = Math.max(12, Math.min(rect.height - 12, isTouchOffset ? rawY + UV_TOUCH_OFFSET_Y : rawY));
    return { active, x, y, rawX, rawY, isTouchOffset };
  };

  const handleDown = (e: PointerEvent): void => {
    if (activePointerId !== null && activePointerId !== e.pointerId) return;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    onAimChange(toAimPoint(e, true));
  };

  const handleMove = (e: PointerEvent): void => {
    if (activePointerId === e.pointerId) {
      onAimChange(toAimPoint(e, true));
    } else if (e.pointerType === 'mouse' && activePointerId === null) {
      onAimChange(toAimPoint(e, false));
    }
  };

  const handleUp = (e: PointerEvent): void => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    onAimChange(toAimPoint(e, false));
  };

  canvas.addEventListener('pointerdown', handleDown);
  canvas.addEventListener('pointermove', handleMove);
  canvas.addEventListener('pointerup', handleUp);
  canvas.addEventListener('pointercancel', handleUp);

  return () => {
    canvas.removeEventListener('pointerdown', handleDown);
    canvas.removeEventListener('pointermove', handleMove);
    canvas.removeEventListener('pointerup', handleUp);
    canvas.removeEventListener('pointercancel', handleUp);
  };
}

/**
 * Binds vertical swipe gesture using Pointer Events.
 * direction='up' opens bottom sheets from thumb-zone; direction='down' dismisses sheets.
 */
export function bindVerticalSwipe(
  element: HTMLElement,
  direction: 'up' | 'down',
  onTrigger: () => void,
  thresholdPx = 48
): () => void {
  let pointerId: number | null = null;
  let startY = 0;
  let startTime = 0;

  const onDown = (e: PointerEvent): void => {
    pointerId = e.pointerId;
    startY = e.clientY;
    startTime = performance.now();
  };

  const onUp = (e: PointerEvent): void => {
    if (pointerId !== e.pointerId) return;
    const dy = e.clientY - startY;
    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = Math.abs(dy) / elapsed;
    pointerId = null;

    if (direction === 'up' && (dy <= -thresholdPx || (dy < -24 && velocity > 0.35))) {
      onTrigger();
    } else if (direction === 'down' && (dy >= thresholdPx || (dy > 24 && velocity > 0.35))) {
      onTrigger();
    }
  };

  const onCancel = (): void => {
    pointerId = null;
  };

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onCancel);

  return () => {
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onCancel);
  };
}

/**
 * Replaces hover tooltips with touch-friendly long-press (450ms) hints.
 */
export function bindLongPressHint(
  element: HTMLElement,
  onHint: () => void,
  durationMs = 450
): () => void {
  let timer: number | null = null;
  let startX = 0;
  let startY = 0;
  let triggered = false;

  const clear = (): void => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  const onDown = (e: PointerEvent): void => {
    triggered = false;
    startX = e.clientX;
    startY = e.clientY;
    clear();
    timer = window.setTimeout(() => {
      triggered = true;
      onHint();
    }, durationMs);
  };

  const onMove = (e: PointerEvent): void => {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
      clear();
    }
  };

  const onClick = (e: MouseEvent): void => {
    if (triggered) {
      e.preventDefault();
      e.stopPropagation();
      triggered = false;
    }
  };

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', clear);
  element.addEventListener('pointercancel', clear);
  element.addEventListener('click', onClick, true);

  return () => {
    clear();
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', clear);
    element.removeEventListener('pointercancel', clear);
    element.removeEventListener('click', onClick, true);
  };
}
