import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getStoredNotificationPreferences,
  saveNotificationPreferences,
  getStoredAppPreferences,
  saveAppPreferences,
  getReadNotificationIds,
  markNotificationRead,
  markAllNotificationsRead,
  clearReadNotifications,
  onNotificationsUpdated,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_APP_PREFS,
} from "../lib/notification-storage";

describe("Settings & Notifications Storage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("returns default notification preferences when storage is empty", () => {
    const prefs = getStoredNotificationPreferences();
    expect(prefs).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(prefs.notifyAnalysisCompleted).toBe(true);
    expect(prefs.notifyHighRisk).toBe(true);
  });

  it("saves and retrieves updated notification preferences", () => {
    const updated = {
      ...DEFAULT_NOTIFICATION_PREFS,
      notifyAnalysisCompleted: false,
      notifyPrEvents: false,
    };
    saveNotificationPreferences(updated);

    const retrieved = getStoredNotificationPreferences();
    expect(retrieved.notifyAnalysisCompleted).toBe(false);
    expect(retrieved.notifyPrEvents).toBe(false);
    expect(retrieved.notifyHighRisk).toBe(true);
  });

  it("returns default application preferences when storage is empty", () => {
    const prefs = getStoredAppPreferences();
    expect(prefs).toEqual(DEFAULT_APP_PREFS);
    expect(prefs.activityLimit).toBe(25);
    expect(prefs.graphChangedOnlyDefault).toBe(false);
  });

  it("persists application preferences correctly", () => {
    saveAppPreferences({
      theme: "dark",
      activityLimit: 50,
      graphChangedOnlyDefault: true,
    });

    const prefs = getStoredAppPreferences();
    expect(prefs.theme).toBe("dark");
    expect(prefs.activityLimit).toBe(50);
    expect(prefs.graphChangedOnlyDefault).toBe(true);
  });

  it("manages read notification IDs with local persistence", () => {
    expect(getReadNotificationIds().size).toBe(0);

    markNotificationRead("notif-1");
    markNotificationRead("notif-2");

    const readSet = getReadNotificationIds();
    expect(readSet.has("notif-1")).toBe(true);
    expect(readSet.has("notif-2")).toBe(true);
    expect(readSet.has("notif-3")).toBe(false);
    expect(readSet.size).toBe(2);
  });

  it("marks all notifications as read in batch", () => {
    markAllNotificationsRead(["act-101", "act-102", "act-103"]);

    const readSet = getReadNotificationIds();
    expect(readSet.size).toBe(3);
    expect(readSet.has("act-101")).toBe(true);
    expect(readSet.has("act-102")).toBe(true);
    expect(readSet.has("act-103")).toBe(true);
  });

  it("clears read notifications correctly", () => {
    markNotificationRead("act-1");
    expect(getReadNotificationIds().size).toBe(1);

    clearReadNotifications();
    expect(getReadNotificationIds().size).toBe(0);
  });

  it("dispatches custom event on notification updates for reactive cross-component sync", () => {
    const listener = vi.fn();
    const unsubscribe = onNotificationsUpdated(listener);

    markNotificationRead("test-id");
    expect(listener).toHaveBeenCalledTimes(1);

    clearReadNotifications();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    markNotificationRead("another-id");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
