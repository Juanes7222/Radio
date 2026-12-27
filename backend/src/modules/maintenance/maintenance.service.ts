import type { MaintenanceStatus, MobileUpdatePolicy } from "@radio/types";
import { getBooleanSetting, getNumberSetting, getTextSetting } from "../settings/settings.cache";

export function readMobileUpdatePolicy(): MobileUpdatePolicy {
  return {
    androidReleased: getNumberSetting("mobile.androidReleased"),
    androidPrayer: getNumberSetting("mobile.androidPrayer"),
    androidFeedback: getNumberSetting("mobile.androidFeedback"),
    iosPrayer: getTextSetting("mobile.iosPrayer"),
    iosFeedback: getTextSetting("mobile.iosFeedback"),
  };
}

/**
 * The whole screen in one read, resolved through the settings cache: a value
 * saved from the panel is visible on the next request, without a restart.
 */
export function readMaintenanceStatus(): MaintenanceStatus {
  return {
    enabled: getBooleanSetting("maintenance.enabled"),
    title: getTextSetting("maintenance.title"),
    message: getTextSetting("maintenance.message"),
    footerNote: getTextSetting("maintenance.footerNote"),
  };
}
