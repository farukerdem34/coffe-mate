import { createFigureScene, USER_STATUSES } from "./figures.js";
import { playVideo, seekTo, togglePlayback } from "./music.js";

(() => {
  "use strict";

  const TOKEN_STORAGE_KEY = "async_break_token";
  const POLL_INTERVAL_MS = 15000;
  const MATCH_BANNER_MS = 6000;

  // Mirror of USER_STATUSES on the Worker; chip = first person, label = third person.
  const STATUS_META = {
    working: { emoji: "💻", label: "Çalışıyor", chip: "Çalışıyorum" },
    eating: { emoji: "🍽️", label: "Yemek yiyor", chip: "Yemek yiyorum" },
    sleeping: { emoji: "😴", label: "Uyuyor", chip: "Uyuyorum" },
    reading: { emoji: "📖", label: "Kitap okuyor", chip: "Kitap okuyorum" },
    coffee: { emoji: "☕", label: "Kahve molasında", chip: "Kahvedeyim" },
    shopping: { emoji: "🛒", label: "Markette alışveriş yapıyor", chip: "Markette" },
    gym: { emoji: "🏋️", label: "GYM'de ağırlık çalışıyor", chip: "GYM" },
    tennis: { emoji: "🎾", label: "Tenis oynuyor", chip: "Tenis" },
    gaming: { emoji: "🎮", label: "Oyun oynuyor", chip: "Oyun" },
    metrobus: { emoji: "🚌", label: "Metrobüste", chip: "Metrobüsteyim" },
  };

  // self-check: UI labels must cover every status the Worker and figures know
  for (const status of USER_STATUSES) {
    if (!STATUS_META[status]) {
      console.error(`app: missing label for status ${status}`);
    }
  }

  const timeFormatter = new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  // DOM elements
  const lockView = document.getElementById("lock-view");
  const mainView = document.getElementById("main-view");
  const lockError = document.getElementById("lock-error");
  const tokenForm = document.getElementById("token-form");
  const tokenInput = document.getElementById("token-input");
  const tokenSubmit = document.getElementById("token-submit");

  const meNameEl = document.getElementById("me-name");
  const syncDotEl = document.getElementById("sync-dot");
  const logoutBtn = document.getElementById("logout-btn");
  const matchBanner = document.getElementById("match-banner");
  const errorBanner = document.getElementById("error-banner");

  const partnerCard = document.getElementById("partner-card");
  const partnerNameEl = document.getElementById("partner-name");
  const partnerPillTextEl = document.getElementById("partner-pill-text");
  const partnerStatusEl = document.getElementById("partner-status");
  const statusPickerEl = document.getElementById("status-picker");
  const figureCanvasEl = document.getElementById("figure-canvas");
  const figureTagAEl = document.getElementById("figure-tag-a");
  const figureTagBEl = document.getElementById("figure-tag-b");
  const bubbleAE = document.getElementById("bubble-a");
  const bubbleBE = document.getElementById("bubble-b");
  const messageForm = document.getElementById("message-form");
  const messageInput = document.getElementById("message-input");
  const messageSubmit = document.getElementById("message-submit");
  const musicNameMeEl = document.getElementById("music-name-me");
  const musicNamePartnerEl = document.getElementById("music-name-partner");
  const musicInput = document.getElementById("music-input");
  const musicSaveEl = document.getElementById("music-save");
  const musicPlayMeEl = document.getElementById("music-play-me");
  const musicPlayPartnerEl = document.getElementById("music-play-partner");
  const musicTrackPartnerEl = document.getElementById("music-track-partner");
  const ytPlayerWrapEl = document.getElementById("yt-player-wrap");
  const ytPlayerEl = document.getElementById("yt-player");
  const mp3TitleEl = document.getElementById("mp3-title");
  const mp3TimeEl = document.getElementById("mp3-time");
  const mp3SeekEl = document.getElementById("mp3-seek");
  const mp3ToggleEl = document.getElementById("mp3-toggle");
  const mp3IconPlayEl = document.getElementById("mp3-icon-play");
  const mp3IconPauseEl = document.getElementById("mp3-icon-pause");

  const actionBtn = document.getElementById("action-btn");
  const actionLabelEl = document.getElementById("action-label");
  const actionSublabelEl = document.getElementById("action-sublabel");
  const lastMatchEl = document.getElementById("last-match");

  // App state
  let currentState = null;
  let pollTimerId = null;
  let matchBannerTimerId = null;
  let isFetchingStatus = false;
  let isToggling = false;
  let isSettingStatus = false;
  let figures = null;

  // WebSocket live sync (push channel; polling is the fallback while down)
  let ws = null;
  let wsAuthenticated = false;
  let wsRetryDelay = 1000;
  let wsRetryTimer = null;

  function getStoredToken() {
    try {
      const value = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      return value ? value.trim() : "";
    } catch {
      return "";
    }
  }

  function saveToken(token) {
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    } catch {
      // Ignore storage quota / private mode failures
    }
  }

  function clearToken() {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function bootstrapTokenFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const key = params.get("key");
    if (key && key.trim().length > 0) {
      saveToken(key.trim());
      window.history.replaceState({}, "", "/");
    }
  }

  function formatTime(timestamp) {
    if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) {
      return "";
    }
    return timeFormatter.format(new Date(timestamp));
  }

  // Computes natural Turkish ablative suffix ('dan/'den/'tan/'ten) for HH:MM.
  function formatTurkishSince(hhmm) {
    if (!hhmm) return "Molaya hazır";

    const parts = hhmm.split(":");
    const hour = Number.parseInt(parts[0], 10);
    const minute = Number.parseInt(parts[1], 10);

    // If minute is 00, suffix follows the hour; otherwise the minute.
    const num = minute === 0 ? hour : minute;
    let suffix = "'ten";

    if (!Number.isNaN(num)) {
      const lastDigit = num % 10;
      if (lastDigit === 0) {
        // 00 (sıfır), 10 (on), 30 (otuz) -> 'dan; 20 (yirmi), 50 (elli) -> 'den; 40 (kırk) -> 'tan
        // Note: 00 as hour -> "00'dan", 14:00 -> "on dört" -> 'ten
        if (minute === 0 && hour === 0) {
          suffix = "'dan";
        } else if (num === 10 || num === 30) {
          suffix = "'dan";
        } else if (num === 20 || num === 50) {
          suffix = "'den";
        } else if (num === 40) {
          suffix = "'tan";
        } else {
          suffix = "'ten";
        }
      } else if (lastDigit === 3 || lastDigit === 4 || lastDigit === 5) {
        // üç, dört, beş -> 'ten
        suffix = "'ten";
      } else if (lastDigit === 6 || lastDigit === 9) {
        // altı, dokuz -> 'dan
        suffix = "'dan";
      } else {
        // bir, iki, yedi, sekiz -> 'den
        suffix = "'den";
      }
    }

    return `${hhmm}${suffix} beri molaya hazır`;
  }

  function showLockView(errorMessage) {
    stopPolling();
    closeWebSocket();
    currentState = null;
    mainView.hidden = true;
    lockView.hidden = false;

    if (errorMessage) {
      lockError.textContent = errorMessage;
      lockError.hidden = false;
    } else {
      lockError.textContent = "";
      lockError.hidden = true;
    }
  }

  function showMainView() {
    lockView.hidden = true;
    mainView.hidden = false;
  }

  function setErrorBanner(message) {
    if (message) {
      errorBanner.textContent = message;
      errorBanner.hidden = false;
    } else {
      errorBanner.textContent = "";
      errorBanner.hidden = true;
    }
  }

  function showMatchBanner() {
    if (matchBannerTimerId !== null) {
      window.clearTimeout(matchBannerTimerId);
    }
    matchBanner.hidden = false;
    matchBannerTimerId = window.setTimeout(() => {
      matchBanner.hidden = true;
      matchBannerTimerId = null;
    }, MATCH_BANNER_MS);
  }

  function renderState(state) {
    currentState = state;
    const { me, partner, lastMatchAt } = state;

    updateStatusPicker(me && me.status ? me.status : "working");
    meNameEl.textContent = me && me.name ? me.name : "Ben";
    partnerNameEl.textContent = partner && partner.name ? partner.name : "Partner";

    if (figures && me && partner) {
      figures.setMyUser?.(me.id);
      figures.setStatus(me.id, me.status);
      figures.setStatus(partner.id, partner.status);
      figures.setReady(me.id, me.ready);
      figures.setReady(partner.id, partner.ready);
      const nameOf = (id) => (me.id === id ? me.name : partner.name);
      const statusOf = (id) => (me.id === id ? me.status : partner.status);
      for (const [el, id] of [
        [figureTagAEl, "userA"],
        [figureTagBEl, "userB"],
      ]) {
        const meta = STATUS_META[statusOf(id)] || STATUS_META.working;
        el.textContent = `${meta.emoji} ${nameOf(id) || "—"}`;
      }
    }

    // 3D speech bubbles above each figure; keep DOM bubbles hidden
    if (me && partner) {
      const messageOf = (id) => (me.id === id ? me.message : partner.message);
      if (figures?.setMessage) {
        figures.setMessage("userA", messageOf("userA") || "");
        figures.setMessage("userB", messageOf("userB") || "");
      }
      if (bubbleAE) bubbleAE.hidden = true;
      if (bubbleBE) bubbleBE.hidden = true;
      // Keep the composer in sync unless the user is typing in it
      if (document.activeElement !== messageInput) {
        messageInput.value = me.message || "";
      }

      // Music rows
      musicNameMeEl.textContent = me.name || "Ben";
      musicNamePartnerEl.textContent = partner.name || "Partner";
      musicPlayMeEl.hidden = !me.music;
      musicPlayPartnerEl.hidden = !partner.music;
      musicTrackPartnerEl.textContent = partner.music
        ? "Bir parça ekledi"
        : "Müzik eklemedi";
    }

    // Partner card
    if (partner && partner.ready) {
      const partnerTime = formatTime(partner.since);
      partnerCard.dataset.state = "ready";
      partnerPillTextEl.textContent = "Hazır";
      partnerStatusEl.textContent = partnerTime
        ? formatTurkishSince(partnerTime)
        : "Molaya hazır";
    } else {
      partnerCard.dataset.state = "idle";
      const meta = STATUS_META[partner.status] || STATUS_META.working;
      partnerPillTextEl.textContent = "Odakta";
      partnerStatusEl.textContent = `${meta.emoji} ${meta.label}`;
    }

    // Primary action button
    if (me && me.ready) {
      const myTime = formatTime(me.since);
      actionBtn.dataset.state = "armed";
      actionLabelEl.textContent = myTime
        ? `Bekliyorum (${myTime}) — İptal Et`
        : "Bekliyorum — İptal Et";
      actionSublabelEl.textContent = "Sessizce iptal etmek için dokun";
    } else if (partner && partner.ready) {
      actionBtn.dataset.state = "match";
      actionLabelEl.textContent = "Eşleş ve Molaya Çık";
      actionSublabelEl.textContent = "İkinize de mola bildirimi gönderilir";
    } else {
      actionBtn.dataset.state = "idle";
      actionLabelEl.textContent = "Molaya Hazırım";
      actionSublabelEl.textContent = "Karşı tarafa bildirim gitmez";
    }

    // Footer last match info
    if (lastMatchAt) {
      const matchTime = formatTime(lastMatchAt);
      lastMatchEl.textContent = matchTime
        ? `Son ortak mola: ${matchTime}`
        : "Henüz ortak mola yok";
    } else {
      lastMatchEl.textContent = "Henüz ortak mola yok";
    }
  }

  async function apiRequest(path, method, body) {
    const token = getStoredToken();
    if (!token) {
      const err = new Error("NO_TOKEN");
      err.status = 401;
      throw err;
    }

    const response = await fetch(path, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (response.status === 401) {
      const err = new Error("UNAUTHORIZED");
      err.status = 401;
      throw err;
    }

    if (!response.ok) {
      const err = new Error(`HTTP_${response.status}`);
      err.status = response.status;
      throw err;
    }

    return response.json();
  }

  function requestNotificationPermission() {
    if (!("Notification" in window)) return;
    if (Notification.permission === "default") {
      Notification.requestPermission().catch(() => {
        // Ignore permission prompt errors
      });
    }
  }

  function showMatchNotification(partnerName) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      return;
    }

    const title = "Mola Eşleşmesi! ☕";
    const body = partnerName
      ? `${partnerName} ile mola zamanı!`
      : "İkiniz de hazırsınız, mola zamanı!";
    const options = {
      body,
      tag: "coffe-mate-match",
      renotify: true,
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => registration.showNotification(title, options))
        .catch(() => {
          try {
            new Notification(title, options);
          } catch {
            // iOS Safari does not support the Notification constructor
          }
        });
    } else {
      try {
        new Notification(title, options);
      } catch {
        // iOS Safari does not support the Notification constructor
      }
    }
  }

  // Shared by HTTP fetches and WS pushes: renders and fires match effects
  // when lastMatchAt changed since the previous state.
  function applyState(data) {
    const previousLastMatchAt = currentState ? currentState.lastMatchAt : null;
    const hadPreviousState = currentState !== null;

    setErrorBanner("");
    syncDotEl.dataset.status = "online";
    showMainView();
    renderState(data);

    if (
      hadPreviousState &&
      typeof data.lastMatchAt === "number" &&
      data.lastMatchAt !== previousLastMatchAt
    ) {
      showMatchBanner();
      showMatchNotification(data.partner && data.partner.name);
      if (figures) figures.celebrate();
    }
  }

  async function fetchStatus({ fromAuthAttempt = false } = {}) {
    if (isFetchingStatus) return false;
    isFetchingStatus = true;
    syncDotEl.dataset.status = "syncing";

    try {
      const data = await apiRequest("/api/status", "GET");
      applyState(data);
      return true;
    } catch (err) {
      if (err && err.status === 401) {
        clearToken();
        showLockView(
          fromAuthAttempt
            ? "Yetkisiz Erişim — Girilen anahtar geçersiz."
            : "Yetkisiz Erişim — Erişim anahtarı doğrulanamadı."
        );
        return false;
      }

      syncDotEl.dataset.status = "offline";
      if (fromAuthAttempt) {
        showLockView("Bağlantı kurulamadı. Lütfen tekrar dene.");
      } else {
        setErrorBanner("Sunucuya ulaşılamadı. Bağlantı yenilendiğinde tekrar denenecek.");
      }
      return false;
    } finally {
      isFetchingStatus = false;
    }
  }

  async function handleToggle() {
    if (isToggling) return;
    // Must be called synchronously inside a user gesture for iOS Safari PWA.
    requestNotificationPermission();
    isToggling = true;
    actionBtn.disabled = true;
    setErrorBanner("");

    try {
      const data = await apiRequest("/api/toggle", "POST");
      syncDotEl.dataset.status = "online";
      renderState(data);

      if (data.action === "matched") {
        showMatchBanner();
        showMatchNotification(data.partner && data.partner.name);
        if (figures) figures.celebrate();
      }
    } catch (err) {
      if (err && err.status === 401) {
        clearToken();
        showLockView("Yetkisiz Erişim — Oturum doğrulanamadı.");
        return;
      }
      syncDotEl.dataset.status = "offline";
      setErrorBanner("İşlem tamamlanamadı. Lütfen tekrar dene.");
    } finally {
      isToggling = false;
      actionBtn.disabled = false;
    }
  }

  function buildStatusPicker() {
    for (const [id, meta] of Object.entries(STATUS_META)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "status-chip";
      btn.dataset.status = id;
      btn.setAttribute("aria-pressed", "false");
      btn.textContent = `${meta.emoji} ${meta.chip}`;
      btn.addEventListener("click", () => handleStatusChange(id));
      statusPickerEl.appendChild(btn);
    }
  }

  function updateStatusPicker(activeStatus) {
    for (const btn of statusPickerEl.querySelectorAll(".status-chip")) {
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset.status === activeStatus),
      );
    }
  }

  // Shared POST /api/status helper for status chips, speech bubble and music.
  async function postExtras(body, errorText) {
    setErrorBanner("");
    try {
      const data = await apiRequest("/api/status", "POST", body);
      syncDotEl.dataset.status = "online";
      applyState(data);
      return true;
    } catch (err) {
      if (err && err.status === 401) {
        clearToken();
        showLockView("Yetkisiz Erişim — Oturum doğrulanamadı.");
        return false;
      }
      syncDotEl.dataset.status = "offline";
      setErrorBanner(errorText);
      return false;
    }
  }

  async function handleStatusChange(status) {
    if (isSettingStatus) return;
    isSettingStatus = true;
    try {
      await postExtras({ status }, "Durum güncellenemedi. Lütfen tekrar dene.");
    } finally {
      isSettingStatus = false;
    }
  }

  function isMiyaCallMessage(text) {
    const normalized = String(text || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i")
      .replace(/[^a-z]/g, "");
    return /(pisipisi|psps)/.test(normalized);
  }

  function callMiya() {
    if (!figures) return;
    const started = figures.summonMiya(() => {
      document.body.classList.remove("earthquake");
    });
    if (started) {
      document.body.classList.add("earthquake");
    }
  }

  messageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSettingStatus) return;
    isSettingStatus = true;
    messageSubmit.disabled = true;
    const text = messageInput.value;
    try {
      const ok = await postExtras(
        { message: text },
        "Mesaj kaydedilemedi. Lütfen tekrar dene.",
      );
      if (ok) {
        messageInput.blur();
        if (isMiyaCallMessage(text)) {
          callMiya();
        }
      }
    } finally {
      isSettingStatus = false;
      messageSubmit.disabled = false;
    }
  });

  musicSaveEl.addEventListener("click", async () => {
    if (isSettingStatus) return;
    isSettingStatus = true;
    musicSaveEl.disabled = true;
    try {
      const ok = await postExtras(
        { music: musicInput.value.trim() },
        "Müzik kaydedilemedi. Geçerli bir YouTube bağlantısı olmalı.",
      );
      if (ok) musicInput.value = "";
    } finally {
      isSettingStatus = false;
      musicSaveEl.disabled = false;
    }
  });

  let isSeekingMusic = false;
  let lastTrackDuration = 0;

  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function updateMp3Buttons(isPlaying) {
    if (mp3IconPlayEl) mp3IconPlayEl.hidden = isPlaying;
    if (mp3IconPauseEl) mp3IconPauseEl.hidden = !isPlaying;
  }

  async function playMusicFor(who) {
    const user = currentState && currentState[who];
    if (!user || !user.music) return;
    ytPlayerWrapEl.hidden = false;
    if (mp3TitleEl) mp3TitleEl.textContent = "Müzik yükleniyor…";
    try {
      await playVideo(ytPlayerEl, user.music, {
        onStateChange: (isPlaying) => {
          figures?.setDancing?.(isPlaying);
          updateMp3Buttons(isPlaying);
        },
        onProgress: ({ title, currentTime, duration }) => {
          if (mp3TitleEl && title) {
            mp3TitleEl.textContent = title;
          }
          lastTrackDuration = duration;
          if (mp3TimeEl) {
            mp3TimeEl.textContent = `${formatDuration(currentTime)} / ${formatDuration(duration)}`;
          }
          if (mp3SeekEl && !isSeekingMusic) {
            mp3SeekEl.value =
              duration > 0 ? String(Math.round((currentTime / duration) * 100)) : "0";
          }
        },
      });
    } catch {
      figures?.setDancing?.(false);
      updateMp3Buttons(false);
      setErrorBanner("Müzik oynatılamadı. Bağlantını kontrol edip tekrar dene.");
    }
  }

  if (mp3ToggleEl) {
    mp3ToggleEl.addEventListener("click", () => togglePlayback());
  }

  if (mp3SeekEl) {
    mp3SeekEl.addEventListener("input", () => {
      isSeekingMusic = true;
    });
    mp3SeekEl.addEventListener("change", () => {
      isSeekingMusic = false;
      if (lastTrackDuration > 0) {
        const target = (Number(mp3SeekEl.value) / 100) * lastTrackDuration;
        seekTo(target);
      }
    });
  }

  musicPlayMeEl.addEventListener("click", () => playMusicFor("me"));
  musicPlayPartnerEl.addEventListener("click", () => playMusicFor("partner"));

  function startPolling() {
    stopPolling();
    if (document.visibilityState !== "visible") return;
    if (!getStoredToken()) return;

    pollTimerId = window.setInterval(() => {
      if (document.visibilityState === "visible" && !isToggling) {
        fetchStatus();
      }
    }, POLL_INTERVAL_MS);
  }

  function stopPolling() {
    if (pollTimerId !== null) {
      window.clearInterval(pollTimerId);
      pollTimerId = null;
    }
  }

  function closeWebSocket() {
    wsAuthenticated = false;
    if (wsRetryTimer !== null) {
      window.clearTimeout(wsRetryTimer);
      wsRetryTimer = null;
    }
    if (ws) {
      const socket = ws;
      ws = null;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // already closing
      }
    }
  }

  function connectWebSocket() {
    const token = getStoredToken();
    if (!token || ws || !("WebSocket" in window)) return;

    let socket;
    try {
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${proto}://${window.location.host}/ws`);
    } catch {
      scheduleWsReconnect();
      return;
    }
    ws = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "auth", token }));
    };

    socket.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || msg.type !== "state" || !msg.state) return;

      if (!wsAuthenticated) {
        wsAuthenticated = true;
        wsRetryDelay = 1000;
        stopPolling(); // pushes replace polling while connected
      }
      applyState(msg.state);
    };

    socket.onerror = () => {
      try {
        socket.close();
      } catch {
        // onclose handles cleanup
      }
    };

    socket.onclose = (event) => {
      if (ws !== socket) return;
      ws = null;
      wsAuthenticated = false;

      if (event.code === 1008) {
        // Server rejected the token: session is gone.
        clearToken();
        showLockView("Yetkisiz Erişim — Erişim anahtarı doğrulanamadı.");
        return;
      }
      scheduleWsReconnect();
    };
  }

  function scheduleWsReconnect() {
    if (!getStoredToken() || wsRetryTimer !== null) return;
    startPolling(); // keep data fresh while the socket is down
    const jitter = Math.random() * 500;
    wsRetryTimer = window.setTimeout(() => {
      wsRetryTimer = null;
      wsRetryDelay = Math.min(wsRetryDelay * 2, 30000);
      connectWebSocket();
    }, wsRetryDelay + jitter);
  }

  // Event listeners
  actionBtn.addEventListener("click", handleToggle);

  window.addEventListener("pointermove", (e) => {
    if (!figures?.setCursor || !window.innerWidth || !window.innerHeight) return;
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -((e.clientY / window.innerHeight) * 2 - 1);
    figures.setCursor(nx, ny);
  });

  tokenForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const raw = tokenInput.value.trim();
    if (!raw) {
      lockError.textContent = "Lütfen erişim anahtarını gir.";
      lockError.hidden = false;
      tokenInput.focus();
      return;
    }

    tokenSubmit.disabled = true;
    saveToken(raw);

    const ok = await fetchStatus({ fromAuthAttempt: true });
    tokenSubmit.disabled = false;

    if (ok) {
      tokenInput.value = "";
      requestNotificationPermission();
      connectWebSocket();
      startPolling();
    }
  });

  logoutBtn.addEventListener("click", () => {
    clearToken();
    tokenInput.value = "";
    showLockView("");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (getStoredToken()) {
        connectWebSocket();
        fetchStatus().then((ok) => {
          if (ok && !wsAuthenticated) startPolling();
        });
      }
    } else {
      stopPolling();
    }
  });

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal in unsupported / insecure contexts
      });
    }
  }

  // Init
  async function init() {
    bootstrapTokenFromUrl();
    registerServiceWorker();
    buildStatusPicker();

    try {
      figures = createFigureScene(figureCanvasEl);
    } catch {
      // shortcut: no WebGL context → page keeps working without the 3D stage
      figures = null;
    }

    if (!getStoredToken()) {
      showLockView("");
      return;
    }

    const ok = await fetchStatus();
    if (ok) {
      requestNotificationPermission();
      connectWebSocket();
      startPolling();
    }
  }

  init();
})();
