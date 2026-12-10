// GTA 5-style radial selection wheel for switching Activity, Season, and Weather.
// Touch devices use hold-and-slide-to-wedge exclusively with visual (non-text) guidance.
// Desktop supports both press-drag-release and click/keyboard selection.

const SVG_NS = "http://www.w3.org/2000/svg";
const VIEWBOX_SIZE = 380;
const INNER_R = 72;
const OUTER_R = 174;
const ICON_R = 128;
const DEADZONE_PX = 28;
const SLIDE_ACTIVATION_PX = 16;
const HOLD_THRESHOLD_MS = 180;
const CONFIRM_DELAY_MS = 135;
const COACH_HIGHLIGHT_MS = 560;
const COACH_DURATION_MS = 1220;

function polarToCartesian(radius, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: radius * Math.cos(rad),
    y: radius * Math.sin(rad),
  };
}

function describeAnnularSector(innerR, outerR, startDeg, endDeg) {
  const outerStart = polarToCartesian(outerR, startDeg);
  const outerEnd = polarToCartesian(outerR, endDeg);
  const innerEnd = polarToCartesian(innerR, endDeg);
  const innerStart = polarToCartesian(innerR, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function describeArc(radius, startDeg, endDeg) {
  const start = polarToCartesian(radius, startDeg);
  const end = polarToCartesian(radius, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function vibrate(pattern) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore haptic failures
    }
  }
}

export function createRadialWheel({ overlayEl, categories, onSelect }) {
  const categoryKeys = Object.keys(categories);
  if (categoryKeys.length === 0) {
    throw new Error("wheel: at least one category is required");
  }

  const tabsEl = overlayEl.querySelector("#rw-tabs");
  const svgEl = overlayEl.querySelector("#rw-svg");
  const wheelBoxEl = overlayEl.querySelector("#rw-wheel");
  const hubEmojiEl = overlayEl.querySelector("#rw-hub-emoji");
  const hubTitleEl = overlayEl.querySelector("#rw-hub-title");
  const hubSubEl = overlayEl.querySelector("#rw-hub-sub");
  const closeBtnEl = overlayEl.querySelector("#rw-close");

  let openState = false;
  let activeCategory = categoryKeys[0];
  let highlightedIndex = -1;
  let currentValues = {};
  let openedAt = 0;
  let holdMode = false;
  let isTouchHold = false;
  let activePointerId = null;
  let originX = 0;
  let originY = 0;
  let hasSlid = false;
  let inCancelZone = false;
  let coachMode = false;
  let confirming = false;
  let confirmTimer = null;
  let coachTimer = null;
  let coachHighlightTimer = null;

  let wedgeNodes = [];
  let tetherLineEl = null;
  let fingerPuckEl = null;
  let hubPointerEl = null;
  let coachGroupEl = null;

  // Build top category switch tabs
  const tabButtons = new Map();
  if (tabsEl) {
    tabsEl.textContent = "";
    categoryKeys.forEach((key, idx) => {
      const cat = categories[key];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rw-tab";
      btn.dataset.category = key;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", "false");
      btn.textContent = `${cat.icon} ${cat.label}`;
      btn.title = `${cat.label} (${idx + 1})`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isTouchHold || coachMode) return;
        setCategory(key);
      });
      tabsEl.appendChild(btn);
      tabButtons.set(key, btn);
    });
  }

  function clearTimers() {
    if (confirmTimer !== null) {
      window.clearTimeout(confirmTimer);
      confirmTimer = null;
    }
    if (coachTimer !== null) {
      window.clearTimeout(coachTimer);
      coachTimer = null;
    }
    if (coachHighlightTimer !== null) {
      window.clearTimeout(coachHighlightTimer);
      coachHighlightTimer = null;
    }
  }

  function getActiveItems() {
    return categories[activeCategory]?.items || [];
  }

  function syncOverlayDataset() {
    overlayEl.dataset.hold = String(holdMode);
    overlayEl.dataset.touch = String(isTouchHold);
    overlayEl.dataset.hasTarget = String(highlightedIndex >= 0);
    overlayEl.dataset.cancelZone = String(inCancelZone);
    overlayEl.dataset.coach = String(coachMode);
  }

  function updateHub() {
    const cat = categories[activeCategory];
    const items = getActiveItems();
    const activeVal = currentValues[activeCategory];
    const item =
      highlightedIndex >= 0 && items[highlightedIndex]
        ? items[highlightedIndex]
        : items.find((it) => it.id === activeVal) || items[0];

    if (!item || !cat) return;
    hubEmojiEl.textContent = item.emoji;
    hubTitleEl.textContent = item.label;
    hubSubEl.textContent = cat.label;
    syncOverlayDataset();
  }

  function updateWedgeClasses() {
    const items = getActiveItems();
    const equippedId = currentValues[activeCategory];
    for (let i = 0; i < wedgeNodes.length; i++) {
      const node = wedgeNodes[i];
      const item = items[i];
      const isHovered = i === highlightedIndex;
      const isEquipped = item && item.id === equippedId;
      node.dataset.hovered = String(isHovered);
      node.dataset.equipped = String(isEquipped);
    }
    updateHub();
  }

  function setHighlighted(index, { silent = false } = {}) {
    if (index === highlightedIndex) return;
    highlightedIndex = index;
    if (index >= 0 && !silent) {
      vibrate(8);
    }
    updateWedgeClasses();
  }

  function updateTetherVisual(clientX, clientY, visible) {
    if (!tetherLineEl || !fingerPuckEl || !hubPointerEl) return;

    if (!visible) {
      tetherLineEl.style.opacity = "0";
      fingerPuckEl.style.opacity = "0";
      if (highlightedIndex < 0) {
        hubPointerEl.style.opacity = "0";
      }
      return;
    }

    const rect = wheelBoxEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const scale = VIEWBOX_SIZE / rect.width;
    let sx = (clientX - cx) * scale;
    let sy = (clientY - cy) * scale;
    const distSvg = Math.hypot(sx, sy);

    const maxR = OUTER_R + 14;
    if (distSvg > maxR && distSvg > 0) {
      const ratio = maxR / distSvg;
      sx *= ratio;
      sy *= ratio;
    }

    const angleDeg = (Math.atan2(sy, sx) * 180) / Math.PI + 90;
    const startR = Math.min(INNER_R - 4, distSvg);
    const startPt =
      distSvg > 2
        ? { x: (sx / distSvg) * startR, y: (sy / distSvg) * startR }
        : { x: 0, y: 0 };

    // Show tether beam when pointer is outside hub
    if (distSvg > INNER_R * 0.55) {
      tetherLineEl.setAttribute("x1", startPt.x.toFixed(2));
      tetherLineEl.setAttribute("y1", startPt.y.toFixed(2));
      tetherLineEl.setAttribute("x2", sx.toFixed(2));
      tetherLineEl.setAttribute("y2", sy.toFixed(2));
      tetherLineEl.style.opacity = hasSlid ? "1" : "0.45";

      hubPointerEl.setAttribute("transform", `rotate(${angleDeg.toFixed(1)})`);
      hubPointerEl.style.opacity = hasSlid ? "1" : "0.5";
    } else {
      tetherLineEl.style.opacity = "0";
      hubPointerEl.style.opacity = "0";
    }

    fingerPuckEl.setAttribute("transform", `translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
    fingerPuckEl.style.opacity = "1";
  }

  function updateHubPointerForIndex(index) {
    if (!hubPointerEl) return;
    if (index < 0) {
      hubPointerEl.style.opacity = "0";
      return;
    }
    const items = getActiveItems();
    if (!items.length) return;
    const deg = index * (360 / items.length);
    hubPointerEl.setAttribute("transform", `rotate(${deg.toFixed(1)})`);
    hubPointerEl.style.opacity = "1";
  }

  function buildGuideRays(count) {
    const raysGroup = createSvgEl("g", {
      class: "rw-guide-rays",
      "aria-hidden": "true",
    });

    // Place outward chevron pulses along up to 6 evenly spaced wedge directions
    const rayCount = Math.min(count, 6);
    const step = 360 / rayCount;
    for (let i = 0; i < rayCount; i++) {
      const deg = i * step;
      const ray = createSvgEl("g", {
        class: "rw-guide-ray",
        transform: `rotate(${deg.toFixed(1)})`,
      });

      // Two staggered outward chevrons along 12 o'clock axis
      const c1 = createSvgEl("path", {
        d: "M -5.5 -84 L 0 -90 L 5.5 -84",
        class: "rw-guide-chevron rw-guide-chevron-1",
      });
      const c2 = createSvgEl("path", {
        d: "M -6.5 -97 L 0 -104 L 6.5 -97",
        class: "rw-guide-chevron rw-guide-chevron-2",
      });
      ray.appendChild(c1);
      ray.appendChild(c2);
      raysGroup.appendChild(ray);
    }

    return raysGroup;
  }

  function buildCoachLayer() {
    const group = createSvgEl("g", {
      class: "rw-coach",
      "aria-hidden": "true",
    });

    // Dashed luminous slide track from center out to ICON_R
    const track = createSvgEl("line", {
      x1: 0,
      y1: -18,
      x2: 0,
      y2: -ICON_R,
      class: "rw-coach-track",
    });
    group.appendChild(track);

    // Directional chevrons along the coach track
    for (let k = 0; k < 2; k++) {
      const y = -58 - k * 24;
      const chev = createSvgEl("path", {
        d: `M -6 ${y + 6} L 0 ${y} L 6 ${y + 6}`,
        class: `rw-coach-chev rw-coach-chev-${k + 1}`,
      });
      group.appendChild(chev);
    }

    // Hold ripple ring at center
    const holdRipple = createSvgEl("circle", {
      cx: 0,
      cy: 0,
      r: 22,
      class: "rw-coach-hold-ring",
    });
    group.appendChild(holdRipple);

    // Release ripple at target wedge (wrapped in translated group for iOS Safari SVG transform compatibility)
    const releaseWrap = createSvgEl("g", {
      transform: `translate(0 ${-ICON_R})`,
    });
    const releaseRipple = createSvgEl("circle", {
      cx: 0,
      cy: 0,
      r: 18,
      class: "rw-coach-release-ring",
    });
    releaseWrap.appendChild(releaseRipple);
    group.appendChild(releaseWrap);

    // Animated ghost finger puck (slides from 0,0 to 0,-ICON_R)
    const puck = createSvgEl("g", { class: "rw-coach-puck" });
    puck.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: 20,
        class: "rw-coach-puck-halo",
      }),
    );
    puck.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: 8.5,
        class: "rw-coach-puck-core",
      }),
    );
    group.appendChild(puck);

    return group;
  }

  function renderWedges() {
    svgEl.textContent = "";
    wedgeNodes = [];

    const items = getActiveItems();
    const count = items.length;
    if (count === 0) return;

    const sliceDeg = 360 / count;
    const gapDeg = count >= 8 ? 2.6 : 3.6;
    const showSliceLabel = count <= 6;

    // Subtle outer track ring
    svgEl.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: OUTER_R + 6,
        class: "rw-outer-ring",
      }),
    );

    items.forEach((item, i) => {
      // Center index 0 at the top (0 deg)
      const centerDeg = i * sliceDeg;
      const startDeg = centerDeg - sliceDeg / 2 + gapDeg / 2;
      const endDeg = centerDeg + sliceDeg / 2 - gapDeg / 2;

      const g = createSvgEl("g", {
        class: "rw-wedge",
        "data-index": i,
        "data-id": item.id,
        role: "menuitemradio",
        "aria-label": item.label,
      });

      const sectorPath = createSvgEl("path", {
        d: describeAnnularSector(INNER_R, OUTER_R, startDeg, endDeg),
        class: "rw-wedge-bg",
      });
      g.appendChild(sectorPath);

      const accentArc = createSvgEl("path", {
        d: describeArc(OUTER_R + 2, startDeg + 1, endDeg - 1),
        class: "rw-wedge-arc",
      });
      g.appendChild(accentArc);

      const iconPos = polarToCartesian(
        showSliceLabel ? ICON_R - 7 : ICON_R,
        centerDeg,
      );
      const emojiText = createSvgEl("text", {
        x: iconPos.x.toFixed(2),
        y: iconPos.y.toFixed(2),
        class: count >= 8 ? "rw-wedge-emoji rw-wedge-emoji-sm" : "rw-wedge-emoji",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      });
      emojiText.textContent = item.emoji;
      g.appendChild(emojiText);

      if (showSliceLabel) {
        const labelPos = polarToCartesian(ICON_R + 22, centerDeg);
        const labelText = createSvgEl("text", {
          x: labelPos.x.toFixed(2),
          y: labelPos.y.toFixed(2),
          class: "rw-wedge-label",
          "text-anchor": "middle",
          "dominant-baseline": "central",
        });
        labelText.textContent = item.label;
        g.appendChild(labelText);
      }

      // Small dot showing currently active/equipped item
      const dotPos = polarToCartesian(INNER_R + 11, centerDeg);
      const dot = createSvgEl("circle", {
        cx: dotPos.x.toFixed(2),
        cy: dotPos.y.toFixed(2),
        r: 3.5,
        class: "rw-equipped-dot",
      });
      g.appendChild(dot);

      g.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isTouchHold || coachMode || confirming) return;
        selectIndex(i);
      });

      svgEl.appendChild(g);
      wedgeNodes.push(g);
    });

    // Outward radial guide chevrons (shown while holding before sliding to a wedge)
    svgEl.appendChild(buildGuideRays(count));

    // Breathing hold ring around the center hub
    svgEl.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: INNER_R - 3,
        class: "rw-hold-ring",
        "aria-hidden": "true",
      }),
    );

    // Directional pointer needle on hub rim
    hubPointerEl = createSvgEl("path", {
      d: `M -7 ${-(INNER_R - 6)} L 0 ${-(INNER_R + 8)} L 7 ${-(INNER_R - 6)} Z`,
      class: "rw-hub-pointer",
      "aria-hidden": "true",
    });
    hubPointerEl.style.opacity = "0";
    svgEl.appendChild(hubPointerEl);

    // Live tether beam + finger puck layer
    const tetherLayer = createSvgEl("g", {
      class: "rw-tether-layer",
      "aria-hidden": "true",
    });

    tetherLineEl = createSvgEl("line", {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      class: "rw-tether-line",
    });
    tetherLineEl.style.opacity = "0";
    tetherLayer.appendChild(tetherLineEl);

    fingerPuckEl = createSvgEl("g", { class: "rw-finger-puck" });
    fingerPuckEl.style.opacity = "0";
    fingerPuckEl.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: 22,
        class: "rw-finger-puck-halo",
      }),
    );
    fingerPuckEl.appendChild(
      createSvgEl("circle", {
        cx: 0,
        cy: 0,
        r: 6,
        class: "rw-finger-puck-core",
      }),
    );
    tetherLayer.appendChild(fingerPuckEl);
    svgEl.appendChild(tetherLayer);

    // Non-text hold-and-slide coach layer
    coachGroupEl = buildCoachLayer();
    svgEl.appendChild(coachGroupEl);

    updateWedgeClasses();
  }

  function setCategory(category) {
    if (!categories[category]) return;
    activeCategory = category;
    highlightedIndex = -1;
    inCancelZone = false;
    overlayEl.dataset.category = category;
    for (const [key, btn] of tabButtons) {
      btn.setAttribute("aria-selected", String(key === category));
    }
    renderWedges();
  }

  function commitSelection(index, { withConfirmBeat = false } = {}) {
    const items = getActiveItems();
    const item = items[index];
    if (!item) return;

    currentValues[activeCategory] = item.id;
    onSelect(activeCategory, item.id);

    if (withConfirmBeat && wedgeNodes[index]) {
      confirming = true;
      holdMode = false;
      activePointerId = null;
      updateTetherVisual(0, 0, false);
      wedgeNodes[index].dataset.confirming = "true";
      vibrate([10, 22, 14]);
      syncOverlayDataset();

      clearTimers();
      confirmTimer = window.setTimeout(() => {
        confirming = false;
        close();
      }, CONFIRM_DELAY_MS);
      return;
    }

    close();
  }

  function selectIndex(index) {
    commitSelection(index, { withConfirmBeat: false });
  }

  function playHoldSlideCoach() {
    const items = getActiveItems();
    if (!items.length || !coachGroupEl) {
      close();
      return;
    }

    // Pick a target wedge to demonstrate sliding to (prefer one not currently equipped)
    const equippedId = currentValues[activeCategory];
    let targetIdx = items.findIndex((it) => it.id !== equippedId);
    if (targetIdx < 0) targetIdx = 0;

    const targetDeg = targetIdx * (360 / items.length);
    coachGroupEl.setAttribute("transform", `rotate(${targetDeg.toFixed(1)})`);

    holdMode = false;
    activePointerId = null;
    inCancelZone = false;
    coachMode = true;
    setHighlighted(-1, { silent: true });
    updateTetherVisual(0, 0, false);
    syncOverlayDataset();

    clearTimers();
    coachHighlightTimer = window.setTimeout(() => {
      if (!openState || !coachMode) return;
      setHighlighted(targetIdx, { silent: true });
      updateHubPointerForIndex(targetIdx);
    }, COACH_HIGHLIGHT_MS);

    coachTimer = window.setTimeout(() => {
      if (!openState || !coachMode) return;
      close();
    }, COACH_DURATION_MS);
  }

  function evaluatePoint(clientX, clientY) {
    const rect = wheelBoxEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    const hubRadius = Math.max(DEADZONE_PX, rect.width * 0.165);
    if (dist < hubRadius) {
      return { index: -1, inHub: true };
    }

    const items = getActiveItems();
    const count = items.length;
    if (count === 0) return { index: -1, inHub: false };

    // 0 deg at 12 o'clock, increasing clockwise
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    const sliceDeg = 360 / count;
    const shifted = (deg + sliceDeg / 2) % 360;
    return { index: Math.floor(shifted / sliceDeg) % count, inHub: false };
  }

  function handlePointerMove(e) {
    if (!openState || coachMode || confirming) return;

    if (holdMode) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;

      const movedFromOrigin = Math.hypot(e.clientX - originX, e.clientY - originY);
      if (!hasSlid && movedFromOrigin >= SLIDE_ACTIVATION_PX) {
        hasSlid = true;
      }

      updateTetherVisual(e.clientX, e.clientY, true);

      if (!hasSlid) {
        inCancelZone = false;
        setHighlighted(-1, { silent: true });
        return;
      }

      const { index, inHub } = evaluatePoint(e.clientX, e.clientY);
      inCancelZone = inHub;
      setHighlighted(index);
      syncOverlayDataset();
      return;
    }

    // Desktop click-mode hover tracking
    if (e.pointerType !== "touch") {
      const { index } = evaluatePoint(e.clientX, e.clientY);
      setHighlighted(index, { silent: true });
      updateHubPointerForIndex(index);
    }
  }

  function handlePointerUp(e) {
    if (!openState || !holdMode || confirming) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;

    const heldMs = performance.now() - openedAt;
    const movedFromOrigin = Math.hypot(e.clientX - originX, e.clientY - originY);
    if (!hasSlid && movedFromOrigin >= SLIDE_ACTIVATION_PX) {
      hasSlid = true;
    }

    const { index, inHub } = hasSlid
      ? evaluatePoint(e.clientX, e.clientY)
      : { index: -1, inHub: false };

    if (isTouchHold) {
      // Mobile / touch: hold-and-slide only (cannot tap to select)
      if (hasSlid && index >= 0) {
        commitSelection(index, { withConfirmBeat: true });
        return;
      }
      if (hasSlid && inHub) {
        // User intentionally slid back into center hub to cancel
        close();
        return;
      }
      // User tapped or released without sliding to any wedge:
      // Show non-text hold-and-slide visual coach animation!
      playHoldSlideCoach();
      return;
    }

    // Desktop mouse hold-drag-release
    if (hasSlid && index >= 0 && (heldMs >= HOLD_THRESHOLD_MS || hasSlid)) {
      commitSelection(index, { withConfirmBeat: true });
      return;
    }

    // Desktop quick click: stay open in click-to-select mode
    holdMode = false;
    activePointerId = null;
    inCancelZone = false;
    updateTetherVisual(0, 0, false);
    updateHub();
  }

  function handlePointerCancel(e) {
    if (!openState || !holdMode) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    close();
  }

  function handleWheelScroll(e) {
    if (!openState || isTouchHold || coachMode || confirming) return;
    e.preventDefault();
    const items = getActiveItems();
    if (items.length === 0) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next =
      highlightedIndex < 0
        ? 0
        : (highlightedIndex + dir + items.length) % items.length;
    setHighlighted(next, { silent: true });
    updateHubPointerForIndex(next);
  }

  function handleKeyDown(e) {
    if (!openState) return;

    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }

    if (coachMode || confirming) return;

    if (e.key === "1" || e.key === "2" || e.key === "3") {
      const cat = categoryKeys[Number(e.key) - 1];
      if (cat) {
        e.preventDefault();
        setCategory(cat);
      }
      return;
    }

    if (e.key === "q" || e.key === "Q") {
      e.preventDefault();
      const idx = categoryKeys.indexOf(activeCategory);
      setCategory(categoryKeys[(idx - 1 + categoryKeys.length) % categoryKeys.length]);
      return;
    }

    if (e.key === "e" || e.key === "E") {
      e.preventDefault();
      const idx = categoryKeys.indexOf(activeCategory);
      setCategory(categoryKeys[(idx + 1) % categoryKeys.length]);
      return;
    }

    const items = getActiveItems();
    if (items.length === 0) return;

    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const next =
        highlightedIndex < 0 ? 0 : (highlightedIndex + 1) % items.length;
      setHighlighted(next, { silent: true });
      updateHubPointerForIndex(next);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const next =
        highlightedIndex < 0
          ? items.length - 1
          : (highlightedIndex - 1 + items.length) % items.length;
      setHighlighted(next, { silent: true });
      updateHubPointerForIndex(next);
    } else if (e.key === "Enter" || e.key === " ") {
      if (highlightedIndex >= 0) {
        e.preventDefault();
        selectIndex(highlightedIndex);
      }
    }
  }

  // Listen on window so touch pointermove/pointerup still arrive when touch
  // starts on a trigger button underneath the overlay.
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerCancel);
  overlayEl.addEventListener("wheel", handleWheelScroll, { passive: false });
  overlayEl.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("keydown", handleKeyDown);

  overlayEl.addEventListener("click", (e) => {
    if (e.target === overlayEl && !isTouchHold) {
      close();
    }
  });

  if (closeBtnEl) {
    closeBtnEl.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
    });
  }

  function open(category, values = {}, options = {}) {
    clearTimers();
    currentValues = { ...currentValues, ...values };
    holdMode = Boolean(options.hold);
    isTouchHold = holdMode && options.pointerType === "touch";
    activePointerId =
      typeof options.pointerId === "number" ? options.pointerId : null;
    originX = typeof options.clientX === "number" ? options.clientX : 0;
    originY = typeof options.clientY === "number" ? options.clientY : 0;
    hasSlid = false;
    inCancelZone = false;
    coachMode = false;
    confirming = false;
    openedAt = performance.now();
    openState = true;

    setCategory(categories[category] ? category : activeCategory);
    syncOverlayDataset();
    overlayEl.hidden = false;

    // Trigger CSS open transition on next frame, and show initial finger puck on touch hold
    requestAnimationFrame(() => {
      if (!openState) return;
      overlayEl.dataset.open = "true";
      if (holdMode && typeof options.clientX === "number" && typeof options.clientY === "number") {
        updateTetherVisual(options.clientX, options.clientY, true);
      }
    });
  }

  function close() {
    if (!openState) return;
    clearTimers();
    openState = false;
    holdMode = false;
    isTouchHold = false;
    activePointerId = null;
    hasSlid = false;
    inCancelZone = false;
    coachMode = false;
    confirming = false;
    highlightedIndex = -1;
    overlayEl.dataset.open = "false";
    syncOverlayDataset();
    overlayEl.hidden = true;
  }

  function updateValues(values) {
    currentValues = { ...currentValues, ...values };
    if (openState) {
      updateWedgeClasses();
    }
  }

  return {
    open,
    close,
    updateValues,
    isOpen: () => openState,
    getCategory: () => activeCategory,
  };
}
