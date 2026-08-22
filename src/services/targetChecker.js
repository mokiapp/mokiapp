import axios from 'axios';
import { env } from '../config/env.js';

// id-game-checker RapidAPI endpoint map:
// Format: /{game}/{userId}/{zoneId} (path parameters)
const RAPIDAPI_ENDPOINTS = {
  mlbb:          { pathTemplate: '/mobile-legends/{userId}/{zoneId}', needsZone: true, style: 'path-template' },
  freefire:      { pathTemplate: '/free-fire/{userId}', needsZone: false, style: 'path-template' },
  pubg:          { pathTemplate: '/pubgm-global/{userId}', needsZone: false, style: 'path-template' },
  deltaforce:    { pathTemplate: '/delta-force/{userId}', needsZone: false, style: 'path-template' },
  arenabreakout: { pathTemplate: '/arena-breakout/{userId}', needsZone: false, style: 'path-template' },
  // standoff2:     { pathTemplate: '/standoff-2/{userId}', needsZone: false, style: 'path-template' } // Temporarily disabled - endpoint not found
};

// Nickname field names returned by id-checker APIs.
const NICKNAME_FIELDS = ['nickname', 'name', 'username', 'playerName', 'player_name'];

const REGION_LABELS = {
  UZ: 'UZ',
  ID: 'ID',
  RU: 'RU',
  PH: 'PH',
  SG: 'SG',
  MY: 'MY',
  GLOBAL: 'Global',
  GL: 'Global',
  EU: 'EU',
  NA: 'NA',
  BR: 'BR',
  VN: 'VN',
  TH: 'TH',
  TW: 'TW',
  HK: 'HK',
  KR: 'KR',
  JP: 'JP'
};

const checkCache = new Map();
const CACHE_TTL_MS = 60_000;

export async function checkTarget({ category, target }) {
  const normalized = normalizeTarget(target);
  validateTarget(category, normalized);

  // Telegram-based categories — verify username via Telegram API
  if (['stars', 'premium'].includes(category)) {
    // Validate username length
    if (normalized.telegramUsername && normalized.telegramUsername.length < 3) {
      throw new Error('Username topilmadi. Username ni tekshiring.');
    }

    // Verify username via Telegram API
    try {
      const telegramResponse = await axios.get(
        `https://api.telegram.org/bot${env.botToken}/getChat`,
        {
          params: { chat_id: `@${normalized.telegramUsername}` },
          timeout: 10000
        }
      );

      if (!telegramResponse.data.ok) {
        throw new Error('Username topilmadi. Username ni tekshiring.');
      }

      const chatInfo = telegramResponse.data.result;
      const nickname = chatInfo.first_name || chatInfo.title || `@${normalized.telegramUsername}`;

      return {
        valid: true,
        nickname: nickname,
        displayName: nickname,
        category,
        target: normalized
      };
    } catch (error) {
      // If API fails or username not found, still allow (don't block)
      console.warn('Telegram username check failed:', error.message);
      // Allow the username even if API check fails
      return {
        valid: true,
        nickname: `@${normalized.telegramUsername}`,
        displayName: `@${normalized.telegramUsername}`,
        category,
        target: normalized
      };
    }
  }

  if (env.targetCheck.provider === 'mock') {
    // Simulate player not found for invalid IDs
    if (normalized.playerId && normalized.playerId.length < 5) {
      throw new Error('O\'yinchi topilmadi. User ID ni tekshiring.');
    }
    if (normalized.playerId && normalized.playerId === '0') {
      throw new Error('O\'yinchi topilmadi. User ID ni tekshiring.');
    }
    return {
      valid: true,
      nickname: mockNickname(category, normalized),
      category,
      target: normalized
    };
  }

  const ep = RAPIDAPI_ENDPOINTS[category];
  if (!ep) {
    // Unknown category — return mock so the flow is not blocked.
    return {
      valid: true,
      nickname: mockNickname(category, normalized),
      category,
      target: normalized
    };
  }

  const baseUrl = env.targetCheck.baseUrl.replace(/\/$/, '');
  const host = (() => {
    try { return new URL(baseUrl).host; } catch { return baseUrl.replace(/^https?:\/\//i, '').split('/')[0]; }
  })();

  const headers = {
    'X-RapidAPI-Key': env.targetCheck.apiKey,
    'X-RapidAPI-Host': host
  };

  const cacheKey = `${category}:${normalized.playerId}:${normalized.serverId}`;
  const cached = getCachedCheck(cacheKey);
  if (cached) return { ...cached, target: normalized };

  const response = await rapidApiGetWithFallback({
    category,
    baseUrl,
    headers,
    playerId: normalized.playerId,
    serverId: normalized.serverId
  });

  const data = normalizeApiData(response.data);
  if (typeof data === 'string') {
    if (looksLikeHtml(data)) {
      throw new Error('Target check API JSON qaytarmadi (HTML keldi). Endpoint yoki planni tekshiring.');
    }
    if (isGatewayErrorText(data)) {
      throw new Error('API vaqtinchalik band. 5 soniyadan keyin qayta urinib ko‘ring.');
    }
    throw new Error('Target check API javobi noto‘g‘ri formatda.');
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Target check API javobi noto‘g‘ri formatda.');
  }

  if (data.error === true || data.msg === 'id_not_found') {
    throw new Error('ID topilmadi. User ID va Server ID ni tekshiring.');
  }

  const nickname = extractNickname(data) || 'Unknown';
  const region = extractRegion(data);
  const displayName = formatDisplayName(nickname, region);

  const result = {
    valid: Boolean(data.error !== true && data.status !== false && data.valid !== false),
    nickname,
    region,
    displayName,
    category,
    target: normalized,
    raw: data
  };

  setCachedCheck(cacheKey, result);
  return result;
}

function normalizeTarget(target = {}) {
  return {
    playerId: String(target.playerId || '').trim(),
    serverId: String(target.serverId || '').trim(),
    telegramUsername: String(target.telegramUsername || '').trim().replace(/^@/, '')
  };
}

function validateTarget(category, target) {
  if (['stars', 'premium'].includes(category)) {
    if (!target.telegramUsername || target.telegramUsername.length < 3) {
      throw new Error('Telegram username is required');
    }
    return;
  }

  if (!target.playerId || target.playerId.length < 3) {
    throw new Error('Player ID is required');
  }

  if (category === 'mlbb' && !target.serverId) {
    throw new Error('Server ID is required (Zone ID for Mobile Legends)');
  }
}

function mockNickname(category, target) {
  const suffix = target.serverId ? `${target.playerId}-${target.serverId}` : target.playerId;
  return `Player ${suffix.slice(-6)}`;
}

function formatRegionLabel(region) {
  const code = String(region || '').trim().toUpperCase();
  if (!code) return '';
  return REGION_LABELS[code] || code;
}

function formatDisplayName(username, region) {
  if (!username || username === 'Unknown') return username || 'Unknown';
  const regionLabel = formatRegionLabel(region);
  return regionLabel ? `${username} (${regionLabel})` : username;
}

function extractRegion(payload) {
  if (!payload || typeof payload !== 'object') return null;

  const direct = payload.region || payload.account_region || payload.server_region;
  if (isMeaningfulString(direct)) return String(direct).trim().toUpperCase();

  const containers = [payload.data, payload.result, payload.user, payload.account].filter(Boolean);
  for (const container of containers) {
    const nested = extractRegion(container);
    if (nested) return nested;
  }

  return null;
}

function getCachedCheck(key) {
  const entry = checkCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    checkCache.delete(key);
    return null;
  }
  const { at, ...result } = entry;
  return result;
}

function setCachedCheck(key, result) {
  checkCache.set(key, { ...result, at: Date.now() });
}

function isGatewayErrorText(value) {
  const text = String(value || '').trim().toLowerCase();
  return /bad gateway|gateway timeout|service unavailable|too many requests/.test(text);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractNickname(payload) {
  if (typeof payload === 'string') {
    if (looksLikeHtml(payload)) return null;
    return isMeaningfulString(payload) ? payload.trim() : null;
  }
  if (!payload || typeof payload !== 'object') return null;

  // 1) Direct fields on root response object
  const direct = NICKNAME_FIELDS.map((f) => payload[f]).find(isMeaningfulString);
  if (direct) return direct;

  // 1.1) Case-insensitive and fuzzy key lookup
  for (const [key, value] of Object.entries(payload)) {
    const normalizedKey = key.toLowerCase();
    if (
      ['nickname', 'nick_name', 'nick', 'username', 'user_name', 'ign', 'playername', 'player_name', 'name'].includes(normalizedKey) ||
      /nick|user.?name|player.?name|ign/.test(normalizedKey)
    ) {
      if (isMeaningfulString(value)) return value.trim();
      const nestedFromNamedKey = extractNickname(value);
      if (nestedFromNamedKey) return nestedFromNamedKey;
    }
  }

  // 2) Common nested containers from rapid APIs
  const containers = [payload.data, payload.result, payload.results, payload.user, payload.account].filter(Boolean);
  for (const container of containers) {
    const nested = extractNickname(container);
    if (nested) return nested;
  }

  // 3) Generic deep search fallback (limited)
  for (const value of Object.values(payload)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const fromArray = extractNickname(item);
        if (fromArray) return fromArray;
      }
    } else if (value && typeof value === 'object') {
      const fromObject = extractNickname(value);
      if (fromObject) return fromObject;
    }
  }

  return null;
}

function isMeaningfulString(value) {
  if (typeof value !== 'string') return false;
  const cleaned = value.trim();
  if (!cleaned) return false;
  if (cleaned.toLowerCase() === 'unknown') return false;
  if (looksLikeHtml(cleaned)) return false;
  // Avoid accidentally treating raw JSON blobs as nickname.
  if ((cleaned.startsWith('{') && cleaned.endsWith('}')) || (cleaned.startsWith('[') && cleaned.endsWith(']'))) {
    return false;
  }
  return true;
}

function looksLikeHtml(value) {
  const text = String(value || '').trim().toLowerCase();
  return (
    text.startsWith('<!doctype html') ||
    text.startsWith('<html') ||
    text.includes('<head>') ||
    text.includes('<body')
  );
}

function normalizeApiData(data) {
  if (typeof data !== 'string') return data;
  const text = data.trim();
  if (!text || looksLikeHtml(text)) return data;
  try {
    return JSON.parse(text);
  } catch {
    return data;
  }
}

async function rapidApiGetWithFallback({ category, baseUrl, headers, playerId, serverId }) {
  const ep = RAPIDAPI_ENDPOINTS[category];
  if (!ep) {
    // Unknown category — return mock so the flow is not blocked.
    return {
      data: { error: false, nickname: mockNickname(category, { playerId, serverId }) }
    };
  }

  // All games use path template format
  if (ep.style === 'path-template') {
    const encodedId = encodeURIComponent(playerId);
    let templatePath = ep.pathTemplate.replace('{userId}', encodedId);
    
    if (ep.needsZone && serverId) {
      const encodedZone = encodeURIComponent(serverId);
      templatePath = templatePath.replace('{zoneId}', encodedZone);
    }
    
    const candidates = [
      { url: `${baseUrl}${templatePath}` },
      { url: `${baseUrl}${templatePath}/` }
    ];
    return tryRapidCandidates(candidates, headers, { retries: 1 });
  }

  // Fallback for query parameter format
  const params = {};
  if (ep.userParam) {
    params[ep.userParam] = playerId;
  }
  if (ep.needsZone && ep.zoneParam && serverId) {
    params[ep.zoneParam] = serverId;
  }

  const candidates = [
    { url: `${baseUrl}${ep.path}`, params }
  ];

  return tryRapidCandidates(candidates, headers, { retries: 1 });
}

async function tryRapidCandidates(candidates, headers, { retries = 0 } = {}) {
  let lastError = null;
  const htmlResponses = [];

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(1200);

    for (const candidate of candidates) {
      try {
        const response = await axios.get(candidate.url, {
          params: candidate.params,
          headers,
          timeout: 12000,
          validateStatus: (status) => status < 500
        });

        const body = response?.data;
        const status = response?.status;

        if (status === 502 || status === 503 || status === 429) {
          lastError = new Error('API vaqtinchalik band. 5 soniyadan keyin qayta urinib ko‘ring.');
          continue;
        }

        if (typeof body === 'string') {
          if (looksLikeHtml(body)) {
            htmlResponses.push(candidate.url);
            continue;
          }
          if (isGatewayErrorText(body)) {
            lastError = new Error('API vaqtinchalik band. 5 soniyadan keyin qayta urinib ko‘ring.');
            continue;
          }
        }

        if (status >= 400) {
          lastError = new Error(`Target check failed (${status})`);
          continue;
        }

        return response;
      } catch (error) {
        lastError = error;
        const status = error?.response?.status;
        if (status === 502 || status === 503 || status === 429) {
          lastError = new Error('API vaqtinchalik band. 5 soniyadan keyin qayta urinib ko‘ring.');
          continue;
        }
        if (status && status !== 404) break;
      }
    }
  }

  if (htmlResponses.length) {
    throw new Error(`Target check endpoint HTML qaytardi (JSON emas). Tekshirilgan URL: ${htmlResponses[htmlResponses.length - 1]}`);
  }

  if (lastError?.message) throw lastError;
  throw new Error('Target check failed');
}
