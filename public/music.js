// Lazy YouTube IFrame API loader + single shared player.
let player = null;
let apiPromise = null;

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
export async function playVideo(div, videoId) {
  await loadApi();
  if (!player) {
    player = new window.YT.Player(div, {
      videoId,
      playerVars: { autoplay: 1, rel: 0 },
    });
  } else {
    player.loadVideoById(videoId);
  }
}
