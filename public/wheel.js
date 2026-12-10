// GTA 5-style radial selection wheel for switching Activity, Season, and Weather.
// Supports click-to-select, press-drag-release, category tabs, and keyboard navigation.

const SVG_NS = "http://www.w3.org/2000/svg";
const INNER_R = 72;
const OUTER_R = 174;
const ICON_R = 128;
const DEADZONE_PX = 28;
const HOLD_THRESHOLD_MS = 180;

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
  let pointerMovedOutsideDeadzone = false;
  let wedgeNodes = [];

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
        setCategory(key);
      });
      tabsEl.appendChild(btn);
      tabButtons.set(key, btn);
    });
  }

  function getActiveItems() {
    return categories[activeCategory]?.items || [];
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
    hubSubEl.textContent =
      highlightedIndex >= 0
        ? holdMode
          ? "Bırak ve seç"
          : "Seçmek için tıkla"
        : cat.label;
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

  function setHighlighted(index) {
    if (index === highlightedIndex) return;
    highlightedIndex = index;
    if (index >= 0 && typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(6);
      } catch {
        // Ignore haptic failures
      }
    }
    updateWedgeClasses();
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
        selectIndex(i);
      });

      svgEl.appendChild(g);
      wedgeNodes.push(g);
    });

    updateWedgeClasses();
  }

  function setCategory(category) {
    if (!categories[category]) return;
    activeCategory = category;
    highlightedIndex = -1;
    overlayEl.dataset.category = category;
    for (const [key, btn] of tabButtons) {
      btn.setAttribute("aria-selected", String(key === category));
    }
    renderWedges();
  }

  function selectIndex(index) {
    const items = getActiveItems();
    const item = items[index];
    if (!item) return;
    currentValues[activeCategory] = item.id;
    close();
    onSelect(activeCategory, item.id);
  }

  function indexFromClientPoint(clientX, clientY) {
    const rect = wheelBoxEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist < DEADZONE_PX) {
      return -1;
    }

    const items = getActiveItems();
    const count = items.length;
    if (count === 0) return -1;

    // 0 deg at 12 o'clock, increasing clockwise
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    const sliceDeg = 360 / count;
    const shifted = (deg + sliceDeg / 2) % 360;
    return Math.floor(shifted / sliceDeg) % count;
  }

  function handlePointerMove(e) {
    if (!openState) return;
    const idx = indexFromClientPoint(e.clientX, e.clientY);
    if (idx >= 0) {
      pointerMovedOutsideDeadzone = true;
    }
    setHighlighted(idx);
  }

  function handlePointerUp(e) {
    if (!openState || !holdMode) return;
    const heldMs = performance.now() - openedAt;
    const idx = indexFromClientPoint(e.clientX, e.clientY);

    if (idx >= 0 && (heldMs >= HOLD_THRESHOLD_MS || pointerMovedOutsideDeadzone)) {
      holdMode = false;
      selectIndex(idx);
      return;
    }
    // Quick tap: stay open in click-to-select mode
    holdMode = false;
    updateHub();
  }

  function handleWheelScroll(e) {
    if (!openState) return;
    e.preventDefault();
    const items = getActiveItems();
    if (items.length === 0) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next =
      highlightedIndex < 0
        ? 0
        : (highlightedIndex + dir + items.length) % items.length;
    setHighlighted(next);
  }

  function handleKeyDown(e) {
    if (!openState) return;

    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }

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
      setHighlighted(next);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const next =
        highlightedIndex < 0
          ? items.length - 1
          : (highlightedIndex - 1 + items.length) % items.length;
      setHighlighted(next);
    } else if (e.key === "Enter" || e.key === " ") {
      if (highlightedIndex >= 0) {
        e.preventDefault();
        selectIndex(highlightedIndex);
      }
    }
  }

  overlayEl.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  overlayEl.addEventListener("wheel", handleWheelScroll, { passive: false });
  window.addEventListener("keydown", handleKeyDown);

  overlayEl.addEventListener("click", (e) => {
    if (e.target === overlayEl) {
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
    currentValues = { ...currentValues, ...values };
    holdMode = Boolean(options.hold);
    pointerMovedOutsideDeadzone = false;
    openedAt = performance.now();
    openState = true;
    setCategory(categories[category] ? category : activeCategory);
    overlayEl.hidden = false;
    // Trigger CSS open transition on next frame
    requestAnimationFrame(() => {
      if (openState) overlayEl.dataset.open = "true";
    });
  }

  function close() {
    if (!openState) return;
    openState = false;
    holdMode = false;
    highlightedIndex = -1;
    overlayEl.dataset.open = "false";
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
