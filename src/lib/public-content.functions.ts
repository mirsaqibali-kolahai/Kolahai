import { createServerFn } from "@tanstack/react-start";

export const getPublicBusinessSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicBusinessSettingsData } = await import("./public-content.server");
  return getPublicBusinessSettingsData();
});

export const getLatestWaterQualityReport = createServerFn({ method: "GET" }).handler(async () => {
  const { getLatestWaterQualityReportData } = await import("./public-content.server");
  return getLatestWaterQualityReportData();
});
