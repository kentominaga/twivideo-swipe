const PERIODS = Object.freeze({
  today: { label: "今日", file: "data/feed-today.json" },
  "3days": { label: "3日間", file: "data/feed-3days.json" },
  week: { label: "週間", file: "data/feed-week.json" },
});

const feedElement = document.querySelector("#feed");
const emptyState = document.querySelector("#empty-state");
const emptyMessage = document.querySelector("#empty-message");
const retryButton = document.querySelector("#retry-button");
const statusElement = document.querySelector("#status");
const cardTemplate = document.querySelector("#video-card-template");
const periodTabs = [...document.querySelectorAll(".period-tab")];

let activePeriod = getInitialPeriod();
let activeIndex = 0;
let muted = true;
let observer;
let loadSequence = 0;
let cards = [];

function getInitialPeriod() {
  const requested = new URL(location.href).searchParams.get("period");
  return Object.hasOwn(PERIODS, requested) ? requested : "week";
}

function setStatus(message) {
  statusElement.textContent = message;
}

function setSelectedTab(period) {
  for (const tab of periodTabs) {
    const selected = tab.dataset.period === period;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
}

async function loadFeed(period, { updateHistory = true } = {}) {
  const sequence = ++loadSequence;
  activePeriod = period;
  activeIndex = 0;
  setSelectedTab(period);
  emptyState.hidden = true;
  stopAllVideos();
  observer?.disconnect();
  cards = [];
  feedElement.replaceChildren();
  feedElement.scrollTop = 0;
  feedElement.setAttribute("aria-busy", "true");
  setStatus(`${PERIODS[period].label}ランキングを読み込み中`);

  if (updateHistory) {
    const url = new URL(location.href);
    url.searchParams.set("period", period);
    history.replaceState({ period }, "", url);
  }

  try {
    const response = await fetch(PERIODS[period].file, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`feed request failed: ${response.status}`);
    }

    const data = await response.json();
    if (sequence !== loadSequence) return;
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("feed is empty");
    }

    renderFeed(data.items);
    setStatus(`${PERIODS[period].label}ランキング ${data.items.length}件`);
  } catch (error) {
    if (sequence !== loadSequence) return;
    console.error("Could not load ranking feed", error);
    emptyMessage.textContent = "ランキングを読み込めませんでした";
    emptyState.hidden = false;
    setStatus("ランキングの読み込みに失敗しました");
  } finally {
    if (sequence === loadSequence) {
      feedElement.removeAttribute("aria-busy");
    }
  }
}

function renderFeed(items) {
  const fragment = document.createDocumentFragment();

  items.forEach((item, index) => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const video = card.querySelector("video");
    const rankBadge = card.querySelector(".rank-badge");
    const postLink = card.querySelector(".post-link");
    const author = card.querySelector(".author");
    const postText = card.querySelector(".post-text");
    const playButton = card.querySelector(".play-button");
    const seekBar = card.querySelector(".seek-bar");

    card.dataset.index = String(index);
    card.dataset.videoUrl = item.videoUrl;
    card.setAttribute("aria-label", `ランキング ${item.rank}位`);
    rankBadge.textContent = `#${item.rank}`;
    video.poster = item.posterUrl || "";
    video.setAttribute("aria-label", `ランキング ${item.rank}位の動画。タップで音声切替`);
    video.preload = "none";
    video.muted = true;
    video.defaultMuted = true;
    postLink.href = item.postUrl;

    if (item.author) {
      author.textContent = item.author.startsWith("@") ? item.author : `@${item.author}`;
      author.hidden = false;
    }
    if (item.text) {
      postText.textContent = item.text;
      postText.hidden = false;
    }

    video.addEventListener("click", () => toggleMute());
    card.querySelector(".mute-button").addEventListener("click", (event) => {
      event.stopPropagation();
      toggleMute();
    });
    playButton.addEventListener("click", () => playActiveVideo(true));
    setupSeekControl(card, video, seekBar);
    video.addEventListener("loadstart", () => card.classList.add("is-loading"));
    video.addEventListener("canplay", () => card.classList.remove("is-loading"));
    video.addEventListener("playing", () => {
      card.classList.remove("is-loading");
      playButton.hidden = true;
    });
    video.addEventListener("error", () => {
      card.classList.remove("is-loading");
      card.querySelector(".video-error").hidden = false;
      playButton.hidden = true;
    });

    fragment.append(card);
  });

  feedElement.append(fragment);
  cards = [...feedElement.querySelectorAll(".video-card")];
  updateMuteControls();
  observeCards();
  activateCard(0);
}

function setupSeekControl(card, video, seekBar) {
  const control = card.querySelector(".seek-control");
  const currentTime = card.querySelector(".current-time");
  const duration = card.querySelector(".duration");
  let seeking = false;

  const update = () => {
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const progress = total > 0 ? Math.min(1000, Math.round((current / total) * 1000)) : 0;
    if (!seeking) seekBar.value = String(progress);
    seekBar.style.setProperty("--progress", `${progress / 10}%`);
    currentTime.textContent = formatTime(current);
    duration.textContent = formatTime(total);
    seekBar.disabled = total <= 0;
    control.classList.toggle("is-disabled", total <= 0);
    seekBar.setAttribute("aria-valuetext", `${formatTime(current)} / ${formatTime(total)}`);
  };

  const preview = () => {
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    const nextTime = total * (Number(seekBar.value) / 1000);
    seekBar.style.setProperty("--progress", `${Number(seekBar.value) / 10}%`);
    currentTime.textContent = formatTime(nextTime);
    seekBar.setAttribute("aria-valuetext", `${formatTime(nextTime)} / ${formatTime(total)}`);
  };

  const commit = () => {
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    if (total > 0) video.currentTime = total * (Number(seekBar.value) / 1000);
    seeking = false;
    update();
  };

  seekBar.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    seeking = true;
  });
  seekBar.addEventListener("input", preview);
  seekBar.addEventListener("change", commit);
  seekBar.addEventListener("pointerup", commit);
  seekBar.addEventListener("pointercancel", () => {
    seeking = false;
    update();
  });
  seekBar.addEventListener("click", (event) => event.stopPropagation());
  video.addEventListener("loadedmetadata", update);
  video.addEventListener("durationchange", update);
  video.addEventListener("timeupdate", update);
  video.addEventListener("emptied", update);
  update();
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainingSeconds = String(wholeSeconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

function observeCards() {
  observer = new IntersectionObserver(
    (entries) => {
      const mostVisible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (mostVisible?.intersectionRatio >= 0.62) {
        activateCard(Number(mostVisible.target.dataset.index));
      }
    },
    { root: feedElement, threshold: [0.25, 0.62, 0.85] },
  );

  cards.forEach((card) => observer.observe(card));
}

function activateCard(index) {
  if (!cards[index]) return;
  activeIndex = index;

  cards.forEach((card, cardIndex) => {
    const video = card.querySelector("video");
    const distance = Math.abs(cardIndex - index);
    const shouldHaveSource = distance <= 1;

    card.classList.toggle("is-active", cardIndex === index);
    if (shouldHaveSource) {
      attachVideoSource(card, distance === 0 ? "auto" : "metadata");
    } else {
      detachVideoSource(video);
    }

    if (cardIndex !== index) {
      video.pause();
    }
  });

  if (!document.hidden) {
    playActiveVideo(false);
  }
  setStatus(`${PERIODS[activePeriod].label}ランキング ${index + 1}本目`);
}

function attachVideoSource(card, preload) {
  const video = card.querySelector("video");
  video.preload = preload;
  if (!video.src && card.dataset.videoUrl) {
    card.classList.add("is-loading");
    video.src = card.dataset.videoUrl;
    video.load();
  }
}

function detachVideoSource(video) {
  if (!video.src) return;
  video.pause();
  video.removeAttribute("src");
  video.preload = "none";
  video.load();
}

async function playActiveVideo(fromUserGesture) {
  const card = cards[activeIndex];
  if (!card) return;
  const video = card.querySelector("video");
  const playButton = card.querySelector(".play-button");
  const errorMessage = card.querySelector(".video-error");
  if (errorMessage.hidden === false) return;

  video.muted = muted;
  try {
    await video.play();
    playButton.hidden = true;
  } catch (error) {
    if (!fromUserGesture) {
      playButton.hidden = false;
    }
    console.warn("Autoplay was prevented", error);
  }
}

function stopAllVideos() {
  feedElement.querySelectorAll("video").forEach((video) => video.pause());
}

function toggleMute() {
  muted = !muted;
  cards.forEach((card) => {
    card.querySelector("video").muted = muted;
  });
  updateMuteControls();
  playActiveVideo(true);
  setStatus(muted ? "音声をミュートしました" : "音声をオンにしました");
}

function updateMuteControls() {
  cards.forEach((card) => {
    const button = card.querySelector(".mute-button");
    button.querySelector(".mute-icon").textContent = muted ? "🔇" : "🔊";
    button.querySelector(".mute-label").textContent = muted ? "ミュート" : "音声ON";
    button.setAttribute("aria-label", muted ? "音声をオンにする" : "音声をミュートする");
    button.setAttribute("aria-pressed", String(!muted));
  });
}

periodTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    if (tab.dataset.period !== activePeriod) {
      loadFeed(tab.dataset.period);
    }
  });
});

retryButton.addEventListener("click", () => loadFeed(activePeriod, { updateHistory: false }));

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopAllVideos();
  } else {
    playActiveVideo(false);
  }
});

window.addEventListener("pagehide", stopAllVideos);

loadFeed(activePeriod, { updateHistory: false });
