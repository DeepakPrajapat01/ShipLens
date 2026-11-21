/**
 * Client-side persistence for notifications read state and user application preferences.
 * Note: AI ChangeGuard's backend serves real events via GET /api/v1/dashboard/activity,
 * but does not yet maintain a mutable server-side read/unread state or user preference store.
 * Local browser storage provides session state until server-side preference persistence is added.
 */

const READ_NOTIFICATIONS_KEY = "cg_read_notification_ids";
const NOTIFICATION_PREFS_KEY = "cg_notification_preferences";
const APP_PREFS_KEY = "cg_application_preferences";
const NOTIFICATION_CHANGE_EVENT = "cg_notifications_updated";

export interface NotificationPreferences {
  notifyAnalysisCompleted: boolean;
  notifyAnalysisFailed: boolean;
  notifyHighRisk: boolean;
  notifyPrEvents: boolean;
  notifySecurity: boolean;
}

export interface AppPreferences {
  theme: "dark" | "light" | "system";
  activityLimit: number;
  graphChangedOnlyDefault: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  notifyAnalysisCompleted: true,
  notifyAnalysisFailed: true,
  notifyHighRisk: true,
  notifyPrEvents: true,
  notifySecurity: true,
};

export const DEFAULT_APP_PREFS: AppPreferences = {
  theme: "system",
  activityLimit: 25,
  graphChangedOnlyDefault: false,
};

function dispatchChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NOTIFICATION_CHANGE_EVENT));
  }
}

export function onNotificationsUpdated(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NOTIFICATION_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(NOTIFICATION_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getReadNotificationIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(READ_NOTIFICATIONS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

export function markNotificationRead(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    const set = getReadNotificationIds();
    set.add(id);
    localStorage.setItem(READ_NOTIFICATIONS_KEY, JSON.stringify(Array.from(set)));
    dispatchChange();
  } catch {
    // Storage quota or privacy restriction
  }
}

export function markAllNotificationsRead(ids: string[]): void {
  if (typeof window === "undefined" || !ids.length) return;
  try {
    const set = getReadNotificationIds();
    ids.forEach((id) => set.add(id));
    localStorage.setItem(READ_NOTIFICATIONS_KEY, JSON.stringify(Array.from(set)));
    dispatchChange();
  } catch {
    // Storage quota or privacy restriction
  }
}

export function clearReadNotifications(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(READ_NOTIFICATIONS_KEY);
    dispatchChange();
  } catch {
    // Storage quota or privacy restriction
  }
}

export function getStoredNotificationPreferences(): NotificationPreferences {
  if (typeof window === "undefined") return DEFAULT_NOTIFICATION_PREFS;
  try {
    const raw = localStorage.getItem(NOTIFICATION_PREFS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    return { ...DEFAULT_NOTIFICATION_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage quota or privacy restriction
  }
}

export function getStoredAppPreferences(): AppPreferences {
  if (typeof window === "undefined") return DEFAULT_APP_PREFS;
  try {
    const raw = localStorage.getItem(APP_PREFS_KEY);
    if (!raw) return DEFAULT_APP_PREFS;
    return { ...DEFAULT_APP_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_APP_PREFS;
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(APP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage quota or privacy restriction
  }
}

