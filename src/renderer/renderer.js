const STORAGE_KEY = 'livre-player-playlists-v1';
const PLAYBACK_PROGRESS_KEY = 'livre-player-playback-progress-v1';

const form = document.querySelector('#playlist-form');
const playlistList = document.querySelector('#playlist-list');
const statusEl = document.querySelector('#status');
const titleEl = document.querySelector('#active-playlist-title');
const playlistMetaEl = document.querySelector('#active-playlist-meta');
const headerRefreshBtn = document.querySelector('#header-refresh');
const liveCountEl = document.querySelector('#live-count');
const moviesCountEl = document.querySelector('#movies-count');
const seriesCountEl = document.querySelector('#series-count');
const gridContextTitle = document.querySelector('#grid-context-title');
const gridContextMeta = document.querySelector('#grid-context-meta');
const continueSection = document.querySelector('#continue-section');
const continueTitle = document.querySelector('#continue-title');
const continueSubtitle = document.querySelector('#continue-subtitle');
const continueList = document.querySelector('#continue-list');
const welcomeView = document.querySelector('#welcome-view');
const mediaView = document.querySelector('#media-view');
const playlistDialog = document.querySelector('#playlist-dialog');
const playlistDialogCancel = document.querySelector('#playlist-dialog-cancel');
const sidebarManageListBtn = document.querySelector('#sidebar-manage-list');
const welcomeAddListBtn = document.querySelector('#welcome-add-list');
const welcomeOpenListBtn = document.querySelector('#welcome-open-list');
const sidebarActiveList = document.querySelector('#sidebar-active-list');
const sidebarActiveListMeta = document.querySelector('#sidebar-active-list-meta');

const liveList = document.querySelector('#live-list');
const moviesList = document.querySelector('#movies-list');
const seriesList = document.querySelector('#series-list');
const categorySelect = document.querySelector('#category-select');
const searchInput = document.querySelector('#search-input');
const playerSection = document.querySelector('#player-section');
const player = document.querySelector('#player');
const playerBadge = document.querySelector('#player-badge');
const playerTitle = document.querySelector('#player-title');
const playerSubtitle = document.querySelector('#player-subtitle');
const playerEpg = document.querySelector('#player-epg');
const epgNowTitle = document.querySelector('#epg-now-title');
const epgNowTime = document.querySelector('#epg-now-time');
const epgNextTitle = document.querySelector('#epg-next-title');
const epgNextTime = document.querySelector('#epg-next-time');
const playerCloseBtn = document.querySelector('#player-close');
const playerFullscreenBtn = document.querySelector('#player-fullscreen');
const playerReloadBtn = document.querySelector('#player-reload');
const playerRetryBtn = document.querySelector('#player-retry');
const playerFavoriteBtn = document.querySelector('#player-favorite');
const playerError = document.querySelector('#player-error');
const episodeList = document.querySelector('#episode-list');
const removeDialog = document.querySelector('#remove-dialog');
const removeDialogText = document.querySelector('#remove-dialog-text');
const detailsDialog = document.querySelector('#details-dialog');
const detailsCloseBtn = document.querySelector('#details-close');
const detailsImage = document.querySelector('#details-image');
const detailsKind = document.querySelector('#details-kind');
const detailsTitle = document.querySelector('#details-title');
const detailsSubtitle = document.querySelector('#details-subtitle');
const detailsDescription = document.querySelector('#details-description');
const detailsPrimaryBtn = document.querySelector('#details-primary');
const detailsStartOverBtn = document.querySelector('#details-start-over');
const detailsFavoriteBtn = document.querySelector('#details-favorite');
const detailsSeries = document.querySelector('#details-series');
const detailsSeason = document.querySelector('#details-season');
const detailsEpisodes = document.querySelector('#details-episodes');

let playlists = loadPlaylists();
let activeTab = 'live';
let currentData = {
  live: [],
  movies: [],
  series: []
};
let currentCategories = {
  live: [],
  movies: [],
  series: []
};
let selectedCategory = {
  live: 'all',
  movies: 'all',
  series: 'all'
};
let currentPlaylistId = null;
let hlsInstance = null;
let searchQuery = '';
let playingItemKey = null;
let pendingRemoveId = null;
let currentPlayback = null;
let detailsContext = null;
let playbackProgress = loadPlaybackProgress();
let lastProgressPersistAt = 0;
let resumeSeekPending = null;
const epgRequests = new Set();
const epgPrefetched = new Set();
const EPG_CACHE_TTL = 10 * 60 * 1000;
const EPG_FAILURE_TTL = 30 * 60 * 1000;
const EPG_PREFETCH_LIMIT = 6;
const CONTINUE_LIMIT = 12;
const CONTINUE_MIN_SECONDS = 30;
const CONTINUE_DONE_PERCENT = 95;

function log(...args) {
  console.log('[renderer]', ...args);
}

function normalizeBaseUrl(url) {
  return url.trim().replace(/\/$/, '');
}

function parsePlaylistInput(baseUrlInput, usernameInput, passwordInput) {
  const rawUrl = String(baseUrlInput || '').trim();
  const fallbackUsername = String(usernameInput || '').trim();
  const fallbackPassword = String(passwordInput || '').trim();

  if (!rawUrl) {
    return {
      baseUrl: '',
      liveOutput: 'm3u8',
      username: fallbackUsername,
      password: fallbackPassword
    };
  }

  try {
    const parsed = new URL(rawUrl);
    const urlUsername = parsed.searchParams.get('username');
    const urlPassword = parsed.searchParams.get('password');
    const urlOutput = (parsed.searchParams.get('output') || '').toLowerCase();

    const username = urlUsername || fallbackUsername;
    const password = urlPassword || fallbackPassword;
    const liveOutput = urlOutput === 'ts' ? 'ts' : 'm3u8';
    const baseUrl = `${parsed.protocol}//${parsed.host}`;

    return {
      baseUrl: normalizeBaseUrl(baseUrl),
      liveOutput,
      username,
      password
    };
  } catch {
    return {
      baseUrl: normalizeBaseUrl(rawUrl),
      liveOutput: 'm3u8',
      username: fallbackUsername,
      password: fallbackPassword
    };
  }
}

function loadPlaylists() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function savePlaylists() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
}

function loadPlaybackProgress() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PLAYBACK_PROGRESS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePlaybackProgress() {
  localStorage.setItem(PLAYBACK_PROGRESS_KEY, JSON.stringify(playbackProgress));
}

function ensureListProgress(listId) {
  if (!playbackProgress[listId]) {
    playbackProgress[listId] = {
      movies: {},
      episodes: {},
      liveRecent: {}
    };
  }
  return playbackProgress[listId];
}

function formatNumber(value) {
  return new Intl.NumberFormat('pt-BR').format(value || 0);
}

function formatUpdatedAt(value) {
  if (!value) {
    return 'Ainda não atualizada';
  }

  const date = new Date(value);
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  if (isToday) {
    return `Atualizada hoje às ${time}`;
  }

  return `Atualizada em ${date.toLocaleDateString('pt-BR')} às ${time}`;
}

function formatCacheStatus(value) {
  if (!value) {
    return 'Sem cache local';
  }

  return formatUpdatedAt(value).replace('Atualizada', 'Carregado do cache');
}

function formatProgramTime(start, end) {
  if (!start || !end) {
    return '';
  }

  const startTime = start.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const endTime = end.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${startTime} - ${endTime}`;
}

function formatRemaining(end) {
  if (!end) {
    return '';
  }

  const minutes = Math.max(0, Math.ceil((end.getTime() - Date.now()) / 60000));
  return minutes ? `${minutes} min restantes` : 'terminando agora';
}

function decodeMaybeBase64(value) {
  if (!value) {
    return '';
  }

  try {
    const decoded = atob(String(value));
    return decodeURIComponent(
      decoded
        .split('')
        .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join('')
    );
  } catch {
    return String(value);
  }
}

function parseEpgDate(value) {
  if (!value) {
    return null;
  }

  if (Number.isFinite(Number(value))) {
    return new Date(Number(value) * 1000);
  }

  const normalized = String(value).replace(' ', 'T');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeEpgEntry(entry) {
  const start = parseEpgDate(entry.start_timestamp || entry.start);
  const end = parseEpgDate(entry.stop_timestamp || entry.end);

  return {
    title: decodeMaybeBase64(entry.title) || 'Programa sem título',
    description: decodeMaybeBase64(entry.description),
    start,
    end
  };
}

function getEpgCache(playlist) {
  if (!playlist.cache) {
    playlist.cache = {};
  }
  if (!playlist.cache.epg) {
    playlist.cache.epg = {};
  }
  return playlist.cache.epg;
}

function isEpgBackoffActive(playlist) {
  return Number(playlist?.cache?.epgBackoffUntil || 0) > Date.now();
}

function markEpgBackoff(playlist) {
  if (!playlist.cache) {
    playlist.cache = {};
  }
  playlist.cache.epgBackoffUntil = Date.now() + EPG_FAILURE_TTL;
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? '#fca5a5' : '#9ca3af';
}

function getCounts() {
  return {
    live: currentData.live.length,
    movies: currentData.movies.length,
    series: currentData.series.length,
    total: currentData.live.length + currentData.movies.length + currentData.series.length
  };
}

function showWelcomeView() {
  welcomeView.classList.remove('hidden');
  mediaView.classList.add('hidden');
  updateWelcomeActions();
}

function showMediaView() {
  welcomeView.classList.add('hidden');
  mediaView.classList.remove('hidden');
}

function setActiveNav(target) {
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.nav === target);
  });
}

function openPlaylistDialog() {
  playlistDialog.showModal();
  form.elements.name.focus();
}

function focusSavedLists() {
  playlistList.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function updateWelcomeActions() {
  const resumePlaylist = getPlaylistById(currentPlaylistId) || playlists[0] || null;

  if (resumePlaylist) {
    welcomeAddListBtn.textContent = `Continuar com ${resumePlaylist.name}`;
    welcomeOpenListBtn.textContent = 'Adicionar nova lista';
    return;
  }

  welcomeAddListBtn.textContent = 'Adicionar lista';
  welcomeOpenListBtn.textContent = 'Ver listas salvas';
}

async function openFirstPlaylistAt(tab) {
  if (!playlists.length) {
    openPlaylistDialog();
    return;
  }

  await loadContent(playlists[0]);
  document.querySelector(`.tab-btn[data-tab="${tab}"]`).click();
}

function getItemName(item, fallbackName) {
  return item.name || item.title || item.stream_display_name || fallbackName;
}

function getItemKey(tab, item) {
  return `${tab}:${item.stream_id || item.series_id || item.id || getItemName(item, '')}`;
}

function getCategoryName(tab, categoryId) {
  const category = (currentCategories[tab] || []).find((item) => String(item.category_id ?? '') === String(categoryId ?? ''));
  return category?.category_name || '';
}

function getListProgress(listId) {
  if (!listId) {
    return null;
  }
  return ensureListProgress(listId);
}

function toProgressPercent(currentTime, duration) {
  if (!Number.isFinite(duration) || duration <= 0) {
    return null;
  }
  return Math.max(0, Math.min(100, (currentTime / duration) * 100));
}

function formatProgressMeta(record) {
  if (record.progressPercent == null) {
    return 'Em andamento';
  }
  return `${Math.round(record.progressPercent)}% assistido`;
}

function saveLiveRecent(item) {
  const listId = currentPlaylistId;
  if (!listId || !item?.stream_id) {
    return;
  }
  const listProgress = getListProgress(listId);
  listProgress.liveRecent[String(item.stream_id)] = {
    type: 'live',
    listId,
    channelId: String(item.stream_id),
    title: getItemName(item, 'Canal'),
    category: getCategoryName('live', item.category_id) || 'Ao Vivo',
    logo: item.stream_icon || '',
    watchedAt: new Date().toISOString()
  };
  savePlaybackProgress();
  if (activeTab === 'live') {
    renderContinueSection();
  }
}

function buildMovieProgressRecord(listId, item, currentTime, duration) {
  const progressPercent = toProgressPercent(currentTime, duration);
  return {
    type: 'movie',
    listId,
    contentId: String(item.stream_id),
    title: getItemName(item, 'Filme'),
    category: getCategoryName('movies', item.category_id) || 'Filmes',
    poster: item.stream_icon || item.cover || item.movie_image || '',
    duration: Number.isFinite(duration) ? duration : null,
    currentTime,
    progressPercent,
    updatedAt: new Date().toISOString()
  };
}

function buildEpisodeProgressRecord(listId, playback, currentTime, duration) {
  const item = playback.item;
  const episode = playback.episode;
  const progressPercent = toProgressPercent(currentTime, duration);
  return {
    type: 'episode',
    listId,
    seriesId: String(item.series_id || item.id || ''),
    episodeId: String(episode.id),
    seriesTitle: getItemName(item, 'Série'),
    episodeTitle: episode.title || episode.name || 'Episódio',
    season: Number(episode.__season || 1),
    episode: Number(episode.__episode || 1),
    poster: item.cover || item.stream_icon || item.movie_image || '',
    duration: Number.isFinite(duration) ? duration : null,
    currentTime,
    progressPercent,
    updatedAt: new Date().toISOString()
  };
}

function clearMovieProgress(listId, streamId) {
  const listProgress = getListProgress(listId);
  if (!listProgress) {
    return;
  }
  delete listProgress.movies[String(streamId)];
  savePlaybackProgress();
}

function clearEpisodeProgress(listId, episodeId) {
  const listProgress = getListProgress(listId);
  if (!listProgress) {
    return;
  }
  delete listProgress.episodes[String(episodeId)];
  savePlaybackProgress();
}

function persistCurrentPlaybackProgress(force = false) {
  const playback = currentPlayback;
  if (!playback || !['movies', 'series'].includes(playback.type)) {
    return;
  }

  const listId = playback.playlistId;
  if (!listId) {
    return;
  }

  const currentTime = Number(player.currentTime || 0);
  if (!Number.isFinite(currentTime) || currentTime < 0) {
    return;
  }

  const duration = Number(player.duration);
  const now = Date.now();
  if (!force && now - lastProgressPersistAt < 10000) {
    return;
  }
  lastProgressPersistAt = now;

  const listProgress = getListProgress(listId);
  if (!listProgress) {
    return;
  }

  if (currentTime < CONTINUE_MIN_SECONDS) {
    return;
  }

  if (playback.type === 'movies') {
    const record = buildMovieProgressRecord(listId, playback.item, currentTime, duration);
    if (record.progressPercent != null && record.progressPercent >= CONTINUE_DONE_PERCENT) {
      delete listProgress.movies[record.contentId];
    } else {
      listProgress.movies[record.contentId] = record;
    }
    savePlaybackProgress();
    if (activeTab === 'movies') {
      renderContinueSection();
    }
    return;
  }

  if (playback.type === 'series' && playback.episode?.id) {
    const record = buildEpisodeProgressRecord(listId, playback, currentTime, duration);
    if (record.progressPercent != null && record.progressPercent >= CONTINUE_DONE_PERCENT) {
      delete listProgress.episodes[record.episodeId];
    } else {
      listProgress.episodes[record.episodeId] = record;
    }
    savePlaybackProgress();
    if (activeTab === 'series') {
      renderContinueSection();
    }
  }
}

function getMovieProgress(listId, streamId) {
  const listProgress = getListProgress(listId);
  return listProgress?.movies?.[String(streamId)] || null;
}

function getSeriesContinueRecord(listId, seriesId) {
  const listProgress = getListProgress(listId);
  if (!listProgress) {
    return null;
  }
  const records = Object.values(listProgress.episodes || {}).filter((record) => String(record.seriesId) === String(seriesId));
  records.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return records[0] || null;
}

function updateActivePlaylistMeta(playlist) {
  if (!playlist) {
    playlistMetaEl.textContent = 'Adicione ou abra uma lista para começar';
    sidebarActiveList.textContent = 'Nenhuma lista ativa';
    sidebarActiveListMeta.textContent = 'Escolha uma lista para começar.';
    return;
  }

  const cached = getCachedPayload(playlist);
  const updated = cached?.updatedAt ? formatUpdatedAt(cached.updatedAt) : 'Ainda sem cache local';
  if (cached?.data) {
    const total = (cached.data.live || []).length + (cached.data.movies || []).length + (cached.data.series || []).length;
    playlistMetaEl.innerHTML = `
      <strong>${formatNumber(total)} conteúdos disponíveis</strong>
      <span>${formatNumber((cached.data.live || []).length)} canais · ${formatNumber((cached.data.movies || []).length)} filmes · ${formatNumber((cached.data.series || []).length)} séries</span>
      <span>${updated}</span>
    `;
  } else {
    playlistMetaEl.textContent = 'Atualize a lista para carregar canais, filmes e séries';
  }
  sidebarActiveList.textContent = playlist.name;
  sidebarActiveListMeta.textContent = updated;
}

function getPlaylistById(id) {
  return playlists.find((item) => item.id === id) || null;
}

function applyPayloadToScreen(payload) {
  currentData = {
    live: Array.isArray(payload?.data?.live) ? payload.data.live : [],
    movies: Array.isArray(payload?.data?.movies) ? payload.data.movies : [],
    series: Array.isArray(payload?.data?.series) ? payload.data.series : []
  };

  currentCategories = {
    live: Array.isArray(payload?.categories?.live) ? payload.categories.live : [],
    movies: Array.isArray(payload?.categories?.movies) ? payload.categories.movies : [],
    series: Array.isArray(payload?.categories?.series) ? payload.categories.series : []
  };

  selectedCategory = {
    live: 'all',
    movies: 'all',
    series: 'all'
  };

  renderAllLists();
  renderCategorySelect();
}

function getCachedPayload(playlist) {
  if (!playlist?.cache?.data || !playlist?.cache?.categories) {
    return null;
  }
  return playlist.cache;
}

function buildApiUrl(playlist, action) {
  const params = new URLSearchParams({
    username: playlist.username,
    password: playlist.password,
    action
  });

  return `${playlist.baseUrl}/player_api.php?${params.toString()}`;
}

function buildApiUrlWithExtra(playlist, action, extra) {
  const params = new URLSearchParams({
    username: playlist.username,
    password: playlist.password,
    action,
    ...extra
  });

  return `${playlist.baseUrl}/player_api.php?${params.toString()}`;
}

async function fetchShortEpg(playlist, streamId) {
  if (!streamId) {
    return null;
  }

  const epgCache = getEpgCache(playlist);
  const cacheKey = String(streamId);
  const cached = epgCache[cacheKey];
  const cachedTtl = cached?.unavailable ? EPG_FAILURE_TTL : EPG_CACHE_TTL;
  if (cached && Date.now() - cached.fetchedAt < cachedTtl) {
    return cached;
  }

  if (isEpgBackoffActive(playlist) && !cached) {
    return null;
  }

  if (epgRequests.has(cacheKey)) {
    return cached || null;
  }

  epgRequests.add(cacheKey);
  try {
    const response = await window.iptvApi.fetchJsonSafe(
      buildApiUrlWithExtra(playlist, 'get_short_epg', { stream_id: streamId, limit: 4 })
    );
    if (!response.ok) {
      const payload = {
        fetchedAt: Date.now(),
        unavailable: true,
        entries: []
      };
      epgCache[cacheKey] = payload;
      if ([429, 503].includes(response.status)) {
        markEpgBackoff(playlist);
      }
      savePlaylists();
      console.warn('[renderer] epg unavailable', {
        streamId,
        status: response.status,
        error: response.error
      });
      return payload;
    }

    const data = response.data;
    const rawEntries = Array.isArray(data?.epg_list) ? data.epg_list : Array.isArray(data) ? data : [];
    const entries = rawEntries.map(normalizeEpgEntry).filter((entry) => entry.start || entry.end);
    const payload = {
      fetchedAt: Date.now(),
      entries
    };
    epgCache[cacheKey] = payload;
    savePlaylists();
    return payload;
  } catch (error) {
    console.warn('[renderer] epg fetch failed', streamId, error);
    return cached || null;
  } finally {
    epgRequests.delete(cacheKey);
  }
}

function getNowNextEpg(payload) {
  const entries = payload?.entries || [];
  const now = Date.now();
  const current = entries.find((entry) => {
    const start = entry.start?.getTime() || 0;
    const end = entry.end?.getTime() || 0;
    return start <= now && end > now;
  });
  const next = entries.find((entry) => {
    const start = entry.start?.getTime() || 0;
    return start > now && entry !== current;
  });

  return {
    current: current || entries[0] || null,
    next: next || entries.find((entry) => entry !== (current || entries[0])) || null
  };
}

function renderPlayerEpg(payload) {
  const { current, next } = getNowNextEpg(payload);

  if (!current) {
    epgNowTitle.textContent = 'Programação indisponível';
    epgNowTime.textContent = '';
    epgNextTitle.textContent = 'Sem informação';
    epgNextTime.textContent = '';
    return;
  }

  epgNowTitle.textContent = current.title;
  epgNowTime.textContent = [formatProgramTime(current.start, current.end), formatRemaining(current.end)].filter(Boolean).join(' · ');
  epgNextTitle.textContent = next?.title || 'Sem informação';
  epgNextTime.textContent = next ? formatProgramTime(next.start, next.end) : '';
}

async function loadAndRenderPlayerEpg(playlist, item) {
  renderPlayerEpg(null);
  const payload = await fetchShortEpg(playlist, item.stream_id);
  renderPlayerEpg(payload);
}

function buildLiveUrls(playlist, item) {
  const preferTs = playlist.liveOutput === 'ts';
  const firstExt = preferTs ? 'ts' : 'm3u8';
  const secondExt = preferTs ? 'm3u8' : 'ts';

  return [
    `${playlist.baseUrl}/live/${playlist.username}/${playlist.password}/${item.stream_id}.${firstExt}`,
    `${playlist.baseUrl}/live/${playlist.username}/${playlist.password}/${item.stream_id}.${secondExt}`
  ];
}

function buildMovieUrl(playlist, item) {
  const ext = item.container_extension || 'mp4';
  return `${playlist.baseUrl}/movie/${playlist.username}/${playlist.password}/${item.stream_id}.${ext}`;
}

function buildSeriesEpisodeUrl(playlist, episode) {
  const ext = episode.container_extension || 'mp4';
  return `${playlist.baseUrl}/series/${playlist.username}/${playlist.password}/${episode.id}.${ext}`;
}

function clearEpisodes() {
  episodeList.innerHTML = '';
}

function setPlayerMetaMode(type) {
  const isLive = type === 'live';
  playerEpg.classList.toggle('hidden', !isLive);
  playerSection.querySelector('.player-meta').classList.toggle('no-epg', !isLive);
  playerBadge.textContent = isLive ? '● Ao vivo' : '▶ Reproduzindo';
}

function showPlayer() {
  playerSection.classList.remove('hidden');
}

function hidePlayer() {
  playerSection.classList.add('hidden');
}

function hidePlayerError() {
  playerError.classList.add('hidden');
}

function showPlayerError(message) {
  playerError.classList.remove('hidden');
  playerError.querySelector('span').textContent = message || 'O stream pode estar offline ou indisponível no momento.';
}

function stopPlayback() {
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }
  player.pause();
  player.removeAttribute('src');
  player.load();
}

function closePlayer() {
  persistCurrentPlaybackProgress(true);
  stopPlayback();
  currentPlayback = null;
  playingItemKey = null;
  playerTitle.textContent = 'Selecione um item para reproduzir';
  playerSubtitle.textContent = 'Escolha um canal, filme ou episódio';
  setPlayerMetaMode('media');
  renderPlayerEpg(null);
  clearEpisodes();
  hidePlayerError();
  hidePlayer();
  renderActiveTab();
}

function playSource(url, title) {
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }
  log('playSource', { title, url });
  hidePlayerError();
  showPlayer();
  player.src = url;
  playerTitle.textContent = title;
  player.play().catch(() => {
    setStatus('Não foi possível iniciar reprodução automática. Clique no play.', true);
  });
}

function setPlayingItem(tab, item) {
  playingItemKey = getItemKey(tab, item);
  const category = getCategoryName(tab, item.category_id) || tabLabel(tab);
  playerTitle.textContent = getItemName(item, tabLabel(tab));
  playerSubtitle.textContent = category;
  setPlayerMetaMode(tab === 'live' ? 'live' : 'media');
  renderActiveTab();
}

async function getPlayableStreamUrl(url) {
  if (!window.iptvApi?.proxyUrl) {
    return url;
  }

  return window.iptvApi.proxyUrl(url);
}

function waitForPlaybackResult() {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      player.removeEventListener('playing', onPlaying);
      player.removeEventListener('canplay', onCanPlay);
      player.removeEventListener('error', onError);
    };
    const onPlaying = () => {
      log('player event', 'playing', {
        currentSrc: player.currentSrc,
        networkState: player.networkState,
        readyState: player.readyState
      });
      cleanup();
      resolve();
    };
    const onCanPlay = () => {
      log('player event', 'canplay', {
        currentSrc: player.currentSrc,
        networkState: player.networkState,
        readyState: player.readyState
      });
      cleanup();
      resolve();
    };
    const onError = () => {
      log('player event', 'error', {
        currentSrc: player.currentSrc,
        networkState: player.networkState,
        readyState: player.readyState,
        mediaErrorCode: player.error?.code,
        mediaErrorMessage: player.error?.message || null
      });
      cleanup();
      reject(new Error('Falha ao abrir stream'));
    };

    player.addEventListener('playing', onPlaying, { once: true });
    player.addEventListener('canplay', onCanPlay, { once: true });
    player.addEventListener('error', onError, { once: true });
  });
}

function requestResumeSeek(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    resumeSeekPending = null;
    return;
  }
  resumeSeekPending = seconds;
}

async function playLiveWithFallback(playlist, item, title) {
  persistCurrentPlaybackProgress(true);
  currentPlayback = { type: 'live', playlistId: playlist.id, item };
  hidePlayerError();
  const urls = buildLiveUrls(playlist, item);
  log('playLiveWithFallback:start', { title, urls });
  let lastError = null;

  for (const url of urls) {
    const playableUrl = await getPlayableStreamUrl(url);
    const HlsCtor = window.Hls;
    if (HlsCtor && HlsCtor.isSupported() && url.endsWith('.m3u8')) {
      try {
        showPlayer();
        if (hlsInstance) {
          hlsInstance.destroy();
        }
        hlsInstance = new HlsCtor({
          enableWorker: true,
          lowLatencyMode: false
        });
        hlsInstance.on(HlsCtor.Events.ERROR, (_event, data) => {
          log('hls.js error', data);
        });
        hlsInstance.attachMedia(player);
        hlsInstance.on(HlsCtor.Events.MEDIA_ATTACHED, () => {
          hlsInstance.loadSource(playableUrl);
        });
        playerTitle.textContent = `${title} (hls.js)`;
        player.play().catch(() => {});
        await waitForPlaybackResult();
        log('playLiveWithFallback:ok hls.js', { url, playableUrl });
        setStatus(`Reproduzindo ao vivo: ${title}`);
        saveLiveRecent(item);
        return;
      } catch (error) {
        log('playLiveWithFallback:fail hls.js', { url, playableUrl, error: error.message });
        lastError = error;
      }
    }

    log('playLiveWithFallback:try', { url, playableUrl });
    showPlayer();
    player.src = playableUrl;
    playerTitle.textContent = `${title} (${url.endsWith('.ts') ? 'ts' : 'm3u8'})`;
    player.play().catch(() => {});

    try {
      await waitForPlaybackResult();
      log('playLiveWithFallback:ok', url);
      setStatus(`Reproduzindo ao vivo: ${title}`);
      saveLiveRecent(item);
      return;
    } catch (error) {
      log('playLiveWithFallback:fail', { url, error: error.message });
      lastError = error;
    }
  }

  showPlayerError('O canal pode estar offline ou indisponível no momento.');
  throw lastError || new Error('Não foi possível reproduzir canal ao vivo');
}

function resumeFromContinue(record) {
  const playlist = getPlaylistById(currentPlaylistId);
  if (!playlist) {
    return;
  }

  if (record.type === 'live') {
    const liveItem = (currentData.live || []).find((item) => String(item.stream_id) === String(record.channelId));
    if (liveItem) {
      playLiveWithFallback(playlist, liveItem, getItemName(liveItem, 'Canal ao vivo'))
        .then(() => {
          setPlayingItem('live', liveItem);
          loadAndRenderPlayerEpg(playlist, liveItem);
        })
        .catch((error) => setStatus(`Live indisponível: ${error.message}`, true));
    }
    return;
  }

  if (record.type === 'movie') {
    const movieItem = (currentData.movies || []).find((item) => String(item.stream_id) === String(record.contentId));
    if (!movieItem) {
      return;
    }
    currentPlayback = { type: 'movies', playlistId: playlist.id, item: movieItem };
    requestResumeSeek(record.currentTime);
    playSource(buildMovieUrl(playlist, movieItem), getItemName(movieItem, 'Filme'));
    setPlayingItem('movies', movieItem);
    return;
  }

  if (record.type === 'episode') {
    const seriesItem = (currentData.series || []).find((item) => String(item.series_id || item.id) === String(record.seriesId));
    if (!seriesItem) {
      return;
    }

    window.iptvApi
      .fetchJson(buildApiUrlWithExtra(playlist, 'get_series_info', { series_id: seriesItem.series_id }))
      .then((info) => {
        const seasons = normalizeSeriesSeasons(info?.episodes || {});
        const selectedSeason = seasons.find((entry) => entry.season === Number(record.season)) || seasons[0];
        const episode = selectedSeason?.episodes?.find((entry) => String(entry.id) === String(record.episodeId));
        if (!episode) {
          return;
        }
        requestResumeSeek(record.currentTime);
        playSeriesEpisode(
          { playlist, item: seriesItem, series: { seasons } },
          selectedSeason.season,
          episode
        );
      })
      .catch((error) => {
        setStatus(`Erro ao retomar episódio: ${error.message}`, true);
      });
  }
}

function getCategoryId(item) {
  return String(item.category_id ?? '');
}

function filterByCategory(items, tab) {
  const selected = selectedCategory[tab];
  if (!selected || selected === 'all') {
    return items;
  }
  return items.filter((item) => getCategoryId(item) === selected);
}

function filterBySearch(items, tab, fallbackName) {
  const query = searchQuery.trim().toLowerCase();
  if (!query) {
    return items;
  }

  return items.filter((item) => {
    const fields = [
      getItemName(item, fallbackName),
      getCategoryName(tab, item.category_id),
      item.epg_channel_id,
      item.year,
      item.director
    ];

    return fields.some((field) => String(field || '').toLowerCase().includes(query));
  });
}

function getVisibleItems(tab) {
  const fallbackByTab = {
    live: 'Canal ao vivo',
    movies: 'Filme',
    series: 'Série'
  };
  const byCategory = filterByCategory(currentData[tab] || [], tab);
  return filterBySearch(byCategory, tab, fallbackByTab[tab]);
}

function updateMediaSummary() {
  const counts = getCounts();
  liveCountEl.textContent = formatNumber(counts.live);
  moviesCountEl.textContent = formatNumber(counts.movies);
  seriesCountEl.textContent = formatNumber(counts.series);

  const currentItems = getVisibleItems(activeTab);
  const categoryId = selectedCategory[activeTab];
  const selectedCategoryName = categoryId === 'all' ? tabLabel(activeTab) : getCategoryName(activeTab, categoryId);
  const nounByTab = {
    live: currentItems.length === 1 ? 'canal disponível' : 'canais disponíveis',
    movies: currentItems.length === 1 ? 'filme disponível' : 'filmes disponíveis',
    series: currentItems.length === 1 ? 'série disponível' : 'séries disponíveis'
  };

  const isWatchingLive = currentPlayback?.type === 'live' && activeTab === 'live';
  if (searchQuery.trim()) {
    const nounByResult = {
      live: currentItems.length === 1 ? 'canal encontrado' : 'canais encontrados',
      movies: currentItems.length === 1 ? 'filme encontrado' : 'filmes encontrados',
      series: currentItems.length === 1 ? 'série encontrada' : 'séries encontradas'
    };
    gridContextTitle.textContent = `Resultados para "${searchQuery.trim()}"`;
    gridContextMeta.textContent = `${formatNumber(currentItems.length)} ${nounByResult[activeTab]}`;
    return;
  }

  gridContextTitle.textContent = isWatchingLive
    ? `Outros canais em ${selectedCategoryName || tabLabel(activeTab)}`
    : selectedCategoryName || tabLabel(activeTab);
  gridContextMeta.textContent = `${formatNumber(currentItems.length)} ${nounByTab[activeTab]}`;
}

function shouldShowContinueSection() {
  return !searchQuery.trim() && (selectedCategory[activeTab] || 'all') === 'all';
}

function createContinueThumb(title, icon) {
  if (icon) {
    const img = document.createElement('img');
    img.alt = title;
    img.loading = 'lazy';
    img.src = icon;
    img.addEventListener('error', () => {
      img.replaceWith(createContinueThumb(title, ''));
    });
    return img;
  }

  const fallback = document.createElement('div');
  fallback.className = 'continue-thumb-fallback';
  fallback.textContent = String(title || '•').trim().charAt(0).toUpperCase() || '•';
  return fallback;
}

function renderContinueSection() {
  continueList.innerHTML = '';
  continueSection.classList.add('hidden');

  const listId = currentPlaylistId;
  if (!listId || !shouldShowContinueSection()) {
    return;
  }

  const listProgress = getListProgress(listId);
  if (!listProgress) {
    return;
  }

  let records = [];
  let title = '';
  let subtitle = '';

  if (activeTab === 'live') {
    title = 'Canais recentes';
    subtitle = 'Canais assistidos recentemente nesta lista';
    records = Object.values(listProgress.liveRecent || {})
      .sort((a, b) => new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime())
      .slice(0, CONTINUE_LIMIT);
  } else if (activeTab === 'movies') {
    title = 'Continuar filmes';
    subtitle = 'Retome de onde parou';
    records = Object.values(listProgress.movies || {})
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, CONTINUE_LIMIT);
  } else if (activeTab === 'series') {
    title = 'Continuar séries';
    subtitle = 'Continue seus episódios em andamento';
    records = Object.values(listProgress.episodes || {})
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, CONTINUE_LIMIT);
  }

  if (!records.length) {
    return;
  }

  continueTitle.textContent = title;
  continueSubtitle.textContent = subtitle;

  records.forEach((record) => {
    const li = document.createElement('li');
    li.className = 'continue-item';

    const head = document.createElement('div');
    head.className = 'continue-item-head';
    head.appendChild(createContinueThumb(record.title || record.seriesTitle, record.poster || record.logo));

    const copy = document.createElement('div');
    copy.className = 'continue-copy';
    const strong = document.createElement('strong');
    const small = document.createElement('small');

    if (record.type === 'episode') {
      strong.textContent = record.seriesTitle;
      small.textContent = `T${record.season}:E${String(record.episode).padStart(2, '0')} · ${compactEpisodeTitle(record.episodeTitle)}`;
    } else {
      strong.textContent = record.title;
      small.textContent = record.category || tabLabel(activeTab);
    }
    copy.append(strong, small);

    const menu = document.createElement('details');
    menu.className = 'continue-menu';
    const summary = document.createElement('summary');
    summary.textContent = '⋯';
    summary.addEventListener('click', (event) => event.stopPropagation());
    const panel = document.createElement('div');
    panel.className = 'continue-menu-panel';
    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-btn';
    removeBtn.textContent = record.type === 'live' ? 'Remover dos recentes' : 'Remover de continuar';
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (record.type === 'movie') {
        clearMovieProgress(listId, record.contentId);
      } else if (record.type === 'episode') {
        clearEpisodeProgress(listId, record.episodeId);
      } else if (record.type === 'live') {
        const progress = getListProgress(listId);
        delete progress.liveRecent[String(record.channelId)];
        savePlaybackProgress();
      }
      renderContinueSection();
    });
    panel.appendChild(removeBtn);
    menu.append(summary, panel);

    head.append(copy, menu);
    li.appendChild(head);

    if (record.type !== 'live') {
      const meta = document.createElement('div');
      meta.className = 'continue-progress-meta';
      meta.textContent = formatProgressMeta(record);
      const bar = document.createElement('div');
      bar.className = 'continue-progress-bar';
      const fill = document.createElement('div');
      fill.className = 'continue-progress-fill';
      fill.style.width = `${Math.max(0, Math.min(100, record.progressPercent || 0))}%`;
      bar.appendChild(fill);
      li.append(meta, bar);
    }

    li.addEventListener('click', () => resumeFromContinue(record));
    continueList.appendChild(li);
  });

  continueSection.classList.remove('hidden');
}

function getCachedEpgForItem(item) {
  const playlist = getPlaylistById(currentPlaylistId);
  if (!playlist?.cache?.epg || !item?.stream_id) {
    return null;
  }

  return playlist.cache.epg[String(item.stream_id)] || null;
}

function prefetchVisibleLiveEpg(items) {
  const playlist = getPlaylistById(currentPlaylistId);
  if (!playlist || activeTab !== 'live') {
    return;
  }

  if (isEpgBackoffActive(playlist)) {
    return;
  }

  items.slice(0, EPG_PREFETCH_LIMIT).forEach((item) => {
    const key = `${playlist.id}:${item.stream_id}`;
    if (!getCachedEpgForItem(item) && !epgPrefetched.has(key)) {
      epgPrefetched.add(key);
      fetchShortEpg(playlist, item.stream_id).then(() => {
        if (activeTab === 'live') {
          renderActiveTab();
        }
      });
    }
  });
}

function renderAllLists() {
  liveList.classList.add('live-grid');
  moviesList.classList.add('poster-grid');
  seriesList.classList.add('poster-grid');
  fillList(liveList, getVisibleItems('live'), 'Canal ao vivo', 'live');
  fillList(moviesList, getVisibleItems('movies'), 'Filme', 'movies');
  fillList(seriesList, getVisibleItems('series'), 'Série', 'series');
  updateMediaSummary();
  renderContinueSection();
}

function renderCategorySelect() {
  const categories = currentCategories[activeTab] || [];
  const selected = selectedCategory[activeTab] || 'all';

  categorySelect.innerHTML = '';

  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = 'Todas as categorias';
  categorySelect.appendChild(allOption);

  categories.forEach((category) => {
    const option = document.createElement('option');
    option.value = String(category.category_id ?? '');
    option.textContent = category.category_name || `Categoria ${option.value}`;
    categorySelect.appendChild(option);
  });

  categorySelect.value = selected;
}

function renderActiveTab() {
  document.querySelectorAll('.channel-list').forEach((list) => {
    list.classList.remove('live-grid', 'poster-grid');
  });

  if (activeTab === 'live') {
    liveList.classList.add('live-grid');
    const items = getVisibleItems('live');
    fillList(liveList, items, 'Canal ao vivo', 'live');
    prefetchVisibleLiveEpg(items);
  }
  if (activeTab === 'movies') {
    moviesList.classList.add('poster-grid');
    fillList(moviesList, getVisibleItems('movies'), 'Filme', 'movies');
  }
  if (activeTab === 'series') {
    seriesList.classList.add('poster-grid');
    fillList(seriesList, getVisibleItems('series'), 'Série', 'series');
  }

  renderCategorySelect();
  updateMediaSummary();
  renderContinueSection();
}

function getEpisodeSeason(episode, fallback = 1) {
  const direct = Number(episode.season || episode.season_num || episode.season_number);
  if (Number.isInteger(direct) && direct > 0) {
    return direct;
  }
  const label = String(episode.title || episode.name || '');
  const match = label.match(/S(\d{1,2})E\d{1,3}/i);
  if (match) {
    return Number(match[1]);
  }
  return fallback;
}

function getEpisodeNumber(episode, fallback = 1) {
  const direct = Number(episode.episode_num || episode.episode_number || episode.sort || episode.number);
  if (Number.isInteger(direct) && direct > 0) {
    return direct;
  }
  const label = String(episode.title || episode.name || '');
  const match = label.match(/E(\d{1,3})/i);
  if (match) {
    return Number(match[1]);
  }
  return fallback;
}

function compactEpisodeTitle(rawTitle) {
  const value = String(rawTitle || '').trim();
  if (!value) {
    return '';
  }

  let cleaned = value
    .replace(/^.*?-\s*S\d{1,2}E\d{1,3}\s*-\s*/i, '')
    .replace(/^S\d{1,2}E\d{1,3}\s*-\s*/i, '')
    .trim();

  if (!cleaned) {
    cleaned = value;
  }

  return cleaned;
}

function formatEpisodeLabel(episode, options = {}) {
  const season = Number(episode.__season || 1);
  const number = Number(episode.__episode || 1);
  const shortNumber = `E${String(number).padStart(2, '0')}`;
  const compactTitle = compactEpisodeTitle(episode.title || episode.name);
  const includeSeason = options.includeSeason ?? false;
  const prefix = includeSeason ? `S${season}:${shortNumber}` : shortNumber;
  return compactTitle ? `${prefix} · ${compactTitle}` : prefix;
}

function normalizeSeriesSeasons(episodesBySeason) {
  const map = new Map();

  Object.entries(episodesBySeason || {}).forEach(([rawSeason, list]) => {
    const fallbackSeason = Number(rawSeason) || 1;
    (Array.isArray(list) ? list : []).forEach((episode, index) => {
      const season = getEpisodeSeason(episode, fallbackSeason);
      const normalized = {
        ...episode,
        __season: season,
        __episode: getEpisodeNumber(episode, index + 1)
      };
      if (!map.has(season)) {
        map.set(season, []);
      }
      map.get(season).push(normalized);
    });
  });

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([season, episodes]) => ({
      season,
      episodes: episodes.sort((a, b) => a.__episode - b.__episode)
    }));
}

function renderSeriesPlaybackChips(seriesName, seasons, selectedSeason, currentEpisodeId, onPlay) {
  clearEpisodes();
  const selected = seasons.find((entry) => entry.season === selectedSeason) || seasons[0];
  if (!selected) {
    return;
  }

  selected.episodes.forEach((episode, index) => {
    const btn = document.createElement('button');
    const label = formatEpisodeLabel(episode, { includeSeason: false }) || `E${String(index + 1).padStart(2, '0')}`;
    btn.textContent = label;
    if (String(episode.id) === String(currentEpisodeId)) {
      btn.classList.add('active-episode');
    }
    btn.addEventListener('click', () => onPlay(episode));
    episodeList.appendChild(btn);
  });

  const currentEpisode = selected.episodes.find((episode) => String(episode.id) === String(currentEpisodeId));
  const compactTitle = compactEpisodeTitle(currentEpisode?.title || currentEpisode?.name);
  const episodeNum = currentEpisode?.__episode || 1;
  playerSubtitle.textContent = compactTitle
    ? `Temporada ${selected.season} · Episódio ${episodeNum} — ${compactTitle}`
    : `Temporada ${selected.season} · Episódio ${episodeNum}`;
}

function closeDetailsDialog() {
  if (detailsDialog.open) {
    detailsDialog.close();
  }
  detailsContext = null;
  detailsEpisodes.innerHTML = '';
  detailsSeason.innerHTML = '';
  detailsPrimaryBtn.disabled = false;
  detailsStartOverBtn.classList.add('hidden');
}

function setDetailsImage(icon) {
  if (icon) {
    detailsImage.src = icon;
    detailsImage.classList.remove('hidden');
    return;
  }
  detailsImage.removeAttribute('src');
  detailsImage.classList.add('hidden');
}

function playSeriesEpisode(context, seasonValue, episode) {
  const playlist = context.playlist;
  const item = context.item;
  const seasons = context.series?.seasons || context.seasons || [];
  const title = item.name || 'Série';
  const label = episode.title || episode.name || `Episódio ${episode.__episode || 1}`;
  persistCurrentPlaybackProgress(true);
  currentPlayback = { type: 'series', playlistId: playlist.id, item, episode, seasons };
  playSource(buildSeriesEpisodeUrl(playlist, episode), `${title} - ${label}`);
  setPlayingItem('series', item);
  renderSeriesPlaybackChips(title, seasons, Number(seasonValue), episode.id, (nextEpisode) =>
    playSeriesEpisode(context, seasonValue, nextEpisode)
  );
  closeDetailsDialog();
}

function renderSeriesSeasonEpisodes() {
  if (!detailsContext?.series) {
    return;
  }

  const seasonValue = Number(detailsSeason.value || 1);
  const season = detailsContext.series.seasons.find((entry) => entry.season === seasonValue);
  const continueRecord = detailsContext.series.continueRecord || null;
  detailsEpisodes.innerHTML = '';
  if (!season) {
    detailsEpisodes.innerHTML = '<li class="list-hint">Nenhum episódio nesta temporada.</li>';
    return;
  }

  (season?.episodes || []).forEach((episode, index) => {
    const li = document.createElement('li');
    li.className = 'details-episode-item';
    if (continueRecord && String(continueRecord.episodeId) === String(episode.id)) {
      li.classList.add('in-progress');
    }

    const copy = document.createElement('div');
    copy.className = 'details-episode-copy';

    const name = document.createElement('strong');
    name.textContent = formatEpisodeLabel(episode, { includeSeason: false }) || `E${String(index + 1).padStart(2, '0')}`;

    const meta = document.createElement('small');
    meta.textContent = `Temporada ${seasonValue} · Episódio ${episode.__episode || index + 1}`;
    copy.append(name, meta);

    const playBtn = document.createElement('button');
    playBtn.className = 'secondary-action';
    playBtn.textContent = 'Assistir';
    playBtn.addEventListener('click', () => playSeriesEpisode(detailsContext, seasonValue, episode));

    li.append(copy, playBtn);
    detailsEpisodes.appendChild(li);
  });

  const continueEpisode = continueRecord
    ? season.episodes.find((episode) => String(episode.id) === String(continueRecord.episodeId))
    : null;

  if (continueEpisode) {
    detailsPrimaryBtn.textContent = `Continuar T${continueRecord.season}:E${String(continueRecord.episode).padStart(2, '0')}`;
    detailsContext.series.primaryMode = 'continue';
    detailsContext.series.primaryEpisode = continueEpisode;
  } else {
    const firstEpisode = season.episodes[0];
    detailsPrimaryBtn.textContent = `Assistir T${seasonValue}:E${firstEpisode?.__episode || 1}`;
    detailsContext.series.primaryMode = 'start';
    detailsContext.series.primaryEpisode = firstEpisode || null;
  }
}

function openMovieDetails(playlist, item) {
  const title = getItemName(item, 'Filme');
  const category = getCategoryName('movies', item.category_id) || 'Filmes';
  const parts = [category, item.year].filter(Boolean);
  const desc = item.plot || item.description || 'As informações detalhadas deste conteúdo não estão disponíveis nesta lista.';
  setDetailsImage(item.stream_icon || item.cover || item.movie_image || '');
  detailsKind.textContent = 'FILME';
  detailsTitle.textContent = title;
  detailsSubtitle.textContent = parts.join(' · ') || 'Filme';
  detailsDescription.textContent = desc;
  const continueRecord = getMovieProgress(playlist.id, item.stream_id);
  detailsPrimaryBtn.textContent = continueRecord ? 'Continuar assistindo' : 'Assistir agora';
  detailsPrimaryBtn.disabled = false;
  detailsStartOverBtn.classList.toggle('hidden', !continueRecord);
  detailsSeries.classList.add('hidden');
  detailsContext = {
    type: 'movies',
    playlist,
    item,
    continueRecord
  };
  detailsDialog.showModal();
}

async function openSeriesDetails(playlist, item) {
  const title = getItemName(item, 'Série');
  const category = getCategoryName('series', item.category_id) || 'Séries';
  setDetailsImage(item.cover || item.stream_icon || item.movie_image || '');
  detailsKind.textContent = 'SÉRIE';
  detailsTitle.textContent = title;
  detailsSubtitle.textContent = `${category} · Carregando episódios...`;
  detailsDescription.textContent = 'Buscando temporadas e episódios desta série.';
  detailsPrimaryBtn.textContent = 'Carregando...';
  detailsPrimaryBtn.disabled = true;
  detailsStartOverBtn.classList.add('hidden');
  detailsSeries.classList.remove('hidden');
  detailsEpisodes.innerHTML = '';
  detailsSeason.innerHTML = '';
  detailsDialog.showModal();

  try {
    const info = await window.iptvApi.fetchJson(
      buildApiUrlWithExtra(playlist, 'get_series_info', { series_id: item.series_id })
    );
    const seasons = normalizeSeriesSeasons(info?.episodes || {});
    const totalEpisodes = seasons.reduce((acc, entry) => acc + entry.episodes.length, 0);
    detailsSubtitle.textContent = `${category} · ${formatNumber(totalEpisodes)} episódios`;
    detailsDescription.textContent = info?.info?.plot || info?.info?.description || 'As informações detalhadas desta série não estão disponíveis nesta lista.';

    if (!seasons.length) {
      detailsPrimaryBtn.textContent = 'Sem episódios';
      detailsPrimaryBtn.disabled = true;
      detailsEpisodes.innerHTML = '<li class="list-hint">Nenhum episódio disponível.</li>';
      detailsContext = null;
      return;
    }

    const continueRecord = getSeriesContinueRecord(playlist.id, item.series_id);
    detailsContext = {
      type: 'series',
      playlist,
      item,
      series: { info, seasons, continueRecord }
    };

    detailsSeason.innerHTML = '';
    seasons.forEach(({ season }) => {
      const option = document.createElement('option');
      option.value = String(season);
      option.textContent = `Temporada ${season}`;
      detailsSeason.appendChild(option);
    });
    const initialSeason = continueRecord?.season ? Number(continueRecord.season) : seasons[0].season;
    detailsSeason.value = String(initialSeason);
    renderSeriesSeasonEpisodes();
    detailsStartOverBtn.classList.toggle('hidden', !continueRecord);
    detailsPrimaryBtn.disabled = false;
  } catch (error) {
    detailsSubtitle.textContent = `${category} · Erro ao carregar`;
    detailsDescription.textContent = `Não foi possível carregar episódios: ${error.message}`;
    detailsPrimaryBtn.textContent = 'Fechar';
    detailsPrimaryBtn.disabled = false;
    detailsContext = null;
  }
}

function renderItem(target, item, fallbackName, tab) {
  const li = document.createElement('li');
  li.className = `content-card ${tab === 'live' ? 'live-card' : 'poster-card'}`;
  const itemKey = getItemKey(tab, item);
  if (playingItemKey === itemKey) {
    li.classList.add('playing');
  }

  const title = getItemName(item, fallbackName);
  const icon = item.stream_icon || item.cover || item.movie_image || '';
  if (icon) {
    const img = document.createElement('img');
    img.className = 'content-card-icon';
    img.loading = 'lazy';
    img.alt = title;
    img.src = icon;
    img.addEventListener('error', () => {
      img.replaceWith(createPlaceholder(title, tab));
    });
    li.appendChild(img);
  } else {
    li.appendChild(createPlaceholder(title, tab));
  }

  const name = document.createElement('div');
  name.className = 'content-card-title';
  name.textContent = title;

  const subtitle = document.createElement('div');
  subtitle.className = 'content-card-subtitle';
  subtitle.textContent = getCategoryName(tab, item.category_id) || tabLabel(tab);

  const textWrap = document.createElement('div');
  textWrap.className = 'content-card-copy';
  textWrap.append(name, subtitle);
  if (tab === 'live') {
    const epgPayload = getCachedEpgForItem(item);
    const { current } = getNowNextEpg(epgPayload);
    if (current) {
      const epgLine = document.createElement('div');
      epgLine.className = 'content-card-epg';
      epgLine.textContent = current.title;
      const epgTime = document.createElement('div');
      epgTime.className = 'content-card-epg-time';
      epgTime.textContent = formatProgramTime(current.start, current.end);
      textWrap.append(epgLine, epgTime);
    }
  }
  li.append(textWrap);
  li.addEventListener('click', async () => {
    const playlist = getPlaylistById(currentPlaylistId);
    if (!playlist) {
      setStatus('Selecione uma lista primeiro.', true);
      return;
    }

    if (tab === 'live') {
      clearEpisodes();
      try {
        await playLiveWithFallback(playlist, item, item.name || fallbackName);
        setPlayingItem(tab, item);
        loadAndRenderPlayerEpg(playlist, item);
      } catch (error) {
        playingItemKey = null;
        renderActiveTab();
        setStatus(`Live indisponível: ${error.message}`, true);
      }
      return;
    }

    if (tab === 'movies') {
      openMovieDetails(playlist, item);
      return;
    }

    if (tab === 'series') {
      await openSeriesDetails(playlist, item);
    }
  });
  target.appendChild(li);
}

function tabLabel(tab) {
  const labels = {
    live: 'Ao Vivo',
    movies: 'Filmes',
    series: 'Séries'
  };
  return labels[tab] || 'Conteúdo';
}

function createPlaceholder(title, tab) {
  const placeholder = document.createElement('div');
  placeholder.className = 'content-card-placeholder';
  const first = String(title || tabLabel(tab)).trim().charAt(0).toUpperCase();
  placeholder.textContent = first || '•';
  placeholder.title = 'Imagem indisponível';
  return placeholder;
}

function fillList(target, items, fallbackName, tab) {
  target.innerHTML = '';

  if (!Array.isArray(items) || items.length === 0) {
    const li = document.createElement('li');
    li.className = 'list-hint';
    if (searchQuery.trim()) {
      li.textContent = `Nenhum resultado encontrado para "${searchQuery.trim()}".`;
    } else if ((selectedCategory[tab] || 'all') !== 'all') {
      li.textContent = 'Nenhum conteúdo nesta categoria. Tente outra categoria ou use a busca.';
    } else {
      li.textContent = 'Nenhum conteúdo disponível nesta seção.';
    }
    target.appendChild(li);
    return;
  }

  items.slice(0, 500).forEach((item) => renderItem(target, item, fallbackName, tab));

  if (items.length > 500) {
    const hint = document.createElement('li');
    hint.className = 'list-hint';
    hint.textContent = 'Mostrando os primeiros 500 resultados. Use a busca ou filtre por categoria para encontrar mais conteúdos.';
    target.appendChild(hint);
  }
}

async function loadContent(playlist) {
  currentPlaylistId = playlist.id;
  titleEl.textContent = playlist.name;
  updateActivePlaylistMeta(playlist);
  showMediaView();
  setActiveNav(activeTab);
  const cached = getCachedPayload(playlist);

  if (cached) {
    applyPayloadToScreen(cached);
    setStatus(formatCacheStatus(cached.updatedAt));
    return;
  }

  await refreshContent(playlist);
}

async function refreshContent(playlist) {
  currentPlaylistId = playlist.id;
  titleEl.textContent = playlist.name;
  updateActivePlaylistMeta(playlist);
  showMediaView();
  setActiveNav(activeTab);
  setStatus('Atualizando conteúdos...');

  try {
    setStatus('Atualizando lista: carregando categorias...');
    const [liveCategories, vodCategories, seriesCategories] = await Promise.all([
      window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_live_categories')),
      window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_vod_categories')),
      window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_series_categories'))
    ]);

    setStatus('Atualizando lista: carregando canais ao vivo...');
    const live = await window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_live_streams'));

    setStatus('Atualizando lista: carregando filmes...');
    const movies = await window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_vod_streams'));

    setStatus('Atualizando lista: carregando séries...');
    const series = await window.iptvApi.fetchJson(buildApiUrl(playlist, 'get_series'));

    setStatus('Salvando cache local...');

    const payload = {
      updatedAt: new Date().toISOString(),
      data: {
        live: Array.isArray(live) ? live : [],
        movies: Array.isArray(movies) ? movies : [],
        series: Array.isArray(series) ? series : []
      },
      categories: {
        live: Array.isArray(liveCategories) ? liveCategories : [],
        movies: Array.isArray(vodCategories) ? vodCategories : [],
        series: Array.isArray(seriesCategories) ? seriesCategories : []
      }
    };

    const target = getPlaylistById(playlist.id);
    if (target) {
      target.cache = payload;
      savePlaylists();
      updateActivePlaylistMeta(target);
      renderPlaylists();
    }

    applyPayloadToScreen(payload);

    setStatus(`Carregado com sucesso: ${live.length || 0} ao vivo, ${movies.length || 0} filmes, ${series.length || 0} séries`);
  } catch (error) {
    setStatus(`Erro ao carregar: ${error.message}`, true);
  }
}

function removePlaylist(id) {
  delete playbackProgress[id];
  savePlaybackProgress();
  playlists = playlists.filter((item) => item.id !== id);
  if (currentPlaylistId === id) {
    currentPlaylistId = null;
    titleEl.textContent = 'Nenhuma lista selecionada';
    updateActivePlaylistMeta(null);
    showWelcomeView();
    setActiveNav('home');
    player.removeAttribute('src');
    player.load();
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    playerTitle.textContent = 'Selecione um item para reproduzir';
    playerSubtitle.textContent = 'Escolha um canal, filme ou episódio';
    clearEpisodes();
    hidePlayerError();
    hidePlayer();
    currentData = { live: [], movies: [], series: [] };
    currentCategories = { live: [], movies: [], series: [] };
    selectedCategory = { live: 'all', movies: 'all', series: 'all' };
    playingItemKey = null;
    currentPlayback = null;
    renderActiveTab();
  }
  savePlaylists();
  renderPlaylists();
}

function requestRemovePlaylist(id) {
  const playlist = getPlaylistById(id);
  if (!playlist) {
    return;
  }

  pendingRemoveId = id;
  removeDialogText.textContent = `A lista "${playlist.name}" e todos os dados em cache serão removidos deste dispositivo.`;
  removeDialog.showModal();
}

function clearPlaylistCache(id) {
  const playlist = getPlaylistById(id);
  if (!playlist) {
    return;
  }

  playlist.cache = null;
  savePlaylists();
  if (currentPlaylistId === id) {
    currentData = { live: [], movies: [], series: [] };
    currentCategories = { live: [], movies: [], series: [] };
    selectedCategory = { live: 'all', movies: 'all', series: 'all' };
    playingItemKey = null;
    updateActivePlaylistMeta(playlist);
    renderAllLists();
    setStatus('Cache local limpo.');
  }
  renderPlaylists();
}

function renderPlaylists() {
  playlistList.innerHTML = '';
  updateWelcomeActions();

  if (playlists.length === 0) {
    const li = document.createElement('li');
    li.className = 'list-hint';
    li.textContent = 'Nenhuma lista cadastrada. Adicione uma lista Xtream Codes ou cole um link M3U completo para começar.';
    playlistList.appendChild(li);
    return;
  }

  playlists.forEach((playlist) => {
    const li = document.createElement('li');
    li.className = 'playlist-item';
    if (currentPlaylistId === playlist.id) {
      li.classList.add('active-playlist');
    }

    const name = document.createElement('strong');
    name.textContent = playlist.name;

    const cache = getCachedPayload(playlist);
    const liveCount = Array.isArray(cache?.data?.live) ? cache.data.live.length : 0;
    const moviesCount = Array.isArray(cache?.data?.movies) ? cache.data.movies.length : 0;
    const seriesCount = Array.isArray(cache?.data?.series) ? cache.data.series.length : 0;
    const total = liveCount + moviesCount + seriesCount;
    const updated = formatUpdatedAt(cache?.updatedAt);

    const totalEl = document.createElement('div');
    totalEl.className = 'playlist-total';
    totalEl.textContent = cache ? `${formatNumber(total)} conteúdos` : 'Sem cache local';

    const subtitle = document.createElement('div');
    subtitle.className = 'playlist-summary';
    subtitle.textContent = cache
      ? `${formatNumber(liveCount)} canais · ${formatNumber(moviesCount)} filmes · ${formatNumber(seriesCount)} séries`
      : 'Atualize a lista para baixar canais, filmes e séries';

    const updatedEl = document.createElement('div');
    updatedEl.className = 'playlist-updated';
    updatedEl.textContent = updated;

    const loadBtn = document.createElement('button');
    loadBtn.className = 'load-btn';
    loadBtn.textContent = 'Abrir lista';
    loadBtn.addEventListener('click', () => loadContent(playlist));

    const actions = document.createElement('div');
    actions.className = 'playlist-actions';

    const menu = document.createElement('details');
    menu.className = 'playlist-menu';

    const summary = document.createElement('summary');
    summary.textContent = '⋯';
    summary.title = 'Mais opções';

    const menuPanel = document.createElement('div');
    menuPanel.className = 'playlist-menu-panel';

    const refreshBtn = document.createElement('button');
    refreshBtn.className = 'refresh-btn';
    refreshBtn.textContent = 'Atualizar dados';
    refreshBtn.addEventListener('click', () => refreshContent(playlist));

    const editBtn = document.createElement('button');
    editBtn.className = 'refresh-btn';
    editBtn.textContent = 'Editar lista';
    editBtn.addEventListener('click', () => {
      setStatus('Edição de lista será implementada nas próximas etapas.');
    });

    const clearCacheBtn = document.createElement('button');
    clearCacheBtn.className = 'refresh-btn';
    clearCacheBtn.textContent = 'Limpar cache';
    clearCacheBtn.addEventListener('click', () => clearPlaylistCache(playlist.id));

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-btn';
    removeBtn.textContent = 'Remover';
    removeBtn.addEventListener('click', () => requestRemovePlaylist(playlist.id));

    menuPanel.append(refreshBtn, editBtn, clearCacheBtn, removeBtn);
    menu.append(summary, menuPanel);
    actions.append(loadBtn, menu);

    li.append(name, totalEl, subtitle, updatedEl, actions);
    playlistList.appendChild(li);
  });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(form);
  const parsedInput = parsePlaylistInput(
    String(formData.get('baseUrl') || ''),
    String(formData.get('username') || ''),
    String(formData.get('password') || '')
  );

  const playlist = {
    id: crypto.randomUUID(),
    name: String(formData.get('name') || '').trim(),
    username: parsedInput.username,
    password: parsedInput.password,
    baseUrl: parsedInput.baseUrl,
    liveOutput: parsedInput.liveOutput,
    cache: null
  };

  if (!playlist.name || !playlist.username || !playlist.password || !playlist.baseUrl) {
    setStatus('Preencha nome e URL, e garanta usuário/senha (nos campos ou dentro da URL).', true);
    return;
  }

  playlists.push(playlist);
  savePlaylists();
  renderPlaylists();
  form.reset();
  playlistDialog.close();
  setStatus('Lista salva com sucesso.');
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.remove('active'));

    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    setActiveNav(activeTab);
    document.querySelector(`#panel-${activeTab}`).classList.add('active');
    renderActiveTab();
  });
});

categorySelect.addEventListener('change', () => {
  selectedCategory[activeTab] = categorySelect.value;
  renderActiveTab();
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  renderAllLists();
});

headerRefreshBtn.addEventListener('click', () => {
  const playlist = getPlaylistById(currentPlaylistId);
  if (playlist) {
    refreshContent(playlist);
  }
});

async function reloadCurrentPlayback() {
  if (!currentPlayback) {
    return;
  }

  const playlist = getPlaylistById(currentPlayback.playlistId);
  if (!playlist) {
    return;
  }

  hidePlayerError();
  if (currentPlayback.type === 'live') {
    try {
      await playLiveWithFallback(playlist, currentPlayback.item, getItemName(currentPlayback.item, 'Canal ao vivo'));
      setPlayingItem('live', currentPlayback.item);
      loadAndRenderPlayerEpg(playlist, currentPlayback.item);
    } catch (error) {
      setStatus(`Live indisponível: ${error.message}`, true);
    }
    return;
  }

  if (currentPlayback.type === 'movies') {
    playSource(buildMovieUrl(playlist, currentPlayback.item), getItemName(currentPlayback.item, 'Filme'));
    setPlayingItem('movies', currentPlayback.item);
    return;
  }

  if (currentPlayback.type === 'series') {
    const seasonValue = Number(currentPlayback.episode?.__season || 1);
    playSource(
      buildSeriesEpisodeUrl(playlist, currentPlayback.episode),
      `${getItemName(currentPlayback.item, 'Série')} - ${currentPlayback.episode.title || currentPlayback.episode.name || 'Episódio'}`
    );
    setPlayingItem('series', currentPlayback.item);
    renderSeriesPlaybackChips(
      getItemName(currentPlayback.item, 'Série'),
      currentPlayback.seasons || [{ season: seasonValue, episodes: [currentPlayback.episode] }],
      seasonValue,
      currentPlayback.episode.id,
      (episode) => playSeriesEpisode(
        {
          playlist,
          item: currentPlayback.item,
          seasons: currentPlayback.seasons || [{ season: seasonValue, episodes: [currentPlayback.episode] }]
        },
        seasonValue,
        episode
      )
    );
  }
}

playerCloseBtn.addEventListener('click', closePlayer);
playerReloadBtn.addEventListener('click', reloadCurrentPlayback);
playerRetryBtn.addEventListener('click', reloadCurrentPlayback);
playerFavoriteBtn.addEventListener('click', () => {
  setStatus('Favoritos serão implementados nas próximas etapas.');
});

playerFullscreenBtn.addEventListener('click', () => {
  if (player.requestFullscreen) {
    player.requestFullscreen();
  }
});

detailsCloseBtn.addEventListener('click', closeDetailsDialog);

detailsDialog.addEventListener('close', () => {
  detailsContext = null;
});

detailsSeason.addEventListener('change', renderSeriesSeasonEpisodes);

detailsPrimaryBtn.addEventListener('click', () => {
  if (!detailsContext) {
    closeDetailsDialog();
    return;
  }

  if (detailsContext.type === 'movies') {
    const { playlist, item, continueRecord } = detailsContext;
    clearEpisodes();
    persistCurrentPlaybackProgress(true);
    currentPlayback = { type: 'movies', playlistId: playlist.id, item };
    requestResumeSeek(continueRecord?.currentTime || 0);
    playSource(buildMovieUrl(playlist, item), getItemName(item, 'Filme'));
    setPlayingItem('movies', item);
    closeDetailsDialog();
    return;
  }

  if (detailsContext.type === 'series') {
    const selectedSeason = Number(detailsSeason.value || 1);
    const primaryEpisode = detailsContext.series.primaryEpisode || null;
    if (primaryEpisode) {
      const shouldResume = detailsContext.series.primaryMode === 'continue';
      requestResumeSeek(shouldResume ? detailsContext.series.continueRecord?.currentTime || 0 : 0);
      playSeriesEpisode(detailsContext, selectedSeason, primaryEpisode);
    }
  }
});

detailsStartOverBtn.addEventListener('click', () => {
  if (!detailsContext) {
    return;
  }

  if (detailsContext.type === 'movies') {
    const { playlist, item } = detailsContext;
    clearEpisodes();
    persistCurrentPlaybackProgress(true);
    currentPlayback = { type: 'movies', playlistId: playlist.id, item };
    requestResumeSeek(0);
    playSource(buildMovieUrl(playlist, item), getItemName(item, 'Filme'));
    setPlayingItem('movies', item);
    closeDetailsDialog();
    return;
  }

  if (detailsContext.type === 'series') {
    const season = detailsContext.series.seasons[0];
    const episode = season?.episodes?.[0];
    if (season && episode) {
      requestResumeSeek(0);
      playSeriesEpisode(detailsContext, season.season, episode);
    }
  }
});

detailsFavoriteBtn.addEventListener('click', () => {
  setStatus('Favoritos serão implementados nas próximas etapas.');
});

removeDialog.addEventListener('close', () => {
  if (removeDialog.returnValue === 'confirm' && pendingRemoveId) {
    removePlaylist(pendingRemoveId);
  }
  pendingRemoveId = null;
  removeDialog.returnValue = '';
});

playlistDialogCancel.addEventListener('click', () => {
  playlistDialog.close();
});

sidebarManageListBtn.addEventListener('click', focusSavedLists);

welcomeAddListBtn.addEventListener('click', () => {
  const resumePlaylist = getPlaylistById(currentPlaylistId) || playlists[0] || null;
  if (resumePlaylist) {
    loadContent(resumePlaylist);
    return;
  }

  openPlaylistDialog();
});

welcomeOpenListBtn.addEventListener('click', () => {
  if (playlists.length > 0) {
    openPlaylistDialog();
    return;
  }

  focusSavedLists();
});

document.querySelectorAll('.feature-card[data-feature-tab]').forEach((card) => {
  card.addEventListener('click', () => {
    openFirstPlaylistAt(card.dataset.featureTab);
  });
});

document.querySelectorAll('.nav-item').forEach((button) => {
  button.addEventListener('click', () => {
    const target = button.dataset.nav;
    if (target === 'home') {
      setActiveNav('home');
      showWelcomeView();
      return;
    }

    if (!currentPlaylistId && target !== 'lists') {
      setActiveNav('home');
      showWelcomeView();
      return;
    }

    if (['live', 'movies', 'series'].includes(target) && currentPlaylistId) {
      setActiveNav(target);
      document.querySelector(`.tab-btn[data-tab="${target}"]`).click();
      showMediaView();
      return;
    }

    if (target === 'lists') {
      setActiveNav('lists');
      focusSavedLists();
      return;
    }

    setActiveNav(target);
    setStatus('Esta área será implementada nas próximas etapas.');
  });
});

renderCategorySelect();
renderPlaylists();
hidePlayer();
setPlayerMetaMode('media');
showWelcomeView();

player.addEventListener('loadedmetadata', () => {
  log('player event', 'loadedmetadata', {
    currentSrc: player.currentSrc,
    duration: player.duration,
    videoWidth: player.videoWidth,
    videoHeight: player.videoHeight
  });

  if (resumeSeekPending && Number.isFinite(player.duration) && player.duration > 0) {
    const safeTarget = Math.min(resumeSeekPending, Math.max(0, player.duration - 3));
    try {
      player.currentTime = safeTarget;
      setStatus('Retomando de onde você parou.');
    } catch {
      // Ignore seek failures and continue from start.
    }
    resumeSeekPending = null;
  }
});

player.addEventListener('timeupdate', () => {
  if (!player.paused) {
    persistCurrentPlaybackProgress(false);
  }
});

player.addEventListener('pause', () => {
  persistCurrentPlaybackProgress(true);
});

window.addEventListener('beforeunload', () => {
  persistCurrentPlaybackProgress(true);
});
