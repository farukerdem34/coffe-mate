import { createFigureScene, SEASONS, USER_STATUSES, WEATHERS } from "./figures.js";
import { playVideo, seekTo, stopPlayback, togglePlayback } from "./music.js";
import { createRadialWheel } from "./wheel.js";

(() => {
  "use strict";

  const TOKEN_STORAGE_KEY = "async_break_token";
  const POLL_INTERVAL_MS = 15000;
  const MATCH_BANNER_MS = 6000;
  const WS_CLOSE_UNAUTHORIZED = 4001;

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
    chess: { emoji: "♟️", label: "Satranç oynuyor", chip: "Satranç oynuyorum" },
  };

  // self-check: UI labels must cover every status the Worker and figures know
  for (const status of USER_STATUSES) {
    if (!STATUS_META[status]) {
      console.error(`app: missing label for status ${status}`);
    }
  }

  const SEASON_META = {
    spring: { emoji: "🌸", label: "İlkbahar" },
    summer: { emoji: "🌻", label: "Yaz" },
    autumn: { emoji: "🍂", label: "Sonbahar" },
    winter: { emoji: "❄️", label: "Kış" },
  };

  const WEATHER_META = {
    sunny: { emoji: "☀️", label: "Güneşli" },
    rainy: { emoji: "🌧️", label: "Yağmurlu" },
    snowy: { emoji: "🌨️", label: "Karlı" },
    windy: { emoji: "💨", label: "Rüzgarlı" },
    stormy: { emoji: "⛈️", label: "Fırtınalı" },
  };

  for (const season of SEASONS) {
    if (!SEASON_META[season]) {
      console.error(`app: missing label for season ${season}`);
    }
  }
  for (const weather of WEATHERS) {
    if (!WEATHER_META[weather]) {
      console.error(`app: missing label for weather ${weather}`);
    }
  }

  const timeFormatter = new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const dateTimeFormatter = new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const shortDateFormatter = new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "short",
  });

  const BADGE_META = {
    first_match: {
      emoji: "☕",
      title: "İlk Mola",
      desc: "İlk ortak molanızı verdiniz",
    },
    quick_sync: {
      emoji: "⚡",
      title: "Anında Eşleşme",
      desc: "Hazır olduktan sonraki 2 dk içinde eşleştiniz",
    },
    morning_brew: {
      emoji: "🌅",
      title: "Sabah Kahvesi",
      desc: "11:00 öncesi ortak mola",
    },
    night_owl: {
      emoji: "🌙",
      title: "Gece Kuşları",
      desc: "21:00 sonrası ortak mola",
    },
    music_break: {
      emoji: "🎵",
      title: "Müzikli Mola",
      desc: "Müzik ekliyken ortak mola verdiniz",
    },
    streak_5: {
      emoji: "🔥",
      title: "Tam Hafta",
      desc: "5 iş günü üst üste ortak mola",
    },
    weekly_goal: {
      emoji: "🎯",
      title: "Haftalık Ritim",
      desc: "Bir haftada 5 ortak mola hedefine ulaştınız",
    },
    ten_breaks: {
      emoji: "🏆",
      title: "10. Fincan",
      desc: "Toplam 10 ortak mola tamamladınız",
    },
  };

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
  const matchBannerTextEl = document.getElementById("match-banner-text");
  const errorBanner = document.getElementById("error-banner");

  const partnerCard = document.getElementById("partner-card");
  const partnerNameEl = document.getElementById("partner-name");
  const partnerPillTextEl = document.getElementById("partner-pill-text");
  const partnerStatusEl = document.getElementById("partner-status");
  const figureStageEl = document.getElementById("figure-stage");
  const radialWheelOverlayEl = document.getElementById("radial-wheel-overlay");
  const wheelTriggers = document.querySelectorAll(".wheel-trigger");
  const wtStatusEmojiEl = document.getElementById("wt-status-emoji");
  const wtStatusLabelEl = document.getElementById("wt-status-label");
  const wtSeasonEmojiEl = document.getElementById("wt-season-emoji");
  const wtSeasonLabelEl = document.getElementById("wt-season-label");
  const wtWeatherEmojiEl = document.getElementById("wt-weather-emoji");
  const wtWeatherLabelEl = document.getElementById("wt-weather-label");
  const figureCanvasEl = document.getElementById("figure-canvas");
  const figureTagAEl = document.getElementById("figure-tag-a");
  const figureTagBEl = document.getElementById("figure-tag-b");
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

  const gamifyOpenBtn = document.getElementById("gamify-open-btn");
  const gamifyBadgesBtn = document.getElementById("gamify-badges-btn");
  const gamifyLevelBadgeEl = document.getElementById("gamify-level-badge");
  const gamifyLevelTitleEl = document.getElementById("gamify-level-title");
  const gamifyStreakPillEl = document.getElementById("gamify-streak-pill");
  const gamifyStreakTextEl = document.getElementById("gamify-streak-text");
  const gamifyProgressBarEl = document.getElementById("gamify-progress-bar");
  const gamifyProgressFillEl = document.getElementById("gamify-progress-fill");
  const gamifyXpTextEl = document.getElementById("gamify-xp-text");
  const gamifyWeeklyDotsEl = document.getElementById("gamify-weekly-dots");
  const gamifyWeeklyLabelEl = document.getElementById("gamify-weekly-label");
  const gamifyFreezeBtn = document.getElementById("gamify-freeze-btn");
  const gamifyBadgesSummaryEl = document.getElementById("gamify-badges-summary");

  const gamifyModal = document.getElementById("gamify-modal");
  const gamifyModalBackdrop = document.getElementById("gamify-modal-backdrop");
  const gamifyModalClose = document.getElementById("gamify-modal-close");
  const gmLevelSubtitleEl = document.getElementById("gm-level-subtitle");
  const gmTotalEl = document.getElementById("gm-total");
  const gmStreakEl = document.getElementById("gm-streak");
  const gmBestEl = document.getElementById("gm-best");
  const gmFreezeBtn = document.getElementById("gm-freeze-btn");
  const gmBadgesGridEl = document.getElementById("gm-badges-grid");
  const gmHistoryListEl = document.getElementById("gm-history-list");

  // App state
  let currentState = null;
  let pollTimerId = null;
  let matchBannerTimerId = null;
  let isFetchingStatus = false;
  let isToggling = false;
  let isSavingMessage = false;
  let isSavingMusic = false;
  let isSettingAtmosphere = false;
  let isTogglingFreeze = false;
  let figures = null;
  let figuresInitialized = false;
  let radialWheel = null;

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
    stopPlayback();
    if (ytPlayerWrapEl) ytPlayerWrapEl.hidden = true;
    closeGamifyModal();
    radialWheel?.close();
    document.body.classList.remove("earthquake");
    if (figures) {
      figures.dispose();
      figures = null;
    }
    figuresInitialized = false;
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

  function ensureFigures() {
    if (figuresInitialized) return;
    figuresInitialized = true;
    try {
      figures = createFigureScene(figureCanvasEl);
    } catch {
      // shortcut: no WebGL context → page keeps working without the 3D stage
      figures = null;
    }
  }

  function showMainView() {
    lockView.hidden = true;
    mainView.hidden = false;
    ensureFigures();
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

  function showMatchBanner(customMessage) {
    if (matchBannerTimerId !== null) {
      window.clearTimeout(matchBannerTimerId);
    }
    if (matchBannerTextEl) {
      matchBannerTextEl.textContent =
        customMessage || "Mola vakti! Bildirim gönderildi.";
    }
    matchBanner.hidden = false;
    matchBannerTimerId = window.setTimeout(() => {
      matchBanner.hidden = true;
      matchBannerTimerId = null;
    }, MATCH_BANNER_MS);
  }

  function buildMatchBannerMessage(prevGamify, nextGamify) {
    if (!nextGamify) return "Mola vakti! Bildirim gönderildi.";
    const parts = ["Mola vakti!"];

    if (prevGamify) {
      const xpGain = nextGamify.xp - prevGamify.xp;
      if (xpGain > 0) {
        parts.push(`+${xpGain} XP`);
      }
      if (nextGamify.level > prevGamify.level) {
        parts.push(`Seviye ${nextGamify.level}: ${nextGamify.levelTitle}!`);
      } else {
        const prevUnlocked = new Set(
          (prevGamify.badges || [])
            .filter((b) => b.unlockedAt !== null)
            .map((b) => b.id),
        );
        const newlyUnlocked = (nextGamify.badges || []).find(
          (b) => b.unlockedAt !== null && !prevUnlocked.has(b.id),
        );
        if (newlyUnlocked && BADGE_META[newlyUnlocked.id]) {
          const meta = BADGE_META[newlyUnlocked.id];
          parts.push(`Yeni rozet: ${meta.emoji} ${meta.title}`);
        }
      }
    }

    return parts.length > 1
      ? parts.join(" · ")
      : "Mola vakti! Bildirim gönderildi.";
  }

  function renderGamification(g) {
    if (!g) return;

    gamifyLevelBadgeEl.textContent = `Lv ${g.level}`;
    gamifyLevelTitleEl.textContent = g.levelTitle;
    gamifyProgressBarEl.setAttribute("aria-valuenow", String(g.levelProgressPct));
    gamifyProgressFillEl.style.width = `${g.levelProgressPct}%`;
    gamifyXpTextEl.textContent =
      g.nextLevelXp !== null
        ? `${g.xp} / ${g.nextLevelXp} XP`
        : `${g.xp} XP · Ustalık seviyesi ✨`;

    if (g.streakPaused) {
      gamifyStreakPillEl.dataset.state = "paused";
      gamifyStreakTextEl.textContent = `❄️ Duraklatıldı (${g.currentStreak})`;
    } else if (g.currentStreak > 0) {
      gamifyStreakPillEl.dataset.state = "active";
      gamifyStreakTextEl.textContent = g.isWeekend
        ? `🔥 ${g.currentStreak} gün · Hafta sonu`
        : `🔥 ${g.currentStreak} gün`;
    } else {
      gamifyStreakPillEl.dataset.state = "idle";
      gamifyStreakTextEl.textContent = "🔥 0 gün";
    }

    // Weekly goal dots
    gamifyWeeklyDotsEl.textContent = "";
    const goal = Math.max(1, g.weeklyGoal || 5);
    for (let i = 0; i < goal; i += 1) {
      const dot = document.createElement("span");
      dot.className = "gamify-dot";
      dot.dataset.filled = String(i < g.weeklyCount);
      gamifyWeeklyDotsEl.appendChild(dot);
    }
    gamifyWeeklyLabelEl.textContent =
      g.weeklyCount >= goal
        ? "Haftalık hedef tamamlandı! ✨"
        : `${g.weeklyCount}/${goal} bu hafta`;

    // Freeze controls
    const paused = Boolean(g.streakPaused);
    gamifyFreezeBtn.setAttribute("aria-pressed", String(paused));
    gamifyFreezeBtn.textContent = paused ? "▶️ Devam Et" : "❄️ Duraklat";
    gmFreezeBtn.setAttribute("aria-pressed", String(paused));
    gmFreezeBtn.textContent = paused ? "▶️ Seriye Devam Et" : "❄️ Seriyi Duraklat";

    // Modal stats & badge summary
    const badges = Array.isArray(g.badges) ? g.badges : [];
    const unlockedCount = badges.filter((b) => b.unlockedAt !== null).length;
    gamifyBadgesSummaryEl.textContent = `Rozetler & Geçmiş · ${unlockedCount}/${badges.length}`;
    gmLevelSubtitleEl.textContent = `Lv ${g.level} · ${g.levelTitle} (${g.xp} XP)`;
    gmTotalEl.textContent = String(g.totalMatches);
    gmStreakEl.textContent = paused ? `${g.currentStreak} ❄️` : `${g.currentStreak}`;
    gmBestEl.textContent = String(g.bestStreak);

    // Badges grid
    gmBadgesGridEl.textContent = "";
    for (const badge of badges) {
      const meta = BADGE_META[badge.id];
      if (!meta) continue;
      const unlocked = badge.unlockedAt !== null;
      const card = document.createElement("div");
      card.className = "gm-badge";
      card.dataset.unlocked = String(unlocked);

      const icon = document.createElement("span");
      icon.className = "gm-badge-icon";
      icon.textContent = meta.emoji;
      icon.setAttribute("aria-hidden", "true");

      const copy = document.createElement("div");
      copy.className = "gm-badge-copy";

      const title = document.createElement("span");
      title.className = "gm-badge-title";
      title.textContent = meta.title;

      const desc = document.createElement("span");
      desc.className = "gm-badge-desc";
      desc.textContent = unlocked
        ? `${meta.desc} · ${shortDateFormatter.format(new Date(badge.unlockedAt))}`
        : meta.desc;

      copy.appendChild(title);
      copy.appendChild(desc);
      card.appendChild(icon);
      card.appendChild(copy);
      gmBadgesGridEl.appendChild(card);
    }

    // Recent match history
    const history = Array.isArray(g.history) ? g.history : [];
    gmHistoryListEl.textContent = "";
    if (history.length === 0) {
      const empty = document.createElement("li");
      empty.className = "gm-history-empty";
      empty.textContent = "Henüz kayıtlı ortak mola yok. İlk eşleşmede burada görünecek.";
      gmHistoryListEl.appendChild(empty);
    } else {
      for (const entry of history) {
        const li = document.createElement("li");
        li.className = "gm-history-item";

        const meta = document.createElement("span");
        meta.className = "gm-history-meta";
        const tags = [
          entry.quickSync ? "⚡" : "",
          entry.withMusic ? "🎵" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const formatted = dateTimeFormatter.format(new Date(entry.at));
        meta.textContent = tags ? `${formatted} · ${tags}` : formatted;

        const xp = document.createElement("span");
        xp.className = "gm-history-xp";
        xp.textContent = `+${entry.xpAwarded} XP`;

        li.appendChild(meta);
        li.appendChild(xp);
        gmHistoryListEl.appendChild(li);
      }
    }
  }

  function renderState(state) {
    currentState = state;
    const { me, partner, lastMatchAt } = state;

    const myStatus = me && me.status ? me.status : "working";
    updateStatusTrigger(myStatus);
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

    // 3D speech bubbles above each figure
    if (me && partner) {
      const messageOf = (id) => (me.id === id ? me.message : partner.message);
      if (figures?.setMessage) {
        figures.setMessage("userA", messageOf("userA") || "");
        figures.setMessage("userB", messageOf("userB") || "");
      }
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
    const prevActionState = actionBtn.dataset.state;
    let nextActionState = "idle";
    if (me && me.ready) {
      const myTime = formatTime(me.since);
      nextActionState = "armed";
      actionLabelEl.textContent = myTime
        ? `Bekliyorum (${myTime}) — İptal Et`
        : "Bekliyorum — İptal Et";
      actionSublabelEl.textContent = "Sessizce iptal etmek için dokun";
    } else if (partner && partner.ready) {
      nextActionState = "match";
      actionLabelEl.textContent = "Eşleş ve Molaya Çık";
      actionSublabelEl.textContent = "İkinize de mola bildirimi gönderilir";
    } else {
      nextActionState = "idle";
      actionLabelEl.textContent = "Molaya Hazırım";
      actionSublabelEl.textContent = "Karşı tarafa bildirim gitmez";
    }
    actionBtn.dataset.state = nextActionState;
    if (prevActionState && prevActionState !== nextActionState) {
      actionBtn.classList.remove("is-transitioning");
      void actionBtn.offsetWidth;
      actionBtn.classList.add("is-transitioning");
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

    renderGamification(state.gamification);
    renderAtmosphere(state.atmosphere);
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
    const previousGamification = currentState ? currentState.gamification : null;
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
      showMatchBanner(
        buildMatchBannerMessage(previousGamification, data.gamification),
      );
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
        showMainView();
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
      applyState(data);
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

  function updateStatusTrigger(activeStatus) {
    const meta = STATUS_META[activeStatus] || STATUS_META.working;
    if (wtStatusEmojiEl) wtStatusEmojiEl.textContent = meta.emoji;
    if (wtStatusLabelEl) wtStatusLabelEl.textContent = meta.chip;
    radialWheel?.updateValues({ status: activeStatus });
  }

  function initRadialWheel() {
    if (!radialWheelOverlayEl) return;

    radialWheel = createRadialWheel({
      overlayEl: radialWheelOverlayEl,
      categories: {
        status: {
          label: "Durum",
          icon: "🎭",
          items: USER_STATUSES.map((id) => ({
            id,
            emoji: STATUS_META[id].emoji,
            label: STATUS_META[id].chip,
          })),
        },
        season: {
          label: "Mevsim",
          icon: "🌿",
          items: SEASONS.map((id) => ({
            id,
            emoji: SEASON_META[id].emoji,
            label: SEASON_META[id].label,
          })),
        },
        weather: {
          label: "Hava",
          icon: "🌤️",
          items: WEATHERS.map((id) => ({
            id,
            emoji: WEATHER_META[id].emoji,
            label: WEATHER_META[id].label,
          })),
        },
      },
      onSelect(category, value) {
        if (category === "status") {
          handleStatusChange(value);
        } else if (category === "season") {
          handleAtmosphereChange({ season: value });
        } else if (category === "weather") {
          handleAtmosphereChange({ weather: value });
        }
      },
    });

    const getCurrentWheelValues = () => ({
      status: currentState?.me?.status || "working",
      season: currentState?.atmosphere?.season || "spring",
      weather: currentState?.atmosphere?.weather || "sunny",
    });

    for (const btn of wheelTriggers) {
      const cat = btn.dataset.wheelCategory;
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        try {
          btn.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore if pointer capture is unsupported or already released
        }
        radialWheel.open(cat, getCurrentWheelValues(), {
          hold: true,
          pointerType: e.pointerType,
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
        });
      });
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
      });
      // Keyboard accessibility (Enter / Space)
      btn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          radialWheel.open(cat, getCurrentWheelValues(), { hold: false });
        }
      });
    }
  }

  function renderAtmosphere(atmosphere) {
    if (!atmosphere) return;
    const { season, weather } = atmosphere;
    if (figureStageEl) {
      if (season) figureStageEl.dataset.season = season;
      if (weather) figureStageEl.dataset.weather = weather;
    }
    if (figures?.setAtmosphere) {
      figures.setAtmosphere(season, weather);
    }
    const seasonMeta = SEASON_META[season];
    if (seasonMeta) {
      if (wtSeasonEmojiEl) wtSeasonEmojiEl.textContent = seasonMeta.emoji;
      if (wtSeasonLabelEl) wtSeasonLabelEl.textContent = seasonMeta.label;
    }
    const weatherMeta = WEATHER_META[weather];
    if (weatherMeta) {
      if (wtWeatherEmojiEl) wtWeatherEmojiEl.textContent = weatherMeta.emoji;
      if (wtWeatherLabelEl) wtWeatherLabelEl.textContent = weatherMeta.label;
    }
    radialWheel?.updateValues({ season, weather });
  }

  async function handleAtmosphereChange(patch) {
    if (isSettingAtmosphere) return;
    const prev = currentState?.atmosphere;
    if (
      prev &&
      (patch.season === undefined || patch.season === prev.season) &&
      (patch.weather === undefined || patch.weather === prev.weather)
    ) {
      return;
    }

    // Optimistic preview so the 3D sky & particles respond immediately
    const optimistic = {
      season: patch.season ?? prev?.season ?? "spring",
      weather: patch.weather ?? prev?.weather ?? "sunny",
    };
    renderAtmosphere(optimistic);

    isSettingAtmosphere = true;
    setErrorBanner("");
    try {
      const data = await apiRequest("/api/atmosphere", "POST", patch);
      syncDotEl.dataset.status = "online";
      applyState(data);
    } catch (err) {
      if (prev) renderAtmosphere(prev);
      if (err && err.status === 401) {
        clearToken();
        showLockView("Yetkisiz Erişim — Oturum doğrulanamadı.");
        return;
      }
      syncDotEl.dataset.status = "offline";
      setErrorBanner("Hava durumu güncellenemedi. Lütfen tekrar dene.");
    } finally {
      isSettingAtmosphere = false;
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
    const ok = await postExtras(
      { status },
      "Durum güncellenemedi. Lütfen tekrar dene.",
    );
    if (!ok && currentState?.me?.status) {
      updateStatusTrigger(currentState.me.status);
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
    if (isSavingMessage) return;
    isSavingMessage = true;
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
      isSavingMessage = false;
      messageSubmit.disabled = false;
    }
  });

  musicSaveEl.addEventListener("click", async () => {
    if (isSavingMusic) return;
    isSavingMusic = true;
    musicSaveEl.disabled = true;
    try {
      const ok = await postExtras(
        { music: musicInput.value.trim() },
        "Müzik kaydedilemedi. Geçerli bir YouTube bağlantısı olmalı.",
      );
      if (ok) musicInput.value = "";
    } finally {
      isSavingMusic = false;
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

      if (event.code === WS_CLOSE_UNAUTHORIZED) {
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

  async function handleToggleFreeze() {
    if (isTogglingFreeze || !currentState || !currentState.gamification) return;
    isTogglingFreeze = true;
    gamifyFreezeBtn.disabled = true;
    gmFreezeBtn.disabled = true;
    setErrorBanner("");
    try {
      const nextPaused = !currentState.gamification.streakPaused;
      const data = await apiRequest("/api/gamification/freeze", "POST", {
        paused: nextPaused,
      });
      syncDotEl.dataset.status = "online";
      applyState(data);
    } catch (err) {
      if (err && err.status === 401) {
        clearToken();
        showLockView("Yetkisiz Erişim — Oturum doğrulanamadı.");
        return;
      }
      syncDotEl.dataset.status = "offline";
      setErrorBanner("Seri durumu güncellenemedi. Lütfen tekrar dene.");
    } finally {
      isTogglingFreeze = false;
      gamifyFreezeBtn.disabled = false;
      gmFreezeBtn.disabled = false;
    }
  }

  function openGamifyModal() {
    if (!gamifyModal) return;
    gamifyModal.hidden = false;
    gamifyModalClose?.focus();
  }

  function closeGamifyModal() {
    if (!gamifyModal || gamifyModal.hidden) return;
    gamifyModal.hidden = true;
  }

  // Event listeners
  actionBtn.addEventListener("click", handleToggle);
  gamifyFreezeBtn?.addEventListener("click", handleToggleFreeze);
  gmFreezeBtn?.addEventListener("click", handleToggleFreeze);
  gamifyOpenBtn?.addEventListener("click", openGamifyModal);
  gamifyBadgesBtn?.addEventListener("click", openGamifyModal);
  gamifyModalClose?.addEventListener("click", closeGamifyModal);
  gamifyModalBackdrop?.addEventListener("click", closeGamifyModal);

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeGamifyModal();
      return;
    }

    // Classic GTA 5 Tab key toggles the radial wheel when not typing in an input
    if (
      event.key === "Tab" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !mainView.hidden &&
      gamifyModal?.hidden &&
      radialWheel
    ) {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      event.preventDefault();
      if (radialWheel.isOpen()) {
        radialWheel.close();
      } else {
        radialWheel.open(radialWheel.getCategory(), {
          status: currentState?.me?.status || "working",
          season: currentState?.atmosphere?.season || "spring",
          weather: currentState?.atmosphere?.weather || "sunny",
        });
      }
    }
  });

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

  window.addEventListener("online", () => {
    if (!getStoredToken()) return;
    connectWebSocket();
    fetchStatus().then((ok) => {
      if (ok && !wsAuthenticated) startPolling();
    });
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
    initRadialWheel();

    if (!getStoredToken()) {
      showLockView("");
      return;
    }

    const ok = await fetchStatus();
    if (!getStoredToken()) {
      return;
    }

    if (ok) {
      requestNotificationPermission();
    }
    connectWebSocket();
    startPolling();
  }

  init();
})();
