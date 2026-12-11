// Lazy YouTube IFrame API loader + single shared compact player.
let player = null;
let playerReady = false;
let pendingVideoId = null;
let apiPromise = null;
let stateChangeHandler = null;
let progressHandler = null;
let progressTimer = null;

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("yt-api-load-failed"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

function readSnapshot() {
  if (!player) return { title: "", currentTime: 0, duration: 0 };
  const title = player.getVideoData?.()?.title || "";
  const currentTime = Number(player.getCurrentTime?.()) || 0;
  const duration = Number(player.getDuration?.()) || 0;
  return { title, currentTime, duration };
}

function startProgressLoop() {
  stopProgressLoop();
  progressHandler?.(readSnapshot());
  progressTimer = window.setInterval(() => {
    progressHandler?.(readSnapshot());
  }, 500);
}

function stopProgressLoop() {
  if (progressTimer !== null) {
    window.clearInterval(progressTimer);
    progressTimer = null;
  }
}

// Replaces `div` with the player iframe on first call, reuses it after.
export async function playVideo(div, videoId, callbacks) {
  if (typeof callbacks === "function") {
    stateChangeHandler = callbacks;
    progressHandler = null;
  } else {
    stateChangeHandler =
      typeof callbacks?.onStateChange === "function"
        ? callbacks.onStateChange
        : null;
    progressHandler =
      typeof callbacks?.onProgress === "function"
        ? callbacks.onProgress
        : null;
  }

  await loadApi();
  if (!player) {
    playerReady = false;
    pendingVideoId = null;
    player = new window.YT.Player(div, {
      videoId,
      playerVars: {
        autoplay: 1,
        rel: 0,
        controls: 0,
        playsinline: 1,
        modestbranding: 1,
      },
      events: {
        onReady: () => {
          playerReady = true;
          if (pendingVideoId && pendingVideoId !== videoId) {
            const nextId = pendingVideoId;
            pendingVideoId = null;
            player.loadVideoById(nextId);
          }
          progressHandler?.(readSnapshot());
        },
        onStateChange: (event) => {
          const YTState = window.YT && window.YT.PlayerState;
          const PLAYING = YTState ? YTState.PLAYING : 1;
          const PAUSED = YTState ? YTState.PAUSED : 2;
          const ENDED = YTState ? YTState.ENDED : 0;
          if (event.data === PLAYING) {
            startProgressLoop();
            stateChangeHandler?.(true);
          } else if (event.data === PAUSED || event.data === ENDED) {
            stopProgressLoop();
            progressHandler?.(readSnapshot());
            stateChangeHandler?.(false);
          }
        },
      },
    });
  } else if (!playerReady) {
    pendingVideoId = videoId;
  } else {
    player.loadVideoById(videoId);
    progressHandler?.(readSnapshot());
  }
}

export function togglePlayback() {
  if (!player) return;
  const YTState = window.YT && window.YT.PlayerState;
  const PLAYING = YTState ? YTState.PLAYING : 1;
  if (player.getPlayerState?.() === PLAYING) {
    player.pauseVideo?.();
  } else {
    player.playVideo?.();
  }
}

export function seekTo(seconds) {
  if (!player) return;
  player.seekTo?.(seconds, true);
  progressHandler?.(readSnapshot());
}

export function stopPlayback() {
  stopProgressLoop();
  pendingVideoId = null;
  if (player) {
    try {
      player.pauseVideo?.();
    } catch {
      // Ignore if player iframe is not ready
    }
  }
  stateChangeHandler?.(false);
}
