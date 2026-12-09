// Lazy YouTube IFrame API loader + single shared player.
let player = null;
let apiPromise = null;
let stateChangeHandler = null;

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

// Replaces `div` with the player iframe on first call, reuses it after.
export async function playVideo(div, videoId, onStateChange) {
  stateChangeHandler = typeof onStateChange === "function" ? onStateChange : null;
  await loadApi();
  if (!player) {
    player = new window.YT.Player(div, {
      videoId,
      playerVars: { autoplay: 1, rel: 0 },
      events: {
        onStateChange: (event) => {
          const YTState = window.YT && window.YT.PlayerState;
          const PLAYING = YTState ? YTState.PLAYING : 1;
          const PAUSED = YTState ? YTState.PAUSED : 2;
          const ENDED = YTState ? YTState.ENDED : 0;
          if (event.data === PLAYING || event.data === PAUSED || event.data === ENDED) {
            stateChangeHandler?.(event.data === PLAYING);
          }
        },
      },
    });
  } else {
    player.loadVideoById(videoId);
  }
}
