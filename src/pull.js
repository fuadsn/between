const clamp = value => Math.max(0, Math.min(2, value));

/** Bind a native button with touch-action:none. Render the initial closed state separately. */
export function bindPull(button, { travel, preview, commit }) {
  const listeners = new AbortController();
  const on = (type, handler) => button.addEventListener(type, handler, { signal: listeners.signal });
  let step = 0;
  let pull = null;
  let suppressClick = false;

  function release() {
    const { id } = pull;
    pull = null;
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  }

  function set(next) {
    if (listeners.signal.aborted || (!pull && next === step)) return;
    if (pull) {
      suppressClick = true;
      release();
    }
    step = next;
    commit(step);
  }

  on("pointerdown", event => {
    if (pull || !event.isPrimary || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    suppressClick = false;
    pull = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      spacing: Math.max(1, travel() / 2), dragging: false,
    };
  });

  function track(event) {
    if (event.pointerId !== pull?.id) return;
    const dy = event.clientY - pull.y;
    if (!pull.dragging && Math.hypot(event.clientX - pull.x, dy) < 6) {
      if (event.type === "pointerup") release(); // Let the native click activate the button.
      return;
    }
    pull.dragging = true;
    if (event.type === "pointermove") {
      preview(clamp(step + dy / pull.spacing));
      return;
    }
    // A deliberate short tug clears one notch; longer pulls snap to the nearest.
    const distance = Math.abs(dy);
    const threshold = Math.min(36, pull.spacing * 0.3);
    const notches = distance < threshold ? 0 : Math.max(1, Math.round(distance / pull.spacing));
    set(clamp(step + Math.sign(dy) * notches));
  }
  on("pointermove", track);
  on("pointerup", track);
  const cancel = event => {
    if (event.pointerId === pull?.id) set(step);
  };
  on("pointercancel", cancel);
  on("lostpointercapture", cancel);

  on("click", event => {
    // Keyboard and assistive activation have no click count, even just after a drag.
    if (event.detail && (suppressClick || pull)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    set((step + 1) % 3);
  });
  on("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const targets = {
      ArrowDown: step + 1, ArrowRight: step + 1, ArrowUp: step - 1, ArrowLeft: step - 1,
      Home: 0, End: 2, Escape: 0,
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    set(clamp(targets[event.key]));
  });

  return {
    set,
    destroy() {
      listeners.abort();
      if (pull) release();
    },
  };
}
