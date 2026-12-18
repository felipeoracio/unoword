/**
 * UnoWord — Background Service Worker
 *
 * Single source of truth for session, settings, history and prompt state.
 * Everything lives in chrome.storage.local so:
 *   - the popup can close and reopen without losing anything
 *   - the on-screen counter (content script) reads the same data
 *   - the dashboard tab reads the same data
 *
 * STORAGE KEYS
 *   wc_state     — active session buffers + last completed result
 *   wc_settings  — user preferences (paste mode, plan, language, goal…)
 *   wc_history   — completed sessions, newest first, capped at HISTORY_MAX
 *   wc_prompt    — today's prompt state so it stays consistent for a day
 */

importScripts('shared/wordcount.js');
importScripts('shared/session-clock.js');
importScripts('shared/history.js');
importScripts('shared/dates.js');
importScripts('shared/writing-progress.js');
importScripts('shared/cloud-progress.js');
importScripts('shared/prompts.js');
importScripts('shared/ai-profile.js');
importScripts('shared/api-client.js');
importScripts('shared/memory-queue.js');

const STATE_KEY    = 'wc_state';
const SETTINGS_KEY = 'wc_settings';
const HISTORY_KEY  = 'wc_history';
const PROMPT_KEY   = 'wc_prompt';
const ACCOUNT_KEY  = 'wc_account';
const EDITOR_CLEAR_KEY = 'wc_editor_history_cleared_at';

const HISTORY_MAX        = 500;   // rich enough to power yearly aggregates
const PROMPT_HISTORY_MAX = 12;    // avoid immediate repetition

const DEFAULT_STATE = {
  active: false,
  timer: null,
  startedAt: null,
  endedAt: null,
  typedText: '',
  pastedText: '',
  typedWords: 0,
  pastedWords: 0,
  sessionGoal: 0,     // snapshotted at start for pro users; 0 = no goal
  lastResult: null,
};

const DEFAULT_SETTINGS = {
  // First-run
  langChosen: false,          // first-launch language screen completed
  proOnboarded: false,        // pro walkthrough completed at least once
  // Floating counter
  counterPos: null,
  counterHidden: false,
  // Localization
  language: null,             // null → auto-detect from navigator
  // Subscription (demo)
  plan: 'free',               // 'free' | 'pro'
  // Pro profile
  profile: {
    name: '',
    email: '',
    timezone: null,           // set on onboarding, kept in profile
    createdAt: null,
  },
  wordGoal: 250,
  themes: ['personal-experiences', 'memories', 'gratitude', 'ideas', 'everyday-life'],
  // Optional AI onboarding draft. Local-only until the user explicitly syncs
  // after Supabase Auth is connected in a later phase.
  aiProfileDraft: self.WCAIProfile.createDraft(),
  aiMemoryPreference: 'ask',  // 'ask' | 'always'
  aiMemoryLastHandledSession: null,
  aiSuggestionMode: 'new_topic',
};

const DEFAULT_PROMPT = {
  dateKey: null,   // 'YYYY-MM-DD' local
  language: null,
  promptId: null,
  text: null,
  theme: null,
  history: [],     // recent prompt ids to avoid repetition
};

const DEFAULT_ACCOUNT = {
  authenticated: false,
  userId: null,
  email: null,
  plan: null,
  aiAccess: false,
  features: {},
  online: true,
  profileSyncEnabled: false,
  profileSyncedAt: null,
};

// ---------- storage helpers ----------

async function getState()   { const { [STATE_KEY]: s }    = await chrome.storage.local.get(STATE_KEY);    return { ...DEFAULT_STATE, ...(s || {}) }; }
async function getSettings(){
  const { [SETTINGS_KEY]: s } = await chrome.storage.local.get(SETTINGS_KEY);
  const account = await getAccount();
  const merged = {
    ...DEFAULT_SETTINGS,
    ...(s || {}),
    profile: { ...DEFAULT_SETTINGS.profile, ...((s && s.profile) || {}) },
    aiProfileDraft: self.WCAIProfile.sanitizeDraft((s && s.aiProfileDraft) || {}),
  };
  // Plan is a cache of a server-verified entitlement, never a user setting.
  merged.plan = account.authenticated && account.aiAccess === true ? 'pro' : 'free';
  if (merged.aiProfileOwnerId && merged.aiProfileOwnerId !== account.userId) {
    merged.aiProfileDraft = self.WCAIProfile.createDraft();
    merged.themes = [...DEFAULT_SETTINGS.themes];
  }
  // Purge the removed "copied/pasted text" setting so no obsolete value lingers.
  delete merged.pasteMode;
  delete merged.onboarded;
  return merged;
}
async function getHistory() {
  const { [HISTORY_KEY]: h } = await chrome.storage.local.get(HISTORY_KEY);
  const account = await getAccount();
  return (Array.isArray(h) ? h : []).filter(row => !row.ownerId || row.ownerId === account.userId);
}
async function getPrompt()  { const { [PROMPT_KEY]: p }   = await chrome.storage.local.get(PROMPT_KEY);   return { ...DEFAULT_PROMPT, ...(p || {}) }; }
async function getAccount() { const { [ACCOUNT_KEY]: a } = await chrome.storage.local.get(ACCOUNT_KEY); return { ...DEFAULT_ACCOUNT, ...(a || {}) }; }

async function setState(next) {
  // typedWords / pastedWords are the authoritative session counters. They are
  // reconciled against the real editor text by the content script (see
  // classifyDelta) and accumulated here, so we simply persist clamped ints.
  const withDerived = {
    ...next,
    ...(next.timer ? {active_intervals:self.WCSessionClock.intervals(next)} : {}),
    progressVersion: Math.max(Date.now(),Number(next.progressVersion||0)+1),
    typedWords: Math.max(0, Math.floor(Number(next.typedWords) || 0)),
    pastedWords: Math.max(0, Math.floor(Number(next.pastedWords) || 0)),
  };
  await chrome.storage.local.set({ [STATE_KEY]: withDerived });
  accountSummaryMemo=null;
  if (withDerived.ownerId && withDerived.startedAt) {try {await queueWritingMetadata(withDerived);} catch (_) {/* Session counters remain durable; retry from the stored state. */}}
  broadcastState(withDerived).catch(() => {});
}
async function setSettings(next) {
  const { [SETTINGS_KEY]: old } = await chrome.storage.local.get(SETTINGS_KEY);
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  if (old && JSON.stringify(old.themes) !== JSON.stringify(next.themes)) {
    const prompt = await getPrompt();
    await setPrompt({ ...prompt, dateKey: null, promptId: null, text: null });
  }
}
async function setPrompt(next)   { await chrome.storage.local.set({ [PROMPT_KEY]: next });   }
async function setAccount(next) {
  const previous = await getAccount();
  if (previous.userId !== next.userId) {
    const running=await getState();
    if(running.active)await stopSession();
    await chrome.storage.local.set({[STATE_KEY]:{...DEFAULT_STATE}});
  }
  if (previous.userId && previous.userId !== next.userId) {
    const { [SETTINGS_KEY]: stored } = await chrome.storage.local.get(SETTINGS_KEY);
    await setSettings({ ...(stored || {}), aiProfileDraft: self.WCAIProfile.createDraft(), aiProfileOwnerId: next.userId || null, themes: [...DEFAULT_SETTINGS.themes],wordGoal:DEFAULT_SETTINGS.wordGoal,profile:{...DEFAULT_SETTINGS.profile},accountPreferencesOwner:null,accountPreferencesRevision:0 });
    next = { ...next, profileSyncEnabled: false, profileSyncedAt: null };
  }
  if (previous.userId !== next.userId || previous.aiAccess !== next.aiAccess) {
    await chrome.storage.local.set({wc_streak_display:null,wc_account_summary:null});
    writingStreakMemo=null;
    accountSummaryMemo=null;
  }
  await chrome.storage.local.set({ [ACCOUNT_KEY]: next });
  if (previous.authenticated !== next.authenticated || previous.aiAccess !== next.aiAccess || previous.userId !== next.userId) {
    await setSettings(await getSettings());
  }
}

// ---------- Supabase account + explicit profile sync ----------

function apiErrorCode(error) {
  if (!error || !error.body) return 'offline';
  const detail = error.body.detail;
  if (detail === 'email_confirmation_required') return 'confirmation_required';
  if (['email_signup_unavailable', 'email_confirmation_not_configured'].includes(detail)) return 'signup_unavailable';
  if (error.status === 429) return 'rate_limited';
  if (error.status === 401 || error.status === 400) return 'invalid_credentials';
  if (detail === 'offline' || error.status === 0) return 'offline';
  return 'request_failed';
}

async function refreshAccount() {
  const current = await getAccount();
  try {
    const user = await self.WCApi.get('/auth/me');
    const next = {
      ...current,
      authenticated: true,
      userId: user.id,
      email: user.email,
      plan: user.plan || null,
      aiAccess: user.ai_access === true,
      features: user.features || {},
      online: true,
    };
    await setAccount(next);
    return next;
  } catch (error) {
    if (error.status === 401) {
      const next = { ...DEFAULT_ACCOUNT, online: true };
      await setAccount(next);
      return next;
    }
    return { ...current, online: false };
  }
}

async function authenticateAccount(mode, email, password) {
  const path = mode === 'signup' ? '/auth/signup' : '/auth/login';
  const result = await self.WCApi.post(path, { email, password });
  if (!result.authenticated) {
    const pending = { ...DEFAULT_ACCOUNT, email: result.user && result.user.email, online: true };
    await setAccount(pending);
    return { account: pending, message: result.message };
  }
  const account = {
    ...DEFAULT_ACCOUNT,
    authenticated: true,
    userId: result.user.id,
    email: result.user.email,
    plan: result.user.plan || null,
    aiAccess: result.user.ai_access === true,
    features: result.user.features || {},
    online: true,
  };
  await setAccount(account);
  return { account, message: result.message };
}

async function cacheWritingProfile(cloud, owner) {
  const current = await getAccount();
  if (current.userId !== owner || !current.authenticated || cloud.user_id !== owner) throw new Error('account_changed');
  const settings = await getSettings();
  const profile = self.WCAIProfile.fromApiProfile(cloud, { promptThemes: settings.themes });
  const next = { ...settings, aiProfileDraft: profile, aiProfileOwnerId: owner, themes: profile.promptThemes };
  await setSettings(next);
  return { profile, settings: next, account: current };
}

async function loadWritingProfile(expectedUserId = null) {
  const account = await refreshAccount();
  if (!account.authenticated) throw new Error('auth_required');
  if (expectedUserId && account.userId !== expectedUserId) throw new Error('account_changed');
  const cloud = await self.WCApi.get('/ai/profile');
  return cacheWritingProfile(cloud, account.userId);
}

async function saveWritingProfile(draft, expectedUserId) {
  const account = await refreshAccount();
  if (!account.authenticated) throw new Error('auth_required');
  if (expectedUserId !== account.userId) throw new Error('account_changed');
  const body = self.WCAIProfile.toApiProfile(draft);
  if (!account.aiAccess) delete body.ai_preferences.prompt_themes;
  const cloud = await self.WCApi.put('/ai/profile', { ...body, expected_user_id: account.userId });
  const result = await cacheWritingProfile(cloud, account.userId);
  const nextAccount = { ...result.account, profileSyncEnabled: true, profileSyncedAt: Date.now() };
  await setAccount(nextAccount);
  return { ...result, account: nextAccount };
}

async function syncAIProfileDraft() {
  const [settings, account] = await Promise.all([getSettings(), refreshAccount()]);
  if (!account.authenticated) throw new Error('auth_required');
  if (settings.aiProfileOwnerId && settings.aiProfileOwnerId !== account.userId) throw new Error('account_changed');
  return saveWritingProfile({ ...settings.aiProfileDraft, promptThemes: settings.themes }, account.userId);
}

async function maybeAutoSyncProfile(profile) {
  const [account, settings] = await Promise.all([getAccount(), getSettings()]);
  if (!account.authenticated || !account.profileSyncEnabled || settings.aiProfileOwnerId !== account.userId) return profile;
  try { return (await saveWritingProfile({ ...profile, promptThemes: settings.themes }, account.userId)).profile; }
  catch (_error) { return { ...profile, syncStatus: 'pending' }; }
}

let changingPlan = false;
async function requestPlanChange(msg) {
  const account = await refreshAccount();
  if (!account.authenticated) return { ok: false, error: 'auth_required', account };
  if (account.userId !== msg.expectedUserId) return { ok: false, error: 'account_changed', account };
  if (msg.confirmed !== true) return { ok: false, error: 'confirmation_required' };
  if (changingPlan) return { ok: false, error: 'request_in_progress' };
  changingPlan = true;
  try {
    const result = await self.WCApi.post('/subscription/change', { target_plan: msg.targetPlan, confirmed: true, expected_user_id: account.userId });
    const url = new URL(result.url);
    const host = result.destination === 'portal' ? 'billing.stripe.com' : 'checkout.stripe.com';
    if (url.protocol !== 'https:' || url.host !== host) throw new Error('invalid_billing_redirect');
    const after = await refreshAccount();
    if (!after.authenticated || after.userId !== account.userId) return { ok: false, error: 'account_changed', account: after };
    await chrome.tabs.create({ url: url.href });
    return { ok: true, opened: true, account: after };
  } catch (error) { return { ok: false, error: typeof error.body?.detail === 'string' ? error.body.detail : 'request_failed' }; }
  finally { changingPlan = false; }
}

async function captureActiveEditor(preferredTabId = null) {
  let tabId = preferredTabId;
  if (!tabId) {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tabs && tabs[0] && tabs[0].id;
  }
  if (!tabId) throw new Error('no_editor');
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, { type: 'CAPTURE_ACTIVE_EDITOR' }, (response) => {
      if (chrome.runtime.lastError) { reject(new Error('no_editor')); return; }
      if (!response || !response.ok) { reject(new Error(response?.error || 'no_editor')); return; }
      resolve(response.text);
    });
  });
}

async function syncQueueEntry(entry) {
  const payload = await self.WCMemoryQueue.readPayload(entry);
  const saved = await self.WCApi.post('/ai/writing-sessions', payload);
  await self.WCMemoryQueue.markSynced(entry.id, saved.id);
  return saved;
}

async function syncOwnedMemoryQueue(account) {
  if (!account.authenticated || !account.aiAccess) throw new Error('ai_access_required');
  const pending = await self.WCMemoryQueue.pendingForOwner(account.userId);
  let synced = 0;
  for (const entry of pending) {
    try { await syncQueueEntry(entry); synced++; }
    catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      break; // Preserve this and later ciphertext entries for a future retry.
    }
  }
  return { synced, status: await self.WCMemoryQueue.status(account.userId) };
}

async function captureAndQueueMemory(lastResult, preferredTabId = null) {
  if (!lastResult || !lastResult.startedAt) throw new Error('no_session');
  const text = await captureActiveEditor(preferredTabId);
  if (text.length > self.WCMemoryQueue.MAX_CHARS) throw new Error('writing_too_large');
  const account = await getAccount();
  const payload = {
    existing_session_ref: String(lastResult.startedAt),
    word_count: (lastResult.typedWords || 0) + (lastResult.pastedWords || 0),
    writing_duration_seconds: Math.min(86400, Math.floor(self.WCSessionClock.read(self.WCSessionClock.forSession(lastResult)).active_ms / 1000)),
    content: text,
    save_to_memory: true,
  };
  const entry = await self.WCMemoryQueue.enqueue(payload, account.authenticated ? account.userId : null);
  const settings = await getSettings();
  await setSettings({ ...settings, aiMemoryLastHandledSession: lastResult.startedAt });
  let saveStatus = 'queued';
  if (account.authenticated && account.aiAccess && account.online) {
    try { await syncQueueEntry(entry); saveStatus = 'synced'; }
    catch (_error) { saveStatus = 'queued'; }
  }
  return {
    saveStatus,
    queue: await self.WCMemoryQueue.status(account.authenticated ? account.userId : null),
    settings: await getSettings(),
  };
}

// ---------- word counting ----------
// Tokenization + session math live in shared/wordcount.js (imported above),
// so the content script, service worker and tests share identical rules.
// Counting happens in the content script (which sees the real editor text);
// the service worker only accumulates the resulting typed/pasted deltas.

// ---------- date helpers (respect user timezone if provided, else local) ----------

function dayKey(ts, tz) {
  const d = new Date(ts);
  try {
    if (tz) {
      // en-CA formats as YYYY-MM-DD reliably.
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(d);
    }
  } catch (_) { /* fall through */ }
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function requestAISuggestion({ currentWriting = '', currentProject = '', mode = 'new_topic', language = 'en', ideaSourceId = null, expectedUserId = null, projectContext = null } = {}) {
  const account = await refreshAccount();
  if (expectedUserId && account.userId !== expectedUserId) {
    return { ok: false, reason: 'account_changed', account };
  }
  if (!account.authenticated || !account.aiAccess || !account.online) {
    const reason = !account.authenticated
      ? 'auth_required'
      : (!account.aiAccess ? 'plan_required' : 'offline');
    return { ok: false, reason, account };
  }
  const payload = { mode, language };
  if(projectContext){
    payload.project_id=projectContext.project_id||null;
    payload.context_scope=['current_project','selected_resources','all_projects','profile_only','none'].includes(projectContext.context_scope)?projectContext.context_scope:'current_project';
    payload.selected_resources=Array.isArray(projectContext.selected_resources)?projectContext.selected_resources.slice(0,200):[];
  }
  const progressRead = sessionChanges.then(() => Promise.all([getSettings(), getHistory(), getState()]));
  sessionChanges = progressRead.then(() => {}, () => {});
  const [settings, history, state] = await progressRead;
  const now = Date.now(), timezone = settings.profile.timezone;
  const completed = self.WCWritingProgress.total(history, now, timezone);
  const summary=await verifiedAccountSummary(true);
  payload.request_id = crypto.randomUUID();
  payload.writing_progress = self.WCWritingProgress.snapshot(settings.wordGoal,
    summary?.dailyWordCount ?? self.WCWritingProgress.withActive(completed, state, timezone, now), summary?.timezone || timezone, now);
  if ((await getAccount()).userId !== account.userId) return { ok: false, reason: 'account_changed', account: await getAccount() };
  if (ideaSourceId) payload.idea_source_id = ideaSourceId;
  const draft = (currentWriting || '').trim().slice(0, 20000);
  if (draft) payload.current_writing = draft;
  const project = (currentProject || '').trim().slice(0, 2000);
  if (project) payload.current_project = project;
  try {
    const suggestion = await self.WCApi.post('/ai/suggestion', payload, { timeout: 60000 });
    return { ok: true, suggestion, account };
  } catch (error) {
    const status = error && error.status;
    if (status === 401 || status === 403) {
      return { ok: false, reason: status === 401 ? 'auth_required' : 'plan_required', account: await refreshAccount() };
    }
    if (status === 429) return { ok: false, reason: 'rate_limited' };
    if (status === 409) return { ok: false, reason: 'progress_stale' };
    if (status === 422) return { ok: false, reason: 'idea_required' };
    return { ok: false, reason: status === 0 ? 'offline' : 'request_failed' };
  }
}

// ---------- session lifecycle ----------

async function startSession(idea = null) {
  const existing=await getState();
  if(existing.active) return existing; // Starting twice never replaces an open or paused session.
  const account = await getAccount();
  const settings = await getSettings();
  const startedAt=Date.now();
  const next = {
    ...DEFAULT_STATE,
    active: true,
    ownerId: account.authenticated ? account.userId : null,
    progressKey: "session:"+crypto.randomUUID(),
    deviceId: await writingDeviceId(),
    lastActivityAt: startedAt,
    startedAt,
    timer: self.WCSessionClock.start(startedAt),
    sessionGoal: Math.max(0, Number(settings.wordGoal) || 0),
    idea: idea ? { id: idea.id, title: idea.title, suggestion: idea.suggestion, mode: idea.mode, questions: idea.questions } : null,
  };
  await setState(next);
  return next;
}

async function stopSession() {
  const state = await getState();
  if (!state.active) return state;
  const endedAt = Date.now();
  const settings = await getSettings();
  const typedWords  = state.typedWords || 0;
  const pastedWords = state.pastedWords || 0;
  const goal = state.sessionGoal || 0;
  const lastResult = {
    ownerId: state.ownerId || null,
    progressKey: state.progressKey,
    deviceId: state.deviceId,
    active_intervals: self.WCSessionClock.intervals({...state,timer:self.WCSessionClock.transition(self.WCSessionClock.forSession(state,endedAt),"ended",endedAt)},endedAt),
    progressVersion: Date.now(),
    startedAt: state.startedAt,
    endedAt,
    timer: self.WCSessionClock.transition(self.WCSessionClock.forSession(state,endedAt),"ended",endedAt),
    typedWords,
    pastedWords,
    sessionGoal: goal,                       // historical goal snapshot
    goalReached: goal > 0 ? typedWords >= goal : false,
    timezone: settings.profile.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    idea: state.idea || null,
  };
  const next = { ...state, active: false, timer:lastResult.timer, endedAt, lastResult };
  await setState(next);
  await appendHistory(lastResult);
  if (lastResult.ownerId) await queueWritingMetadata(lastResult);
  return next;
}

async function pauseOrResumeSession(status) {
  const state=await getState();
  if (!state.active) return state;
  const timer=self.WCSessionClock.transition(self.WCSessionClock.forSession(state),status);
  const next={...state,timer,lastActivityAt:Date.now()};
  await setState(next);
  return next;
}

async function appendHistory(session) {
  const history = await getHistory();
  const words = (session.typedWords || 0) + (session.pastedWords || 0);
  const duration = Math.max(0, (session.endedAt || 0) - (session.startedAt || 0));
  if (words === 0 && duration < 1000) return history;
  const raw=(await chrome.storage.local.get(HISTORY_KEY))[HISTORY_KEY]||[];
  const next = [{ id: session.startedAt || Date.now(), ...session }, ...raw].slice(0, HISTORY_MAX);
  await chrome.storage.local.set({ [HISTORY_KEY]: next });
  return next;
}

async function clearHistory() {
  const state = await getState();
  // The completed-session card is part of the deleted history. Keep an
  // in-progress session, but never leave its previous result behind.
  const next = state.active ? { ...state, lastResult: null } : { ...DEFAULT_STATE };
  const account=await getAccount();
  const before=Date.now();
  const keep=state.active?state.progressKey:null;
  writingStreakMemo=null;accountSummaryMemo=null;
  await chrome.storage.local.set({wc_account_summary:null});
  const pendingClear=await chrome.storage.local.get('wc_progress_clear');
  const rawHistory=(await chrome.storage.local.get(HISTORY_KEY))[HISTORY_KEY]||[];
  const keptHistory=rawHistory.filter(row=>row.ownerId && row.ownerId!==account.userId);
  await chrome.storage.local.set({ [HISTORY_KEY]: keptHistory, [STATE_KEY]: next, [EDITOR_CLEAR_KEY]: before, wc_progress_clear:{...(pendingClear.wc_progress_clear||{}),...(account.userId?{[account.userId]:{before,keep}}:{})}, wc_streak_display:null });
  void flushWritingMetadata();
  await broadcastState(next);
  return next;
}

async function broadcastProgress() {
  try { await chrome.runtime.sendMessage({ type: 'PROGRESS_UPDATE' }); }
  catch (_e) { /* no open popup or dashboard */ }
}

let editorSync = null;
async function syncEditorActivity() {
  if (editorSync) return editorSync;
  editorSync = (async () => {
    const account = await getAccount();
    if (!account.authenticated || !account.userId) return { ok: false };
    const owner = account.userId;
    try {
      let rows=[];
      for(let offset=0;;offset+=1000){const page=await self.WCApi.get('/progress/activity?offset='+offset);rows.push(...page);if(page.length<1000)break;}
      if ((await getAccount()).userId !== owner) return { ok: false };
      accountSummaryMemo=null;
      const history = await getHistory();
      const stored = await chrome.storage.local.get(EDITOR_CLEAR_KEY);
      const clearedAt = Number(stored[EDITOR_CLEAR_KEY] || 0);
      const localKeys=new Set(history.filter(row=>!row.cloudActivityId && row.source!=='editor').map(row=>row.progressKey||'session:'+row.startedAt));
      const state=await getState();if(state.ownerId===owner && state.startedAt)localKeys.add(state.progressKey||'session:'+state.startedAt);
      const imported = rows.filter(row => !localKeys.has(row.client_key) && row.user_id === owner && Date.parse(row.started_at) > clearedAt).map(row => ({
        id: `${row.source==='extension'?'cloud':'editor'}:${row.id}`, source: row.source || 'editor', ownerId: owner, cloudActivityId: row.id,
        startedAt: Date.parse(row.started_at), endedAt: Date.parse(row.started_at) + row.duration_seconds * 1000,
        ...(row.timer?{timer:{status:'ended',active_ms:row.duration_seconds*1000,paused_ms:row.timer.paused_ms||0,changed_at:Date.parse(row.updated_at)}}:{}),
        typedWords: row.typed_words, pastedWords: row.pasted_words, sessionGoal: 0,
      }));
      const rawHistory=(await chrome.storage.local.get(HISTORY_KEY))[HISTORY_KEY]||[];
      const merged = new Map(rawHistory.filter(row => ((!row.cloudActivityId && row.source !== 'editor' && !String(row.id).startsWith('editor:') && !String(row.id).startsWith('cloud:')) || row.ownerId && row.ownerId !== owner)).map(row => [self.WCHistory.sessionKey(row), row]));
      imported.forEach(row => merged.set(self.WCHistory.sessionKey(row), row));
      const next = [...merged.values()]
        .sort((a,b) => b.startedAt-a.startedAt).slice(0,HISTORY_MAX);
      if (JSON.stringify(next) !== JSON.stringify(history)) {
        await chrome.storage.local.set({ [HISTORY_KEY]: next });
        await broadcastProgress();
      }
      return { ok: true };
    } catch (_error) { return { ok: false }; } // offline / migration pending: keep local history
  })();
  try { return await editorSync; } finally { editorSync = null; }
}

async function applyDelta(delta) {
  let state = await getState();
  if(state.active && state.timer?.status==='active' && Date.now()>(state.lastActivityAt||state.startedAt)+300000){await checkpointWritingSession();state=await getState();}
  if (!state.active || state.timer?.status === "paused") return;
  const settings=await getSettings(),now=Date.now();
  if(dayKey(state.startedAt,settings.profile.timezone)!==dayKey(now,settings.profile.timezone)){
    // Activity, not the streak calculator, changes calendar days. Archive only
    // observed words; never invent writing for intervening missed days.
    const finished={...state,active:false,timer:self.WCSessionClock.transition(self.WCSessionClock.forSession(state,now),"ended",now),endedAt:now,progressVersion:Math.max(now,Number(state.progressVersion||0)+1),timezone:settings.profile.timezone};
    await appendHistory(finished);
    if(finished.ownerId)try{await queueWritingMetadata(finished);}catch(_){/* The archived local session is retained. */}
    state={...DEFAULT_STATE,active:true,timer:self.WCSessionClock.start(now),ownerId:state.ownerId,startedAt:now,progressKey:'session:'+now,sessionGoal:Math.max(0,Number(settings.wordGoal)||0),idea:state.idea,lastResult:null};
  }
  const { typedWords, pastedWords } = self.WCWordCount.applyDelta(state, delta || {});
  await setState({ ...state, typedWords, pastedWords, lastActivityAt: now });
}

// ---------- prompt ----------

async function getOrCreateTodaysPrompt() {
  const settings = await getSettings();
  const stored = await getPrompt();
  const tz = settings.profile.timezone;
  const today = dayKey(Date.now(), tz);
  const lang = settings.language === 'es' ? 'es' : 'en';

  if (
    stored.dateKey === today &&
    stored.language === lang &&
    stored.promptId
  ) {
    return stored;
  }

  const pick = self.WCPrompts.pickPrompt(settings.themes, lang, stored.history || []);
  if (!pick) return stored;
  const nextHistory = [pick.id, ...(stored.history || [])].slice(0, PROMPT_HISTORY_MAX);
  const next = {
    dateKey: today,
    language: lang,
    promptId: pick.id,
    text: pick.text,
    theme: pick.theme,
    history: nextHistory,
  };
  await setPrompt(next);
  return next;
}

async function requestAnotherPrompt() {
  const settings = await getSettings();
  const stored = await getPrompt();
  const tz = settings.profile.timezone;
  const today = dayKey(Date.now(), tz);
  const lang = settings.language === 'es' ? 'es' : 'en';

  // Exclude the current prompt id, then the recent history.
  const skip = [stored.promptId, ...(stored.history || [])].filter(Boolean);
  const pick = self.WCPrompts.pickPrompt(settings.themes, lang, skip);
  if (!pick) return stored;
  const nextHistory = [pick.id, ...(stored.history || [])].slice(0, PROMPT_HISTORY_MAX);
  const next = {
    dateKey: today,
    language: lang,
    promptId: pick.id,
    text: pick.text,
    theme: pick.theme,
    history: nextHistory,
  };
  await setPrompt(next);
  return next;
}

// ---------- aggregation for dashboard ----------

/**
 * Return aggregated stats for the given range.
 * range: 'today' | 'week' | 'month' | 'year' | 'all'
 * Returns:
 *   {
 *     range,
 *     totalWords, sessionCount, longestSessionWords,
 *     buckets: [ { key, label, words, sessions } ]  // for chart display
 *     sessions: [ ... recent for this range ... ]
 *   }
 */
async function getStats(range, history = null, settings = null) {
  history = history || await getHistory();
  settings = settings || await getSettings();
  if (settings.plan !== 'pro') range = 'today';
  const tz = settings.profile.timezone;
  const now = Date.now();
  const account=await getAccount();
  if(account.authenticated){
    try{
      const server=await self.WCApi.get('/progress/statistics?range='+encodeURIComponent(range)+'&timezone='+encodeURIComponent(tz||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'));
      if(server.user_id!==account.userId || (await getAccount()).userId!==account.userId)throw new Error('account_changed');
      const bounds=rangeBounds(range,now,server.timezone||tz);
      return {...server,...bounds,sessions:history.filter(row=>row.startedAt>=bounds.start && row.startedAt<bounds.end).slice(0,100),syncStatus:'synced'};
    }catch(_){/* Offline charts remain local, clearly marked as pending. */}
  }

  const running=await getState();
  if(running.active && (!running.ownerId || running.ownerId===account.userId) && !history.some(row=>row.startedAt===running.startedAt))history=[...history,{...running,id:running.startedAt,endedAt:now}];
  const withWords = self.WCWritingProgress.unique(history).map((s) => ({
    ...s,
    _words: self.WCHistory.sessionWords(s),   // typed only; pasted never counts
    _duration: Math.max(0, (s.endedAt || 0) - (s.startedAt || 0)),
    _dayKey: dayKey(s.startedAt, tz),
  }));

  const { start, end } = rangeBounds(range, now, tz);
  const inRange = withWords.filter((s) => s.startedAt >= start && s.startedAt < end);

  const totalWords    = inRange.reduce((sum, s) => sum + s._words, 0);
  const sessionCount  = inRange.length;
  const longestSessionWords = inRange.reduce((m, s) => Math.max(m, s._words), 0);

  const buckets = buildBuckets(range, start, end, inRange, tz);

  return {
    range,
    start, end,
    totalWords,
    sessionCount,
    longestSessionWords,
    buckets,
    sessions: inRange.slice(0, 100),
  };
}

function rangeBounds(range, now, tz) {
  return self.WCDates.rangeBounds(range, now, tz);
}

function buildBuckets(range, start, end, sessions, tz) {
  const pad = (n) => String(n).padStart(2, '0');
  const perDay = (ts) => dayKey(ts, tz);

  if (range === 'today') {
    // Single bucket
    const words = sessions.reduce((s, x) => s + x._words, 0);
    return [{ key: perDay(start), label: perDay(start), words, sessions: sessions.length }];
  }
  if (range === 'week' || range === 'month') {
    return self.WCDates.dayKeysForRange(start, end, tz).map(key => {
      const date = new Date(`${key}T00:00:00Z`);
      const list = sessions.filter(session => session._dayKey === key);
      return { key, label: range === 'week' ? key : String(date.getUTCDate()),
        dow: (date.getUTCDay() + 6) % 7, dayOfMonth: date.getUTCDate(),
        words: list.reduce((sum, session) => sum + session._words, 0), sessions: list.length };
    });
  }
  if (range === 'year') {
    const buckets = [];
    for (let m = 0; m < 12; m++) {
      const monthKey = `${perDay(start).slice(0, 4)}-${pad(m + 1)}`;
      const list = sessions.filter(session => session._dayKey.startsWith(monthKey));
      buckets.push({
        key: monthKey,
        label: monthKey,
        month: m,
        words: list.reduce((sum, s) => sum + s._words, 0),
        sessions: list.length,
      });
    }
    return buckets;
  }
  // all — bucket by month for chart
  const monthSet = new Map();
  sessions.forEach((s) => {
    const key = perDay(s.startedAt).slice(0, 7);
    if (!monthSet.has(key)) monthSet.set(key, { key, label: key, words: 0, sessions: 0 });
    const b = monthSet.get(key);
    b.words += s._words;
    b.sessions += 1;
  });
  return Array.from(monthSet.values()).sort((a, b) => a.key.localeCompare(b.key));
}

// ---------- broadcast ----------

async function broadcastState(state) {
  const settings = await getSettings();
  const payload = buildPopupPayload(state, settings);
  try { await chrome.runtime.sendMessage({ type: 'STATE_UPDATE', payload }); }
  catch (_e) { /* no listener */ }
}

function buildPopupPayload(state, settings) {
  const typedWords  = state.typedWords || 0;
  const pastedWords = state.pastedWords || 0;
  return {
    idea: state.idea || null,
    ownerId: state.ownerId,progressKey:state.progressKey,progressVersion:state.progressVersion,
    active: state.active,
    timer: self.WCSessionClock.forSession(state),
    startedAt: state.startedAt,
    endedAt: state.endedAt,
    typedWords,
    pastedWords,
    totalWords: typedWords + pastedWords,
    sessionGoal: state.sessionGoal || 0,
    langChosen: settings.langChosen,
    proOnboarded: settings.proOnboarded,
    plan: settings.plan || 'free',
    language: settings.language,
    lastResult: state.lastResult,
  };
}

// ---------- message router ----------

// Word edits and lifecycle changes must commit in arrival order, otherwise a
// slower edit/stop can overwrite a deletion or bring cleared history back.
const SESSION_MUTATIONS = new Set(['START_SESSION', 'STOP_SESSION', 'PAUSE_SESSION', 'RESUME_SESSION', 'DELTA', 'CLEAR_HISTORY', 'IMPORT_HISTORY', 'SYNC_EDITOR_ACTIVITY']);
const PROGRESS_READS = new Set(['GET_PROGRESS', 'GET_STATE', 'GET_HISTORY', 'GET_STREAK', 'GET_STATS', 'GET_LOCAL_WRITING_PROGRESS']);
let sessionChanges = Promise.resolve();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handle = async () => {
    try {
      switch (msg?.type) {
        case 'GET_STATE': {
          const state = await getState();
          const settings = await getSettings();
          sendResponse({ ok: true, payload: buildPopupPayload(state, settings) });
          return;
        }
        case 'GET_ALL': {
          const account = await refreshAccount();
          const syncing = sessionChanges.then(syncEditorActivity);
          sessionChanges = syncing.then(() => {});
          await syncing;
          const [state, settings, history, prompt] = await Promise.all([
            getState(), getSettings(), getHistory(), getPrompt(),
          ]);
          sendResponse({ ok: true,
            payload: buildPopupPayload(state, settings),
            settings, history: self.WCHistory.visibleHistory(history,settings.plan,Date.now()), prompt, account,
          });
          return;
        }
        case 'START_SESSION': {
          let idea = null;
          if (msg.suggestionId) {
            try { idea = await self.WCApi.post(`/ai/suggestions/${encodeURIComponent(msg.suggestionId)}/use`, {}); }
            catch (error) { sendResponse({ ok: false, error: apiErrorCode(error) }); return; }
          }
          const state = await startSession(idea);
          const settings = await getSettings();
          sendResponse({ ok: true, payload: buildPopupPayload(state, settings) });
          return;
        }
        case 'PAUSE_SESSION':
        case 'RESUME_SESSION': {
          const state=await pauseOrResumeSession(msg.type==='PAUSE_SESSION'?'paused':'active');
          sendResponse({ok:true,payload:buildPopupPayload(state,await getSettings())});
          return;
        }
        case 'STOP_SESSION': {
          const state = await stopSession();
          await broadcastProgress();
          let settings = await getSettings();
          let memory = null;
          const account = await getAccount();
          if (
            settings.aiMemoryPreference === 'always' &&
            account.authenticated && account.aiAccess &&
            state.lastResult?.startedAt !== settings.aiMemoryLastHandledSession
          ) {
            try { memory = await captureAndQueueMemory(state.lastResult, sender.tab && sender.tab.id); }
            catch (error) { memory = { saveStatus: 'error', error: error.message }; }
            settings = await getSettings();
          }
          sendResponse({ ok: true, payload: buildPopupPayload(state, settings), settings, memory });
          return;
        }
        case 'DELTA': {
          try {
            const source = new URL(sender.url || '');
            if (['https://unoword.app', 'https://www.unoword.app', 'https://unoword.vercel.app'].includes(source.origin) && (source.pathname === '/editor' || source.pathname.startsWith('/editor/'))) { sendResponse({ ok: true }); return; }
          } catch (_error) { /* ordinary extension / fixture sender */ }
          await applyDelta(msg.delta || {});
          sendResponse({ ok: true });
          return;
        }
        case 'GET_SETTINGS': {
          sendResponse({ ok: true, settings: await getSettings() });
          return;
        }
        case 'SET_SETTINGS': {
          const current = await getSettings();
          // Deep-merge nested profile records; the rest is a shallow overlay.
          const patch = { ...(msg.settings || {}) };
          delete patch.plan;
          delete patch.aiProfileOwnerId;
          delete patch.accountPreferencesOwner;delete patch.accountPreferencesRevision;
          const nextProfile = patch.profile
            ? { ...current.profile, ...patch.profile }
            : current.profile;
          const nextAIProfile = patch.aiProfileDraft
            ? self.WCAIProfile.sanitizeDraft({ ...current.aiProfileDraft, ...patch.aiProfileDraft }, Date.now())
            : current.aiProfileDraft;
          const next = { ...current, ...patch, profile: nextProfile, aiProfileDraft: nextAIProfile };
          await setSettings(next);
          const shared={};
          if(patch.wordGoal!=null)shared.daily_goal=patch.wordGoal;
          if(patch.profile?.timezone)shared.timezone=patch.profile.timezone;
          if(patch.language)shared.language=patch.language;
          if(patch.themes)shared.themes=patch.themes;
          if(Object.keys(shared).length)await queueAccountPreferences(shared);
          if (patch.aiProfileDraft) next.aiProfileDraft = await maybeAutoSyncProfile(next.aiProfileDraft);
          const state = await getState();
          broadcastState(state).catch(() => {});
          sendResponse({ ok: true, settings: next });
          return;
        }
        case 'LOAD_MY_PROFILE':
        case 'SAVE_MY_PROFILE': {
          try {
            const result = msg.type === 'LOAD_MY_PROFILE' ? await loadWritingProfile(msg.expectedUserId) : await saveWritingProfile(msg.profile, msg.expectedUserId);
            sendResponse({ ok: true, ...result });
          } catch (error) { sendResponse({ ok: false, error: ['auth_required','account_changed'].includes(error.message) ? error.message : apiErrorCode(error) }); }
          return;
        }
        case 'CHANGE_PLAN': {
          sendResponse(await requestPlanChange(msg)); return;
        }
        case 'GET_AI_PROFILE_DRAFT': {
          const settings = await getSettings();
          sendResponse({ ok: true, profile: settings.aiProfileDraft });
          return;
        }
        case 'SET_AI_PROFILE_DRAFT': {
          const settings = await getSettings();
          const profile = self.WCAIProfile.sanitizeDraft(
            { ...settings.aiProfileDraft, ...(msg.profile || {}) },
            Date.now(),
          );
          const next = { ...settings, aiProfileDraft: profile };
          await setSettings(next);
          const synced = await maybeAutoSyncProfile(profile);
          sendResponse({ ok: true, profile: synced });
          return;
        }
        case 'WRITING_REWARDS': {
          try {
            const owner = await refreshAccount();
            if (!owner.authenticated || owner.userId !== msg.expectedUserId) throw new Error('account_changed');
            let data;
            if (msg.action === 'preferences') {
              data = await self.WCApi.put('/rewards/preferences', {
                ...msg.patch, expected_user_id: owner.userId, revision: msg.revision,
              });
            } else if (msg.action === 'claim') {
              data = await self.WCApi.post('/rewards/celebrations/claim', { expected_user_id: owner.userId });
            } else if (msg.action === 'read') {
              data = await self.WCApi.get('/rewards?language=' + (msg.language === 'es' ? 'es' : 'en'));
            } else throw new Error('invalid_action');
            const current = await getAccount();
            if (!current.authenticated || current.userId !== owner.userId ||
                (msg.action === 'read' && data?.user_id !== owner.userId)) throw new Error('account_changed');
            sendResponse({ ok: true, data });
          } catch (error) {
            sendResponse({ ok: false, error: error.message === 'account_changed' ? 'account_changed' : 'rewards_unavailable' });
          }
          return;
        }
        case 'GET_ACCOUNT': {
          const account = msg.refresh === false ? await getAccount() : await refreshAccount();
          sendResponse({ ok: true, account });
          return;
        }
        case 'ACCOUNT_SECURITY': {
          const routes = { status: '/auth/security', email: '/auth/email/change', resend: '/auth/email/resend', password: '/auth/password/change', recovery: '/auth/recovery' };
          try {
            if (!routes[msg.action]) throw new Error('invalid_action');
            let body = msg.body || {};
            if (!['status', 'recovery'].includes(msg.action)) {
              const owner = await refreshAccount();
              if (!owner.authenticated || owner.userId !== msg.expectedUserId) throw new Error('account_changed');
              body = { ...body, expected_user_id: owner.userId };
            }
            const result = msg.action === 'status' ? await self.WCApi.get(routes.status) : await self.WCApi.post(routes[msg.action], body);
            sendResponse({ ok: true, result });
          } catch (error) {
            const detail = error.body && error.body.detail;
            sendResponse({ ok: false, error: typeof detail === 'string' ? detail : error.message === 'account_changed' ? 'account_changed' : 'security_provider_failed' });
          }
          return;
        }
        case 'AUTH_ACCOUNT': {
          try {
            const result = await authenticateAccount(msg.mode, msg.email, msg.password);
            sendResponse({ ok: true, ...result });
          } catch (error) {
            sendResponse({ ok: false, error: apiErrorCode(error) });
          }
          return;
        }
        case 'LOGOUT_ACCOUNT': {
          try { await self.WCApi.post('/auth/logout'); } catch (_error) { /* clear local metadata regardless */ }
          await setAccount({ ...DEFAULT_ACCOUNT, online: true });
          sendResponse({ ok: true, account: { ...DEFAULT_ACCOUNT, online: true } });
          return;
        }
        case 'SYNC_AI_PROFILE': {
          try {
            const result = await syncAIProfileDraft(msg.enableAutoSync !== false);
            sendResponse({ ok: true, ...result });
          } catch (error) {
            sendResponse({ ok: false, error: error.message === 'auth_required' ? 'auth_required' : apiErrorCode(error) });
          }
          return;
        }
        case 'SAVE_SESSION_TO_AI_MEMORY': {
          try {
            const state = await getState();
            if (msg.always === true) {
              const settings = await getSettings();
              await setSettings({ ...settings, aiMemoryPreference: 'always' });
            }
            const result = await captureAndQueueMemory(state.lastResult, sender.tab && sender.tab.id);
            sendResponse({ ok: true, ...result });
          } catch (error) {
            sendResponse({ ok: false, error: error.message || 'memory_save_failed' });
          }
          return;
        }
        case 'DISMISS_AI_MEMORY': {
          const state = await getState();
          const settings = await getSettings();
          const next = { ...settings, aiMemoryLastHandledSession: state.lastResult?.startedAt || null };
          await setSettings(next);
          sendResponse({ ok: true, settings: next });
          return;
        }
        case 'SET_AI_MEMORY_PREFERENCE': {
          const settings = await getSettings();
          const next = { ...settings, aiMemoryPreference: msg.preference === 'always' ? 'always' : 'ask' };
          await setSettings(next);
          sendResponse({ ok: true, settings: next });
          return;
        }
        case 'GET_MEMORY_QUEUE_STATUS': {
          const account = await getAccount();
          sendResponse({ ok: true, queue: await self.WCMemoryQueue.status(account.authenticated ? account.userId : null) });
          return;
        }
        case 'CLAIM_MEMORY_QUEUE': {
          try {
            const account = await refreshAccount();
            if (!account.authenticated || !account.aiAccess) throw new Error('ai_access_required');
            const claimed = await self.WCMemoryQueue.claimUnowned(account.userId);
            const result = await syncOwnedMemoryQueue(account);
            sendResponse({ ok: true, claimed, ...result });
          } catch (error) {
            sendResponse({ ok: false, error: error.message || apiErrorCode(error) });
          }
          return;
        }
        case 'SYNC_MEMORY_QUEUE': {
          try {
            const account = await refreshAccount();
            const result = await syncOwnedMemoryQueue(account);
            sendResponse({ ok: true, ...result });
          } catch (error) {
            sendResponse({ ok: false, error: error.message || apiErrorCode(error) });
          }
          return;
        }
        case 'DELETE_SYNCED_MEMORY_QUEUE': {
          const account = await getAccount();
          if (!account.authenticated) { sendResponse({ ok: false, error: 'auth_required' }); return; }
          const removed = await self.WCMemoryQueue.removeSynced(account.userId);
          sendResponse({ ok: true, removed, queue: await self.WCMemoryQueue.status(account.userId) });
          return;
        }
        case 'IS_ACTIVE': {
          const state = await getState();
          sendResponse({ ok: true, active: state.active });
          return;
        }
        case 'GET_HISTORY': {
          const [full, settings] = await Promise.all([getHistory(), getSettings()]);
          const plan = settings.plan || 'free';
          const now = Date.now();
          const visible = self.WCHistory.visibleHistory(full, plan, now);
          sendResponse({
            ok: true,
            history: visible,
            plan,
            totalCount: full.length,
            hasMore: visible.length < full.length,
          });
          return;
        }
        case 'SYNC_DEVICE_PROGRESS': {
          await adoptDeviceWritingHistory();
          const display=await verifiedWritingStreak(true);
          sendResponse({ok:true,streakDisplay:display});return;
        }
        case 'GET_STREAK': {
          const [full, settings] = await Promise.all([getHistory(), getSettings()]);
          const display = await verifiedWritingStreak();
          sendResponse({ ok: true, streak: display.displayedStreak, streakDisplay: display });
          return;
        }
        case 'GET_PROGRESS': {
          if (msg.refreshAccount) await refreshAccount();
          const summary=await verifiedAccountSummary(!!msg.refreshStreak);
          const [state, settings, history] = await Promise.all([getState(), getSettings(), getHistory()]);
          const range = msg.range || 'today';
          const visible = self.WCHistory.visibleHistory(history, settings.plan, Date.now());
          const today=await getStats('today',history,settings);
          const stats=range==='today'?today:await getStats(range,history,settings);
          const streakDisplay=Number.isFinite(summary?.displayedStreak)?summary:await verifiedWritingStreak(!!msg.refreshStreak);
          sendResponse({ ok: true, payload: buildPopupPayload(state, settings),
            settings,
            accountSummary: summary,
            today,
            stats,
            streak: streakDisplay.displayedStreak,
            streakDisplay,
            history: visible, plan: settings.plan, hasMore: visible.length < history.length });
          return;
        }
        case 'EXPORT_HISTORY': {
          const [full, settings] = await Promise.all([getHistory(), getSettings()]);
          if ((settings.plan || 'free') !== 'pro') { sendResponse({ ok: false, error: 'pro_only' }); return; }
          sendResponse({ ok: true, csv: self.WCHistory.toCSV(full), count: full.length });
          return;
        }
        case 'IMPORT_HISTORY': {
          const settings = await getSettings();
          if ((settings.plan || 'free') !== 'pro') { sendResponse({ ok: false, error: 'pro_only' }); return; }
          const records = Array.isArray(msg.records) ? msg.records : [];
          const mode = msg.mode === 'replace' ? 'replace' : 'merge';
          const existing = await getHistory();
          const next = mode === 'replace'
            ? records.slice().sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
            : self.WCHistory.mergeHistory(existing, records);
          const capped = next.slice(0, HISTORY_MAX);
          const state = await getState();
          const nextState = mode === 'replace' ? (state.active ? { ...state, lastResult: null } : { ...DEFAULT_STATE }) : state;
          await chrome.storage.local.set({ [HISTORY_KEY]: capped, [STATE_KEY]: nextState });
          await broadcastProgress();
          sendResponse({ ok: true, history: capped, count: capped.length });
          return;
        }
        case 'CLEAR_HISTORY': {
          await clearHistory();
          await broadcastProgress();
          sendResponse({ ok: true, history: [] });
          return;
        }
        case 'GET_PROMPT': {
          const prompt = await getOrCreateTodaysPrompt();
          sendResponse({ ok: true, prompt });
          return;
        }
        case 'GET_AI_SUGGESTION': {
          const settings = await getSettings();
          const result = await requestAISuggestion({
            currentWriting: msg.currentWriting || '',
            currentProject: msg.currentProject || '',
            mode: msg.mode || 'new_topic', language: msg.language || settings.language || 'en', ideaSourceId: msg.ideaSourceId || null,
            expectedUserId: msg.expectedUserId || null,
            projectContext:msg.projectContext||null,
          });
          sendResponse(result);
          return;
        }
        case 'GET_ACTIVE_WRITING': {
          try { sendResponse({ ok: true, text: (await captureActiveEditor()).slice(0, 20000) }); }
          catch (_error) { sendResponse({ ok: false, error: 'no_editor' }); }
          return;
        }
        case 'GET_AI_IDEAS': {
          try {
            const [ideas, options] = await Promise.all([self.WCApi.get('/ai/ideas'), self.WCApi.get('/ai/idea-options')]);
            sendResponse({ ok: true, ideas, options });
          } catch (error) { sendResponse({ ok: false, error: apiErrorCode(error) }); }
          return;
        }
        case 'SAVE_AI_IDEA': {
          try {
            const idea = await self.WCApi.put(`/ai/suggestions/${encodeURIComponent(msg.suggestionId)}/save`, {});
            sendResponse({ ok: true, idea });
          } catch (error) { sendResponse({ ok: false, error: apiErrorCode(error) }); }
          return;
        }
        case 'SEND_AI_FEEDBACK': {
          try {
            const body = { suggestion_id: msg.suggestionId, helpful: !!msg.helpful };
            if (msg.reason) body.reason = msg.reason;
            if (msg.note) body.note = String(msg.note).slice(0, 2000);
            const feedback = await self.WCApi.post('/ai/feedback', body);
            sendResponse({ ok: true, feedback });
          } catch (error) {
            sendResponse({ ok: false, error: apiErrorCode(error) });
          }
          return;
        }
        case 'ANOTHER_PROMPT': {
          const prompt = await requestAnotherPrompt();
          sendResponse({ ok: true, prompt });
          return;
        }
        case 'GET_STATS': {
          await syncEditorActivity();
          const summary=await verifiedAccountSummary();
          const stats = await getStats(msg.range || 'today');
          if((msg.range||'today')==='today' && Number.isFinite(summary?.dailyWordCount))stats.totalWords=summary.dailyWordCount;
          sendResponse({ ok: true, stats, accountSummary:summary });
          return;
        }
        case 'SYNC_EDITOR_ACTIVITY': {
          sendResponse(await syncEditorActivity()); return;
        }
        case 'GET_LOCAL_WRITING_PROGRESS': {
          const account=await getAccount();
          if (!account.authenticated) { sendResponse({ok:false});return; }
          const history=await getHistory();
          const state = await getState();
          const local = history.filter(row => !row.cloudActivityId && row.source!=='editor' && !String(row.id).startsWith('editor:') && !String(row.id).startsWith('cloud:')).map(row => ({
            id:String(row.id || row.startedAt),startedAt:row.startedAt,typedWords:row.typedWords || 0,
          }));
          if (state.active) local.push({id:String(state.startedAt),startedAt:state.startedAt,typedWords:state.typedWords || 0});
          sendResponse({ok:true,ownerId:account.userId,sessions:local});return;
        }
        case 'CAPTURE_STUDIO_THOUGHT': {
          const current = await getAccount();
          // Only the extension popup can create a card. Never take a page URL,
          // tab selection or text from a content script as an implicit source.
          if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup/popup.html') ||
              !current.authenticated || !current.aiAccess || !current.userId ||
              current.userId !== msg.owner || typeof msg.body !== 'string' ||
              !msg.body.trim() || msg.body.length > 20000 || !/^[0-9a-f-]{36}$/i.test(msg.id)) {
            sendResponse({ok:false}); return;
          }
          try {
            const result = await self.WCApi.post('/workspace/ideas/batch', {
              expected_user_id:current.userId, project_id:null, cards:[{id:msg.id, body:msg.body}]
            });
            const after = await getAccount();
            sendResponse({ok:after.authenticated && after.userId === current.userId &&
              result.user_id === current.userId && result.count === 1});
          } catch { sendResponse({ok:false}); }
          return;
        }
        case 'GET_PROJECT_WORKSPACE':
        case 'GET_PROJECT_RESOURCES':
        case 'SET_ACTIVE_PROJECT': {
          try {
            const account=await getAccount();
            if(!account.authenticated||!account.aiAccess||!msg.expectedUserId||account.userId!==msg.expectedUserId)throw Error('account_changed');
            const path=msg.type==='GET_PROJECT_RESOURCES'?'/workspace/projects/resources?expected_user_id='+account.userId:'/workspace/projects';
            const value=msg.type==='SET_ACTIVE_PROJECT'?await self.WCApi.put('/workspace/projects/active',{
              expected_user_id:account.userId,project_id:msg.projectId||null,revision:msg.revision,mutation_id:crypto.randomUUID(),last_documents:{}
            }):await self.WCApi.get(path);
            if(value?.user_id&&value.user_id!==account.userId)throw Error('account_changed');
            if((await getAccount()).userId!==account.userId)throw Error('account_changed');
            sendResponse({ok:true,value,ownerId:account.userId});
          } catch(error){sendResponse({ok:false,error:error.message==='account_changed'?'account_changed':apiErrorCode(error)})}
          return;
        }
        case 'OPEN_PROJECTS':
        case 'OPEN_GUIDED_PROFILE': {
          await chrome.tabs.create({url:msg.type==='OPEN_PROJECTS'?'https://unoword.app/projects':'https://unoword.app/editor?profile=1'});
          sendResponse({ok:true});return;
        }
        case 'OPEN_WRITING_EDITOR': {
          const settings = await getSettings();
          const url = new URL('https://unoword.app/editor');
          if (settings.wordGoal) url.searchParams.set('goal', String(settings.wordGoal));
          if (settings.profile.timezone) url.searchParams.set('timezone', settings.profile.timezone);
          await chrome.tabs.create({ url: url.href });
          sendResponse({ ok: true }); return;
        }
        case 'OPEN_DASHBOARD': {
          // Deprecated: Progress now renders inside the popup. Never open a tab.
          sendResponse({ ok: false, error: 'deprecated_in_popup' });
          return;
        }
        default:
          sendResponse({ ok: false, error: 'unknown_message' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  };
  if (SESSION_MUTATIONS.has(msg?.type) || PROGRESS_READS.has(msg?.type)) sessionChanges = sessionChanges.then(handle, handle);
  else handle();
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  const state    = await getState();
  const settings = await getSettings();
  await chrome.storage.local.set({
    [STATE_KEY]: state,
    [SETTINGS_KEY]: settings,
    [ACCOUNT_KEY]: await getAccount(),
  });
});


// Persistent metadata outbox. It is independent of the visible history window
// and of subscription status. Losing connectivity never discards pending days.
let writingMetadataChanges=Promise.resolve(),writingMetadataFlush=null,writingStreakMemo=null;
async function queueWritingMetadata(row){
 if(row.cloudActivityId || String(row.id).startsWith('editor:') || String(row.id).startsWith('cloud:'))return;
 const data=self.WCCloudProgress.session(row,Date.now());if(!data)return;
 const next=writingMetadataChanges.then(async()=>{
  const stored=await chrome.storage.local.get(['wc_progress_outbox','wc_progress_acked']);
  if (((stored.wc_progress_acked||{})[row.ownerId]||{})[data.key]>=data.sequence)return;
  const outbox=stored.wc_progress_outbox||{};const owner=outbox[row.ownerId]||{};
  if(!owner[data.key]||owner[data.key].sequence<data.sequence)owner[data.key]=data;outbox[row.ownerId]=owner;
  await chrome.storage.local.set({wc_progress_outbox:outbox});
 });writingMetadataChanges=next.catch(()=>{});await next;
 scheduleWritingMetadata();
}
let writingMetadataTimer=null;
function scheduleWritingMetadata(){
 if(writingMetadataTimer)return;
 writingMetadataTimer=setTimeout(()=>{writingMetadataTimer=null;void flushWritingMetadata();},2500);
}
async function flushWritingMetadata(){
 if(writingMetadataFlush)return writingMetadataFlush;
 writingMetadataFlush=(async()=>{
  await writingMetadataChanges;
  const account=await getAccount();if(!account.authenticated||!account.userId||account.online===false)return false;
  const owner=account.userId;
  const clearState=(await chrome.storage.local.get('wc_progress_clear')).wc_progress_clear||{};
  if(clearState[owner]){
   await self.WCApi.post('/progress/clear',{expected_user_id:owner,before:new Date(clearState[owner].before || clearState[owner]).toISOString(),keep_extension_key:clearState[owner].keep || null,confirmed:true});
   const stored=(await chrome.storage.local.get('wc_progress_clear')).wc_progress_clear||{};
   if(JSON.stringify(stored[owner])===JSON.stringify(clearState[owner]))delete stored[owner];await chrome.storage.local.set({wc_progress_clear:stored});
  }
  const stored=await chrome.storage.local.get('wc_progress_outbox');
  const items=Object.values((stored.wc_progress_outbox||{})[owner]||{}).slice(0,500);
  if(!items.length)return true;
  if((await getAccount()).userId!==owner)return false;
  await self.WCApi.post('/progress/sessions',{expected_user_id:owner,sessions:items});
  // Remove only exact sent revisions; newer offline/typing snapshots survive.
  const remove=writingMetadataChanges.then(async()=>{
   const latest=await chrome.storage.local.get(['wc_progress_outbox','wc_progress_acked']);const outbox=latest.wc_progress_outbox||{};
   const rows=outbox[owner]||{};const acked=latest.wc_progress_acked||{};const ownerAcks=acked[owner]||{};
   for(const item of items)ownerAcks[item.key]=item.sequence;acked[owner]=Object.fromEntries(Object.entries(ownerAcks).sort((a,b)=>b[1]-a[1]).slice(0,1000));
   for(const item of items)if(rows[item.key]?.sequence===item.sequence)delete rows[item.key];
   outbox[owner]=rows;await chrome.storage.local.set({wc_progress_outbox:outbox,wc_progress_acked:acked});
  });writingMetadataChanges=remove.catch(()=>{});await remove;writingStreakMemo=null;accountSummaryMemo=null;return true;
 })().catch(()=>false).finally(()=>{writingMetadataFlush=null;});return writingMetadataFlush;
}
async function adoptDeviceWritingHistory(){
 const account=await refreshAccount();if(!account.authenticated)throw new Error('auth_required');
 const history=await getHistory();const next=[];
 for(const row of history){
  if(row.cloudActivityId||String(row.id).startsWith('cloud:')||String(row.id).startsWith('editor:')||row.source==='editor'||row.ownerId&&row.ownerId!==account.userId){next.push(row);continue;}
  const owned={...row,ownerId:account.userId,progressKey:row.progressKey||'session:'+row.startedAt,progressVersion:row.progressVersion||Date.now()};
  next.push(owned);await queueWritingMetadata(owned);
 }
 await chrome.storage.local.set({[HISTORY_KEY]:next});
 const state=await getState();if(state.active&&!state.ownerId)await setState({...state,ownerId:account.userId,progressKey:'session:'+state.startedAt});
 await flushWritingMetadata();
}
async function verifiedWritingStreak(force=false){
 const account=await getAccount();const settings=await getSettings();
 const timezone=settings.profile.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
 if(!account.authenticated)return {displayedStreak:null,hasUnlimitedStreakAccess:false,streakLimitReached:false,signInRequired:true};
 if(!force&&writingStreakMemo&&writingStreakMemo.user_id===account.userId&&writingStreakMemo.timezone===timezone&&Date.now()-writingStreakMemo.fetchedAt<10000)return writingStreakMemo;
 try{
  const state=await getState();if(state.ownerId===account.userId && state.active)await checkpointWritingSession();
  await flushWritingMetadata();
  const display=await self.WCApi.get('/progress/streak?timezone='+encodeURIComponent(timezone));
  if((await getAccount()).userId!==account.userId||display.user_id!==account.userId)throw new Error('account_changed');
  writingStreakMemo={...display,fetchedAt:Date.now()};await chrome.storage.local.set({wc_streak_display:display});return writingStreakMemo;
 }catch(_){
  const cached=(await chrome.storage.local.get('wc_streak_display')).wc_streak_display;
  return self.WCCloudProgress.cached(cached,account.userId,account.aiAccess===true,timezone,Date.now())||{displayedStreak:null,hasUnlimitedStreakAccess:false,streakLimitReached:false,unavailable:true};
 }
}
if(chrome.alarms){
 chrome.alarms.create('unoword-writing-metadata',{periodInMinutes:1});
 chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name==='unoword-writing-metadata')void checkpointWritingSession().then(flushWritingMetadata);});
}


async function writingDeviceId(){
 const stored=await chrome.storage.local.get('wc_writing_device');
 if(stored.wc_writing_device)return stored.wc_writing_device;
 const id=crypto.randomUUID();await chrome.storage.local.set({wc_writing_device:id});return id;
}
async function checkpointWritingSession(){
 const state=await getState();
 if(!state.active || !state.ownerId)return;
 // Paused clocks do not change. Keep the alarm's outbox flush, but avoid
 // creating a new identical revision and cloud write every idle minute.
 if(state.timer && state.timer.status!=='active')return;
 const deadline=(state.lastActivityAt || state.startedAt)+300000;
 const timer=state.timer?.status==='active' && Date.now()>deadline
  ? self.WCSessionClock.transition(self.WCSessionClock.forSession(state),'paused',deadline):state.timer;
 await setState({...state,timer});
}
let accountSummaryMemo=null,accountSummaryRequest=null;
async function verifiedAccountSummary(force=false){
 let account=await getAccount();if(!account.authenticated)return null;
 if(!force && accountSummaryMemo?.user_id===account.userId && accountSummaryMemo.reportingDate===dayKey(Date.now(),accountSummaryMemo.timezone) && Date.now()-accountSummaryMemo.fetchedAt<10000)return accountSummaryMemo;
 if(accountSummaryRequest)return accountSummaryRequest;
 accountSummaryRequest=(async()=>{
  const owner=account.userId;
  try{
   account=await refreshAccount();if(account.userId!==owner || !account.authenticated)return null;
   await syncAccountPreferences();
   await checkpointWritingSession();
   const flushed=await flushWritingMetadata();
   const settings=await getSettings();
   const timezone=settings.profile.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
   const result=await self.WCApi.get('/progress/summary?timezone='+encodeURIComponent(timezone));
   if((await getAccount()).userId!==owner || result.user_id!==owner)return null;
   const stored=await chrome.storage.local.get('wc_progress_outbox');
   const pending=Object.keys((stored.wc_progress_outbox||{})[owner]||{}).length>0;
   const conflict=(await chrome.storage.local.get('wc_preference_conflict')).wc_preference_conflict;
   const summary={...result,syncStatus:conflict?.owner===owner?'settings_conflict':!flushed||pending?'pending':'synced',fetchedAt:Date.now()};
   accountSummaryMemo=summary;await chrome.storage.local.set({wc_account_summary:summary});return summary;
  }catch(_){
   const cached=(await chrome.storage.local.get('wc_account_summary')).wc_account_summary;
   if((await getAccount()).userId!==owner)return null;
   if(cached?.user_id!==owner)return {user_id:owner,syncStatus:'error'};
   const settings=await getSettings();
   const tz=settings.profile.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
   if(cached.timezone!==tz || cached.reportingDate!==dayKey(Date.now(),tz))return {user_id:owner,syncStatus:'offline'};
   const safe={...cached,syncStatus:'offline',displayedStreak:account.aiAccess?cached.displayedStreak:Math.min(cached.displayedStreak,7)};
   if(!account.aiAccess){delete safe.longestStreak;delete safe.milestones;}
   return safe;
  }
 })().finally(()=>{accountSummaryRequest=null;});return accountSummaryRequest;
}
let preferenceSync=null;
async function syncAccountPreferences(){
 if(preferenceSync)return preferenceSync;
 preferenceSync=(async()=>{
  const account=await getAccount();if(!account.authenticated)return;
  const owner=account.userId;
  let remote=await self.WCApi.get('/progress/preferences');
  if(remote.user_id!==owner || (await getAccount()).userId!==owner)return;
  const stored=await chrome.storage.local.get(['wc_preference_pending','wc_settings']);
  const pending=(stored.wc_preference_pending||{})[owner];
  const settings=await getSettings();
  const patch=pending?.patch || (remote.revision===0?{daily_goal:settings.wordGoal,timezone:settings.profile.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',language:settings.language||'en',themes:settings.themes}:null);
  if(patch){
   let conflicted=false;
   try{remote=await self.WCApi.put('/progress/preferences',{expected_user_id:owner,revision:pending?.revision??remote.revision,...patch});}
   catch(error){if(error.status===409 && error.body?.detail?.current){remote=error.body.detail.current;conflicted=true;await chrome.storage.local.set({wc_preference_conflict:{owner,requested:patch,current:remote}});}else throw error;}
   if((await getAccount()).userId!==owner)return;
   const latest=(await chrome.storage.local.get('wc_preference_pending')).wc_preference_pending||{};
   if(JSON.stringify(latest[owner])===JSON.stringify(pending))delete latest[owner];
   else if(!conflicted && latest[owner]?.revision===(pending?.revision??0))latest[owner]={...latest[owner],revision:remote.revision};
   await chrome.storage.local.set({wc_preference_pending:latest});
  }
  if((await getAccount()).userId!==owner)return;
  const stillPending=(await chrome.storage.local.get('wc_preference_pending')).wc_preference_pending||{};
  if(stillPending[owner])return;
  // Cloud adoption bypasses SET_SETTINGS and cannot requeue an older value.
  const local=await getSettings();
  await setSettings({...local,wordGoal:remote.daily_goal,language:remote.language,themes:remote.themes||local.themes,profile:{...local.profile,timezone:remote.timezone||local.profile.timezone},accountPreferencesOwner:owner,accountPreferencesRevision:remote.revision});
 })().finally(()=>{preferenceSync=null;});return preferenceSync;
}
async function queueAccountPreferences(patch){
 const account=await getAccount();if(!account.authenticated)return;
 const owner=account.userId,settings=await getSettings();
 const stored=(await chrome.storage.local.get('wc_preference_pending')).wc_preference_pending||{};
 stored[owner]={revision:stored[owner]?.revision??(settings.accountPreferencesOwner===owner?settings.accountPreferencesRevision:0),patch:{...stored[owner]?.patch,...patch}};
 await chrome.storage.local.set({wc_preference_pending:stored,wc_preference_conflict:null});accountSummaryMemo=null;
 void syncAccountPreferences().catch(()=>{});
}
