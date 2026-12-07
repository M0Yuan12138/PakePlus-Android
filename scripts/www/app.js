(() => {
  "use strict";

  /* =========================================================
     常量与元素
     ========================================================= */

  const STORAGE_KEY = "jide-bubble-notes-v1";
  const MAX_TEXT = 80;
  const MAX_DETAIL = 1000;
  const TAP_WINDOW = 300;
  const LONG_PRESS_DELAY = 360;
  const MOVE_TOLERANCE = 9;
  const ROLLOVER_CHECK_INTERVAL = 30_000;
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const $ = (selector, root = document) => root.querySelector(selector);

  const els = {
    app: $("#app"),
    headerDate: $("#headerDate"),
    headerWeek: $("#headerWeek"),
    headerDay: $("#headerDay"),
    tabs: $("#tabs"),
    tabToday: $("#tabToday"),
    tabHistory: $("#tabHistory"),
    historyBadge: $("#historyBadge"),
    todayPage: $("#todayPage"),
    historyPage: $("#historyPage"),
    todayScroll: $("#todayScroll"),
    historyScroll: $("#historyScroll"),
    todayEyebrow: $("#todayEyebrow"),
    todayCount: $("#todayCount"),
    todayCountOrb: $("#todayCountOrb"),
    todayEmpty: $("#todayEmpty"),
    emptyCta: $("#emptyCta"),
    bubbleList: $("#bubbleList"),
    gestureNote: $("#gestureNote"),
    addForm: $("#addForm"),
    itemInput: $("#itemInput"),
    addButton: $("#addButton"),
    historyList: $("#historyList"),
    historyEmpty: $("#historyEmpty"),
    historyDayCount: $("#historyDayCount"),
    historyCountOrb: $("#historyCountOrb"),
    dragHint: $("#dragHint"),
    sheetLayer: $("#sheetLayer"),
    sheetBackdrop: $("#sheetBackdrop"),
    sheetEyebrow: $("#sheetEyebrow"),
    sheetTitle: $("#sheetTitle"),
    sheetClose: $("#sheetClose"),
    sheetPreviewMeta: $("#sheetPreviewMeta"),
    sheetPreviewText: $("#sheetPreviewText"),
    detailField: $("#detailField"),
    detailInput: $("#detailInput"),
    detailCount: $("#detailCount"),
    detailReadonly: $("#detailReadonly"),
    detailReadonlyText: $("#detailReadonlyText"),
    deleteItem: $("#deleteItem"),
    sheetPrimary: $("#sheetPrimary"),
    toast: $("#toast"),
    toastMessage: $("#toastMessage"),
    toastAction: $("#toastAction"),
    liveStatus: $("#liveStatus"),
  };

  /* =========================================================
     状态
     ========================================================= */

  let storageWarningShown = false;

  const state = loadState();

  const ui = {
    ready: false,
    page: "today",
    pendingTap: null,
    press: null,
    drag: null,
    sheet: null,
    openHistoryDate: null,
    historyDirty: true,
    toastTimer: 0,
    toastHideTimer: 0,
    toastAction: null,
    sheetCloseTimer: 0,
    deleteTimer: 0,
  };

  /* =========================================================
     基础工具
     ========================================================= */

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function todayKey(date = new Date()) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function isValidDateKey(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function parseDateKey(key) {
    if (!isValidDateKey(key)) return new Date();
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  function formatMonthDay(key) {
    const date = parseDateKey(key);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatDateTitle(key) {
    const date = parseDateKey(key);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return sameYear
      ? `${date.getMonth() + 1}月${date.getDate()}日`
      : `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function weekdayOf(key) {
    return WEEKDAYS[parseDateKey(key).getDay()];
  }

  function relativeWeekday(key) {
    const day = parseDateKey(key);
    const now = parseDateKey(todayKey());
    const diff = Math.round((now.getTime() - day.getTime()) / 86_400_000);
    if (diff === 1) return `昨天 · ${WEEKDAYS[day.getDay()]}`;
    if (diff === 2) return `前天 · ${WEEKDAYS[day.getDay()]}`;
    return WEEKDAYS[day.getDay()];
  }

  function normalizeText(value) {
    return String(value ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);
  }

  function shortText(value, length = 12) {
    const text = normalizeText(value);
    return text.length > length ? `${text.slice(0, length)}…` : text;
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `bubble-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function hashString(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  }

  function toneFor(id) {
    return hashString(id) % 5;
  }

  function motionReduced() {
    return reducedMotion.matches;
  }

  function vibrate(pattern) {
    if (typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch (_error) {
        /* 忽略不支持震动的环境 */
      }
    }
  }

  function announce(message) {
    els.liveStatus.textContent = "";
    window.setTimeout(() => {
      els.liveStatus.textContent = message;
    }, 30);
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function chevronIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M6 9l6 6 6-6");
    svg.appendChild(path);
    return svg;
  }

  function detailDot() {
    const dot = makeElement("span", "bubble-detail-dot");
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }

  /* =========================================================
     读写与数据整理
     ========================================================= */

  function emptyState() {
    return {
      version: 1,
      today: { date: todayKey(), items: [] },
      history: [],
    };
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== "object" || typeof raw.text !== "string") {
      return null;
    }
    const text = normalizeText(raw.text);
    if (!text) return null;

    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : createId(),
      text,
      detail: typeof raw.detail === "string" ? raw.detail.slice(0, MAX_DETAIL) : "",
      dimmed: raw.dimmed === true,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    };
  }

  function normalizeItems(rawItems) {
    if (!Array.isArray(rawItems)) return [];
    const seen = new Set();
    const items = [];

    for (const rawItem of rawItems) {
      const item = normalizeItem(rawItem);
      if (!item) continue;
      if (seen.has(item.id)) item.id = createId();
      seen.add(item.id);
      items.push(item);
    }
    return items;
  }

  function normalizeState(raw) {
    const next = emptyState();
    if (!raw || typeof raw !== "object") return next;

    if (raw.today && typeof raw.today === "object" && isValidDateKey(raw.today.date)) {
      next.today = {
        date: raw.today.date,
        items: normalizeItems(raw.today.items),
      };
    }

    const seenDates = new Set();
    if (Array.isArray(raw.history)) {
      for (const rawDay of raw.history) {
        if (!rawDay || typeof rawDay !== "object" || !isValidDateKey(rawDay.date)) {
          continue;
        }
        if (rawDay.date === next.today.date || seenDates.has(rawDay.date)) continue;
        const items = normalizeItems(rawDay.items);
        if (!items.length) continue;
        seenDates.add(rawDay.date);
        next.history.push({ date: rawDay.date, items });
      }
    }

    next.history.sort((left, right) => right.date.localeCompare(left.date));
    return next;
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      return normalizeState(JSON.parse(raw));
    } catch (_error) {
      return emptyState();
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        if (ui.ready) {
          showToast("浏览器没有开放本地存储，刷新后记录可能会丢失。", { duration: 4600 });
        }
      }
    }
  }

  function findTodayItem(itemId) {
    return state.today.items.find((item) => item.id === itemId) || null;
  }

  /* =========================================================
     日期与顶部状态
     ========================================================= */

  function updateDateDisplays() {
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const weekday = WEEKDAYS[now.getDay()];

    els.headerWeek.textContent = weekday;
    els.headerDay.textContent = `${pad2(month)}.${pad2(day)}`;
    els.headerDate.setAttribute(
      "aria-label",
      `今天 ${now.getFullYear()}年${month}月${day}日，${weekday}`
    );
    els.todayEyebrow.textContent = `${month}月${day}日 · ${weekday}`;
  }

  function updateTodayMeta() {
    const count = state.today.items.length;
    els.todayCount.textContent = String(count);
    els.todayCountOrb.setAttribute("aria-label", `今天有 ${count} 件事`);
    els.todayEmpty.hidden = count > 0;
    els.gestureNote.hidden = count === 0;
  }

  function updateHistoryMeta() {
    const days = state.history.length;
    els.historyDayCount.textContent = String(days);
    els.historyCountOrb.setAttribute("aria-label", `历史里收着 ${days} 天的记录`);
    els.historyBadge.hidden = days === 0;
    els.historyBadge.textContent = days > 99 ? "99+" : String(days);
    els.tabHistory.setAttribute(
      "aria-label",
      days > 0 ? `历史，${days} 天的记录` : "历史"
    );
  }

  function syncChrome() {
    updateTodayMeta();
    updateHistoryMeta();
  }

  /* =========================================================
     渲染今日
     ========================================================= */

  function buildBubbleLabel(item) {
    const parts = [item.text];
    if (item.detail.trim()) parts.push("有补充详情");
    if (item.dimmed) parts.push("已变灰");
    const action = item.dimmed ? "恢复颜色" : "变灰";
    return `${parts.join("，")}。轻点${action}，双击补充详情，长按拖动排序。`;
  }

  function buildTodayRow(item) {
    const row = makeElement("div", "bubble-row");
    row.dataset.id = item.id;
    row.setAttribute("role", "listitem");

    const bubble = makeElement("button", "bubble");
    bubble.type = "button";
    bubble.classList.add(`tone-${toneFor(item.id)}`);
    if (item.dimmed) bubble.classList.add("is-dim");
    bubble.dataset.itemId = item.id;
    bubble.setAttribute("aria-pressed", String(item.dimmed));
    bubble.setAttribute("aria-label", buildBubbleLabel(item));

    const text = makeElement("span", "bubble-text", item.text);
    bubble.appendChild(text);

    if (item.detail.trim()) {
      bubble.classList.add("has-detail");
      bubble.appendChild(detailDot());
    }

    const hash = hashString(item.id);
    bubble.style.setProperty("--bob-delay", `${-((hash % 70) / 10)}s`);
    bubble.style.setProperty("--bob-duration", `${7.2 + (hash % 29) / 10}s`);

    bubble.addEventListener("pointerdown", (event) => {
      startPress(event, bubble, row, item.id);
    });
    bubble.addEventListener("contextmenu", (event) => event.preventDefault());
    bubble.addEventListener("click", (event) => {
      // 键盘触发的 click 没有 pointer 序列，单独处理；
      // 触摸和鼠标的点击由 pointerup 中的单击/双击判定接管。
      if (event.detail !== 0) return;
      event.preventDefault();
      toggleDim(item.id);
    });
    bubble.addEventListener("keydown", (event) => {
      if (event.repeat) return;
      if (event.key === "Enter" && event.shiftKey) {
        event.preventDefault();
        openTodaySheet(item.id, bubble);
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.code === "Space") {
        event.preventDefault();
        toggleDim(item.id);
      }
    });

    row.appendChild(bubble);
    return row;
  }

  function renderToday({ newItemId = null } = {}) {
    const fragment = document.createDocumentFragment();
    for (const item of state.today.items) {
      fragment.appendChild(buildTodayRow(item));
    }
    els.bubbleList.replaceChildren(fragment);
    updateTodayMeta();

    if (newItemId) {
      const row = els.bubbleList.querySelector(
        `.bubble-row[data-id="${window.CSS && CSS.escape ? CSS.escape(newItemId) : newItemId}"]`
      );
      if (row) {
        row.classList.add("is-entering");
        row.addEventListener(
          "animationend",
          () => {
            row.classList.remove("is-entering");
          },
          { once: true }
        );
        window.requestAnimationFrame(() => {
          els.todayScroll.scrollTo({
            top: els.todayScroll.scrollHeight,
            behavior: motionReduced() ? "auto" : "smooth",
          });
        });
      }
    }
  }

  function findTodayBubble(itemId) {
    return els.bubbleList.querySelector(
      `.bubble[data-item-id="${window.CSS && CSS.escape ? CSS.escape(itemId) : itemId}"]`
    );
  }

  function updateBubbleDetail(item) {
    const bubble = findTodayBubble(item.id);
    if (!bubble) return;
    const hasDetail = Boolean(item.detail.trim());
    bubble.classList.toggle("has-detail", hasDetail);
    const dot = bubble.querySelector(".bubble-detail-dot");
    if (hasDetail && !dot) {
      bubble.appendChild(detailDot());
    } else if (!hasDetail && dot) {
      dot.remove();
    }
    bubble.setAttribute("aria-label", buildBubbleLabel(item));
  }

  /* =========================================================
     添加、变灰、提示
     ========================================================= */

  function shakeComposer() {
    els.addForm.classList.remove("is-shaking");
    // 强制重排，确保连续点击时动画能重新触发
    void els.addForm.offsetWidth;
    els.addForm.classList.add("is-shaking");
    window.setTimeout(() => els.addForm.classList.remove("is-shaking"), 430);
  }

  function addFromInput() {
    if (ui.drag) return;
    rolloverIfNeeded({ notify: true });

    const text = normalizeText(els.itemInput.value);
    if (!text) {
      shakeComposer();
      els.itemInput.focus({ preventScroll: true });
      return;
    }

    const item = {
      id: createId(),
      text,
      detail: "",
      dimmed: false,
      createdAt: Date.now(),
    };

    state.today.items.push(item);
    saveState();

    els.itemInput.value = "";
    renderToday({ newItemId: item.id });
    announce(`已添加：${item.text}`);
    els.itemInput.focus({ preventScroll: true });
  }

  function findCurrentBubbleById(itemId) {
    return els.bubbleList.querySelector(
      `.bubble[data-item-id="${window.CSS && CSS.escape ? CSS.escape(itemId) : itemId}"]`
    );
  }

  function toggleDim(itemId) {
    const item = findTodayItem(itemId);
    if (!item) return;

    item.dimmed = !item.dimmed;
    saveState();

    const bubble = findCurrentBubbleById(itemId);
    if (bubble) {
      bubble.classList.toggle("is-dim", item.dimmed);
      bubble.setAttribute("aria-pressed", String(item.dimmed));
      bubble.setAttribute("aria-label", buildBubbleLabel(item));

      if (!motionReduced() && typeof bubble.animate === "function") {
        bubble.animate(
          [
            { transform: "scale(1)" },
            { transform: "scale(0.955)" },
            { transform: "scale(1)" },
          ],
          { duration: 190, easing: "ease-out" }
        );
      }
    }

    announce(
      item.dimmed ? `「${item.text}」变灰了` : `「${item.text}」恢复颜色了`
    );
  }

  function showToast(message, { actionLabel = "撤销", action = null, duration = 2600 } = {}) {
    window.clearTimeout(ui.toastTimer);
    window.clearTimeout(ui.toastHideTimer);

    els.toastMessage.textContent = message;
    els.toast.hidden = false;
    ui.toastAction = typeof action === "function" ? action : null;

    if (ui.toastAction) {
      els.toastAction.hidden = false;
      els.toastAction.textContent = actionLabel;
    } else {
      els.toastAction.hidden = true;
    }

    window.requestAnimationFrame(() => {
      els.toast.classList.add("is-visible");
    });

    ui.toastTimer = window.setTimeout(() => hideToast(), duration);
  }

  function hideToast() {
    window.clearTimeout(ui.toastTimer);
    window.clearTimeout(ui.toastHideTimer);
    els.toast.classList.remove("is-visible");
    ui.toastHideTimer = window.setTimeout(() => {
      els.toast.hidden = true;
      els.toastAction.hidden = true;
      ui.toastAction = null;
    }, 260);
  }

  function handleToastAction() {
    const action = ui.toastAction;
    hideToast();
    if (action) action();
  }

  /* =========================================================
     点击 / 双击 / 长按手势
     ========================================================= */

  function startPress(event, bubble, row, itemId) {
    if (!ui.ready || ui.drag || ui.press) return;
    if (!event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    if (ui.pendingTap && ui.pendingTap.itemId !== itemId) {
      flushPendingTap();
    }

    const press = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      itemId,
      bubble,
      row,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      startTime: performance.now(),
      moved: false,
      longPressed: false,
      timer: 0,
    };

    press.timer = window.setTimeout(() => {
      if (ui.press !== press || press.moved) return;
      beginDrag(press);
    }, LONG_PRESS_DELAY);

    ui.press = press;
  }

  function onPointerMove(event) {
    const press = ui.press;
    if (!press || event.pointerId !== press.pointerId) return;

    press.lastX = event.clientX;
    press.lastY = event.clientY;

    if (ui.drag) {
      if (event.cancelable) event.preventDefault();
      updateDragPointer(event.clientX, event.clientY);
      return;
    }

    if (press.moved) return;

    const distance = Math.hypot(
      event.clientX - press.startX,
      event.clientY - press.startY
    );
    if (distance > MOVE_TOLERANCE) {
      press.moved = true;
      window.clearTimeout(press.timer);
      press.timer = 0;
    }
  }

  function onPointerUp(event) {
    const press = ui.press;
    if (!press || event.pointerId !== press.pointerId) return;

    window.clearTimeout(press.timer);
    press.timer = 0;

    if (ui.drag) {
      finishDrag();
      ui.press = null;
      return;
    }

    const duration = performance.now() - press.startTime;
    const shouldTap =
      !press.moved &&
      !press.longPressed &&
      duration < LONG_PRESS_DELAY + 90;

    ui.press = null;

    if (shouldTap) {
      handleBubbleTap(press.itemId, press.bubble);
    }
  }

  function onPointerCancel(event) {
    const press = ui.press;
    if (!press || event.pointerId !== press.pointerId) {
      if (ui.drag) finishDrag();
      return;
    }

    window.clearTimeout(press.timer);
    press.timer = 0;
    ui.press = null;

    if (ui.drag) finishDrag();
  }

  function handleBubbleTap(itemId, bubble) {
    if (ui.pendingTap && ui.pendingTap.itemId === itemId) {
      window.clearTimeout(ui.pendingTap.timer);
      ui.pendingTap = null;
      openTodaySheet(itemId, bubble);
      return;
    }

    if (ui.pendingTap) flushPendingTap();

    const timer = window.setTimeout(() => {
      if (!ui.pendingTap || ui.pendingTap.timer !== timer) return;
      ui.pendingTap = null;
      toggleDim(itemId);
    }, TAP_WINDOW);

    ui.pendingTap = { itemId, timer };
  }

  function flushPendingTap() {
    if (!ui.pendingTap) return;
    const { itemId, timer } = ui.pendingTap;
    window.clearTimeout(timer);
    ui.pendingTap = null;
    toggleDim(itemId);
  }

  function cancelPendingTap() {
    if (!ui.pendingTap) return;
    window.clearTimeout(ui.pendingTap.timer);
    ui.pendingTap = null;
  }

  function blockTouchMove(event) {
    if (ui.drag && event.cancelable) {
      event.preventDefault();
    }
  }

  /* =========================================================
     拖动排序
     ========================================================= */

  function beginDrag(press) {
    if (ui.press !== press || press.moved || ui.drag) return;

    if (ui.pendingTap) {
      if (ui.pendingTap.itemId === press.itemId) {
        cancelPendingTap();
      } else {
        flushPendingTap();
      }
    }

    press.longPressed = true;

    const rect = press.bubble.getBoundingClientRect();
    const ghost = press.bubble.cloneNode(true);
    ghost.classList.add("bubble--ghost");
    ghost.removeAttribute("data-item-id");
    ghost.removeAttribute("aria-pressed");
    ghost.setAttribute("aria-hidden", "true");
    ghost.tabIndex = -1;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    document.body.appendChild(ghost);

    press.row.classList.add("is-drag-origin");
    press.bubble.setAttribute("aria-grabbed", "true");

    ui.drag = {
      press,
      ghost,
      row: press.row,
      list: els.bubbleList,
      scroll: els.todayScroll,
      baseRect: rect,
      startX: press.lastX,
      startY: press.lastY,
      currentX: press.lastX,
      currentY: press.lastY,
      startOrder: state.today.items.map((item) => item.id),
      raf: 0,
    };

    dragHintShow();
    document.documentElement.classList.add("is-dragging");
    document.body.classList.add("is-dragging");

    try {
      press.bubble.setPointerCapture(press.pointerId);
    } catch (_error) {
      /* 部分浏览器不支持指针捕获，window 监听仍可工作 */
    }

    vibrate(12);
    updateDragPointer(press.lastX, press.lastY);
    startAutoScrollLoop();
  }

  function updateDragPointer(x, y) {
    const drag = ui.drag;
    if (!drag) return;

    drag.currentX = x;
    drag.currentY = y;

    const offsetX = x - drag.startX;
    const offsetY = y - drag.startY;
    drag.ghost.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(1.035) rotate(-0.35deg)`;

    const ghostCenterX =
      drag.baseRect.left + offsetX + drag.baseRect.width / 2;
    const ghostCenterY =
      drag.baseRect.top + offsetY + drag.baseRect.height / 2;
    reorderForPoint(ghostCenterX, ghostCenterY);
  }

  function reorderForPoint(centerX, centerY) {
    const drag = ui.drag;
    if (!drag) return;

    const row = drag.row;
    const children = Array.from(drag.list.children);
    const others = children.filter((child) => child !== row);
    let before = null;

    // 按阅读顺序寻找第一个“应排在泡泡之后”的位置：
    // 先把指针Y和每一行比较；落在同一行时再比较X。
    for (const other of others) {
      const rect = other.getBoundingClientRect();
      if (centerY < rect.top) {
        before = other;
        break;
      }
      if (centerY <= rect.bottom) {
        if (centerX < rect.left + rect.width / 2) {
          before = other;
          break;
        }
      }
    }

    if (before === row.nextElementSibling) return;
    if (!before && drag.list.lastElementChild === row) return;

    for (const child of children) {
      child.getAnimations().forEach((animation) => animation.cancel());
    }

    const previous = new Map();
    for (const child of drag.list.children) {
      previous.set(child, child.getBoundingClientRect());
    }

    if (before) {
      drag.list.insertBefore(row, before);
    } else {
      drag.list.appendChild(row);
    }

    for (const child of drag.list.children) {
      if (child === row) continue;
      const first = previous.get(child);
      if (!first) continue;
      const last = child.getBoundingClientRect();
      const deltaX = first.left - last.left;
      const deltaY = first.top - last.top;
      if (
        !motionReduced() &&
        (Math.abs(deltaX) > 0.5 || Math.abs(deltaY) > 0.5)
      ) {
        child.animate(
          [
            { transform: `translate(${deltaX}px, ${deltaY}px)` },
            { transform: "translate(0px, 0px)" },
          ],
          {
            duration: 185,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          }
        );
      }
    }
  }

  function startAutoScrollLoop() {
    const tick = () => {
      const drag = ui.drag;
      if (!drag) return;

      const rect = drag.scroll.getBoundingClientRect();
      const edge = Math.min(84, rect.height * 0.22);
      const pointerY = drag.currentY;
      const maxScroll = drag.scroll.scrollHeight - drag.scroll.clientHeight;
      let delta = 0;

      if (pointerY < rect.top + edge && drag.scroll.scrollTop > 0) {
        delta = -Math.ceil(((rect.top + edge - pointerY) / edge) * 10);
      } else if (pointerY > rect.bottom - edge && drag.scroll.scrollTop < maxScroll) {
        delta = Math.ceil(((pointerY - (rect.bottom - edge)) / edge) * 10);
      }

      if (delta !== 0 && maxScroll > 0) {
        delta = Math.max(-12, Math.min(12, delta));
        drag.scroll.scrollTop += delta;
        const ghostCenterX =
          drag.baseRect.left + (drag.currentX - drag.startX) + drag.baseRect.width / 2;
        const ghostCenterY =
          drag.baseRect.top + (drag.currentY - drag.startY) + drag.baseRect.height / 2;
        reorderForPoint(ghostCenterX, ghostCenterY);
      }

      drag.raf = window.requestAnimationFrame(tick);
    };

    if (ui.drag) {
      ui.drag.raf = window.requestAnimationFrame(tick);
    }
  }

  function commitOrderFromDom() {
    const ids = Array.from(els.bubbleList.children).map((row) => row.dataset.id);
    const byId = new Map(state.today.items.map((item) => [item.id, item]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);

    if (ordered.length !== state.today.items.length) return false;

    const changed = ordered.some(
      (item, index) => item.id !== state.today.items[index].id
    );
    if (changed) {
      state.today.items = ordered;
      saveState();
    }
    return changed;
  }

  function finishDrag() {
    const drag = ui.drag;
    if (!drag) return;

    ui.drag = null;
    window.cancelAnimationFrame(drag.raf);
    window.clearTimeout(drag.press.timer);

    document.documentElement.classList.remove("is-dragging");
    document.body.classList.remove("is-dragging");
    dragHintHide();

    try {
      if (drag.press.bubble.hasPointerCapture(drag.press.pointerId)) {
        drag.press.bubble.releasePointerCapture(drag.press.pointerId);
      }
    } catch (_error) {
      /* 忽略释放指针捕获失败 */
    }

    drag.press.bubble.setAttribute("aria-grabbed", "false");
    drag.row.classList.remove("is-drag-origin");
    drag.row.classList.add("is-drop-settling");

    for (const child of drag.list.children) {
      child.getAnimations().forEach((animation) => animation.cancel());
    }

    const targetRect = drag.row.getBoundingClientRect();
    const changed = commitOrderFromDom();
    const targetTransform = `translate3d(${targetRect.left - drag.baseRect.left}px, ${
      targetRect.top - drag.baseRect.top
    }px, 0) scale(1) rotate(0deg)`;

    let settled = false;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      drag.ghost.remove();
      drag.row.classList.remove("is-drop-settling");
      if (changed) announce("泡泡顺序已更新");
    };

    if (motionReduced() || typeof drag.ghost.animate !== "function") {
      cleanup();
      return;
    }

    const animation = drag.ghost.animate(
      [
        {
          transform:
            drag.ghost.style.transform ||
            "translate3d(0px, 0px, 0) scale(1.035) rotate(-0.35deg)",
        },
        { transform: targetTransform },
      ],
      {
        duration: 210,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      }
    );

    animation.addEventListener("finish", cleanup, { once: true });
    animation.addEventListener("cancel", cleanup, { once: true });
    window.setTimeout(cleanup, 460);
  }

  function dragHintShow() {
    els.dragHint.hidden = false;
    window.requestAnimationFrame(() => {
      if (ui.drag) els.dragHint.classList.add("is-visible");
    });
  }

  function dragHintHide() {
    els.dragHint.classList.remove("is-visible");
    window.setTimeout(() => {
      if (!ui.drag) els.dragHint.hidden = true;
    }, 220);
  }

  function handleWindowBlur() {
    if (ui.press) {
      window.clearTimeout(ui.press.timer);
      ui.press.timer = 0;
      ui.press = null;
    }
    if (ui.drag) finishDrag();
  }

  /* =========================================================
     页面切换
     ========================================================= */

  function setPage(page) {
    if (page !== "today" && page !== "history") return;
    if (page === ui.page) return;

    if (ui.press) {
      window.clearTimeout(ui.press.timer);
      ui.press.timer = 0;
      ui.press = null;
    }
    if (ui.drag) finishDrag();
    if (ui.pendingTap) flushPendingTap();
    rolloverIfNeeded({ notify: true });

    ui.page = page;
    els.tabs.dataset.active = page;

    const isToday = page === "today";
    els.todayPage.hidden = !isToday;
    els.historyPage.hidden = isToday;
    els.tabToday.classList.toggle("is-active", isToday);
    els.tabHistory.classList.toggle("is-active", !isToday);
    els.tabToday.setAttribute("aria-selected", String(isToday));
    els.tabHistory.setAttribute("aria-selected", String(!isToday));
    els.tabToday.tabIndex = isToday ? 0 : -1;
    els.tabHistory.tabIndex = isToday ? -1 : 0;

    if (page === "history" && ui.historyDirty) {
      renderHistory();
    }
  }

  function handleTabKeys(event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextPage = ui.page === "today" ? "history" : "today";
    setPage(nextPage);
    (nextPage === "today" ? els.tabToday : els.tabHistory).focus();
  }

  /* =========================================================
     历史页
     ========================================================= */

  function buildHistoryRow(item, dateKey) {
    const row = makeElement("div", "history-row");
    const bubble = makeElement("button", "bubble history-bubble");
    bubble.type = "button";
    bubble.classList.add(`tone-${toneFor(item.id)}`);
    if (item.dimmed) bubble.classList.add("is-dim");

    const text = makeElement("span", "bubble-text", item.text);
    bubble.appendChild(text);

    if (item.detail.trim()) {
      bubble.classList.add("has-detail");
      bubble.appendChild(detailDot());
    }

    const labelParts = [item.text];
    if (item.dimmed) labelParts.push("已变灰");
    if (item.detail.trim()) labelParts.push("有补充详情");
    bubble.setAttribute("aria-label", `${labelParts.join("，")}。点击查看详情。`);
    bubble.addEventListener("click", () => {
      openReadonlySheet(item, dateKey, bubble);
    });

    row.appendChild(bubble);
    return row;
  }

  function buildHistoryDay(day, index) {
    const open = ui.openHistoryDate === day.date;
    const card = makeElement("article", "history-day");
    if (open) card.classList.add("is-open");

    const header = makeElement("button", "day-head");
    header.type = "button";
    header.setAttribute("aria-expanded", String(open));
    const bodyId = `day-body-${day.date}`;
    header.setAttribute("aria-controls", bodyId);

    const dateWrap = makeElement("span", "day-date");
    const strong = makeElement("strong", "", formatDateTitle(day.date));
    const week = makeElement("span", "day-week", relativeWeekday(day.date));
    dateWrap.append(strong, week);

    const side = makeElement("span", "day-side");
    const count = makeElement("span", "day-count", `${day.items.length} 个`);
    const chevron = makeElement("span", "chevron");
    chevron.setAttribute("aria-hidden", "true");
    chevron.appendChild(chevronIcon());
    side.append(count, chevron);
    header.append(dateWrap, side);

    const body = makeElement("div", "day-body");
    body.id = bodyId;
    body.inert = !open;
    body.setAttribute("aria-hidden", String(!open));
    const bodyInner = makeElement("div", "day-body-inner");
    const items = makeElement("div", "history-items");

    for (const item of day.items) {
      items.appendChild(buildHistoryRow(item, day.date));
    }

    bodyInner.appendChild(items);
    body.appendChild(bodyInner);

    header.addEventListener("click", () => {
      const isOpen = card.classList.contains("is-open");

      for (const otherCard of els.historyList.querySelectorAll(".history-day.is-open")) {
        if (otherCard === card) continue;
        otherCard.classList.remove("is-open");
        const otherHeader = $(".day-head", otherCard);
        const otherBody = $(".day-body", otherCard);
        if (otherHeader) otherHeader.setAttribute("aria-expanded", "false");
        if (otherBody) {
          otherBody.inert = true;
          otherBody.setAttribute("aria-hidden", "true");
        }
      }

      card.classList.toggle("is-open", !isOpen);
      header.setAttribute("aria-expanded", String(!isOpen));
      body.inert = isOpen;
      body.setAttribute("aria-hidden", String(isOpen));
      ui.openHistoryDate = !isOpen ? day.date : null;
    });

    card.append(header, body);
    // 保留 index 参数以便以后做错落效果时不改变结构
    card.dataset.index = String(index);
    return card;
  }

  function renderHistory() {
    if (state.history.length > 0) {
      const openStillExists = state.history.some(
        (day) => day.date === ui.openHistoryDate
      );
      if (!openStillExists) {
        ui.openHistoryDate = state.history[0].date;
      }
    } else {
      ui.openHistoryDate = null;
    }

    const fragment = document.createDocumentFragment();
    state.history.forEach((day, index) => {
      fragment.appendChild(buildHistoryDay(day, index));
    });
    els.historyList.replaceChildren(fragment);
    els.historyEmpty.hidden = state.history.length > 0;
    updateHistoryMeta();
    ui.historyDirty = false;
  }

  /* =========================================================
     详情弹层
     ========================================================= */

  function openTodaySheet(itemId, trigger) {
    const item = findTodayItem(itemId);
    if (!item) return;
    openSheet({
      mode: "edit",
      item,
      dateKey: state.today.date,
      source: "today",
      trigger,
    });
  }

  function openReadonlySheet(item, dateKey, trigger) {
    openSheet({
      mode: "read",
      item,
      dateKey,
      source: "history",
      trigger,
    });
  }

  function openSheet({ mode, item, dateKey, source, trigger }) {
    if (ui.sheet) {
      closeSheet({ commit: true, immediate: true, restoreFocus: false });
    }

    const sheet = {
      mode,
      itemId: item.id,
      source,
      dateKey,
      trigger: trigger || null,
      startValue: item.detail,
      openedAt: performance.now(),
      closing: false,
    };
    ui.sheet = sheet;

    hideToast();
    resetDeleteConfirm();
    els.sheetLayer.classList.remove("is-closing");
    els.sheetLayer.classList.toggle("is-readonly", mode !== "edit");
    els.sheetLayer.hidden = false;
    els.app.inert = true;
    document.body.classList.add("sheet-open");
    detailSheetScrollReset();

    els.sheetPreviewText.textContent = item.text;
    els.sheetPreviewMeta.textContent =
      mode === "edit"
        ? "双击的泡泡 · 今天"
        : `${formatDateTitle(dateKey)} · ${weekdayOf(dateKey)}`;

    els.sheetEyebrow.textContent =
      mode === "edit" ? "今天 · 补充详情" : "以前的日子 · 泡泡详情";
    els.sheetTitle.textContent = mode === "edit" ? "这件事的细节" : "泡泡详情";

    const isEdit = mode === "edit";
    els.detailField.hidden = !isEdit;
    els.detailReadonly.hidden = isEdit;
    els.deleteItem.hidden = !isEdit;
    els.sheetPrimary.textContent = isEdit ? "保存" : "知道了";

    if (isEdit) {
      els.detailInput.value = item.detail;
      updateDetailCount();
    } else {
      const hasDetail = Boolean(item.detail.trim());
      els.detailReadonly.classList.toggle("is-empty", !hasDetail);
      els.detailReadonlyText.textContent = hasDetail
        ? item.detail
        : "这个泡泡没有留下补充详情。";
    }

    window.requestAnimationFrame(() => {
      if (!ui.sheet || ui.sheet !== sheet || sheet.closing) return;
      els.sheetLayer.classList.add("is-open");

      window.setTimeout(() => {
        if (!ui.sheet || ui.sheet !== sheet || sheet.closing) return;
        if (isEdit) {
          els.detailInput.focus({ preventScroll: true });
          const end = els.detailInput.value.length;
          try {
            els.detailInput.setSelectionRange(end, end);
          } catch (_error) {
            /* 忽略不支持选区的环境 */
          }
        } else {
          els.sheetClose.focus({ preventScroll: true });
        }
      }, motionReduced() ? 0 : 220);
    });
  }

  // 单独的小工具，避免在 openSheet 中直接访问被隐藏元素的滚动属性时出错
  function detailSheetScrollReset() {
    const sheetElement = $(".detail-sheet", els.sheetLayer);
    if (sheetElement) sheetElement.scrollTop = 0;
  }

  function updateDetailCount() {
    els.detailCount.textContent = `${els.detailInput.value.length} / ${MAX_DETAIL}`;
  }

  function handleBackdropClick() {
    const sheet = ui.sheet;
    if (!sheet || sheet.closing) return;
    // 双击打开弹层时，第二下触摸后浏览器还会补发一次 click。
    // 点击落点此时可能刚好被背景接管，短暂忽略背景点击以免弹层刚开就关。
    if (performance.now() - sheet.openedAt < 420) return;
    closeSheet({ commit: true });
  }

  function closeSheet({
    commit = true,
    notify = false,
    immediate = false,
    restoreFocus = true,
  } = {}) {
    const sheet = ui.sheet;
    if (!sheet || sheet.closing) return;

    let changed = false;

    if (commit && sheet.mode === "edit") {
      const item = findTodayItem(sheet.itemId);
      if (item) {
        const nextDetail = els.detailInput.value.trim().slice(0, MAX_DETAIL);
        if (nextDetail !== item.detail) {
          item.detail = nextDetail;
          changed = true;
          saveState();
          updateBubbleDetail(item);
        }
      }
    }

    sheet.closing = true;
    els.sheetLayer.classList.remove("is-open");
    els.sheetLayer.classList.add("is-closing");
    document.body.classList.remove("sheet-open");

    window.clearTimeout(ui.sheetCloseTimer);

    const finish = () => {
      if (ui.sheet !== sheet) return;
      els.sheetLayer.hidden = true;
      els.sheetLayer.classList.remove("is-open", "is-closing");
      els.app.inert = false;
      ui.sheet = null;
      resetDeleteConfirm();
      if (restoreFocus && sheet.trigger && document.contains(sheet.trigger)) {
        sheet.trigger.focus({ preventScroll: true });
      }
      if (changed && notify) {
        showToast("详情已保存");
      }
    };

    if (immediate || motionReduced()) {
      finish();
    } else {
      ui.sheetCloseTimer = window.setTimeout(finish, 350);
    }
  }

  function triggerDeleteConfirmation() {
    if (!ui.sheet || ui.sheet.mode !== "edit") return;

    if (!els.deleteItem.classList.contains("is-confirming")) {
      els.deleteItem.classList.add("is-confirming");
      els.deleteItem.textContent = "再点一次确认";
      window.clearTimeout(ui.deleteTimer);
      ui.deleteTimer = window.setTimeout(resetDeleteConfirm, 3200);
      return;
    }

    const itemId = ui.sheet.itemId;
    const dateKey = ui.sheet.dateKey;
    deleteTodayItem(itemId, dateKey);
  }

  function resetDeleteConfirm() {
    window.clearTimeout(ui.deleteTimer);
    els.deleteItem.classList.remove("is-confirming");
    els.deleteItem.textContent = "删除这件事";
  }

  function deleteTodayItem(itemId, dateKey) {
    const index = state.today.items.findIndex((item) => item.id === itemId);
    if (index < 0) {
      closeSheet({ commit: false });
      return;
    }

    const [removed] = state.today.items.splice(index, 1);
    saveState();
    closeSheet({ commit: false, restoreFocus: false });
    renderToday();

    const deletion = {
      item: removed,
      index,
      dateKey: dateKey || state.today.date,
    };

    window.setTimeout(() => {
      showToast(`已删除「${shortText(removed.text)}」`, {
        actionLabel: "撤销",
        duration: 6000,
        action: () => restoreDeletedItem(deletion),
      });
    }, 300);

    announce(`已删除：${removed.text}`);
  }

  function restoreDeletedItem(deletion) {
    let day = null;
    if (state.today.date === deletion.dateKey) {
      day = state.today;
    } else {
      day = state.history.find((entry) => entry.date === deletion.dateKey) || null;
    }

    if (!day) {
      showToast("这条记录已经找不回来了。", { duration: 2600 });
      return;
    }

    const insertAt = Math.min(deletion.index, day.items.length);
    day.items.splice(insertAt, 0, deletion.item);
    saveState();
    renderToday();
    renderHistory();
    showToast(`已找回「${shortText(deletion.item.text)}」`, { duration: 2200 });
    announce(`已找回：${deletion.item.text}`);
  }

  function handleSheetKeydown(event) {
    if (!ui.sheet) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeSheet({ commit: true });
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = Array.from(
      els.sheetLayer.querySelectorAll(
        'button:not([hidden]):not(:disabled), textarea:not([hidden]):not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => element.offsetParent !== null);

    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* =========================================================
     跨天归档
     ========================================================= */

  function rolloverIfNeeded({ notify = false } = {}) {
    const currentKey = todayKey();
    if (state.today.date === currentKey) return false;

    cancelPendingTap();

    if (ui.press) {
      window.clearTimeout(ui.press.timer);
      ui.press.timer = 0;
      ui.press = null;
    }

    if (ui.drag) finishDrag();

    if (ui.sheet) {
      closeSheet({
        commit: true,
        immediate: true,
        restoreFocus: false,
      });
    }

    const archived = state.today.items.length > 0;
    if (archived) {
      const archivedDay = {
        date: state.today.date,
        items: state.today.items,
      };
      state.history = state.history.filter((day) => day.date !== archivedDay.date);
      state.history.push(archivedDay);
      state.history.sort((left, right) => right.date.localeCompare(left.date));
      ui.historyDirty = true;
    }

    state.today = { date: currentKey, items: [] };
    saveState();
    updateDateDisplays();
    renderToday();
    renderHistory();
    syncChrome();

    if (notify && archived) {
      showToast("新的一天，昨天的泡泡已收进历史。", { duration: 3600 });
    }
    return archived;
  }

  /* =========================================================
     事件绑定与初始化
     ========================================================= */

  function bindEvents() {
    els.addForm.addEventListener("submit", (event) => {
      event.preventDefault();
      addFromInput();
    });

    els.itemInput.addEventListener("input", () => {
      if (els.addForm.classList.contains("is-shaking")) {
        els.addForm.classList.remove("is-shaking");
      }
    });

    els.emptyCta.addEventListener("click", () => {
      els.itemInput.focus({ preventScroll: true });
    });

    els.tabToday.addEventListener("click", () => setPage("today"));
    els.tabHistory.addEventListener("click", () => setPage("history"));
    els.tabs.addEventListener("keydown", handleTabKeys);

    els.sheetClose.addEventListener("click", () => closeSheet({ commit: true }));
    els.sheetBackdrop.addEventListener("click", handleBackdropClick);
    els.sheetPrimary.addEventListener("click", () => {
      if (!ui.sheet) return;
      if (ui.sheet.mode === "edit") {
        closeSheet({ commit: true, notify: true });
      } else {
        closeSheet({ commit: false });
      }
    });
    els.deleteItem.addEventListener("click", triggerDeleteConfirmation);
    els.detailInput.addEventListener("input", updateDetailCount);
    els.toastAction.addEventListener("click", handleToastAction);

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("touchmove", blockTouchMove, { passive: false });
    document.addEventListener("keydown", handleSheetKeydown);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("resize", () => {
      if (ui.press) {
        window.clearTimeout(ui.press.timer);
        ui.press.timer = 0;
        ui.press = null;
      }
      if (ui.drag) finishDrag();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        rolloverIfNeeded({ notify: true });
      }
    });

    window.setInterval(() => {
      if (document.visibilityState === "visible") {
        rolloverIfNeeded({ notify: true });
      }
    }, ROLLOVER_CHECK_INTERVAL);
  }

  function init() {
    updateDateDisplays();
    const archivedOnLoad = rolloverIfNeeded({ notify: false });

    renderToday();
    renderHistory();
    syncChrome();
    bindEvents();

    els.tabs.dataset.active = "today";
    els.todayPage.hidden = false;
    els.historyPage.hidden = true;

    ui.ready = true;

    if (archivedOnLoad) {
      window.setTimeout(() => {
        showToast("新的一天，昨天的泡泡已收进历史。", { duration: 3600 });
      }, 700);
    }
  }

  init();
})();
