import { createServerFn } from "@tanstack/react-start";

export const getPublicBusinessSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicBusinessSettingsData } = await import("./public-content.server");
  try {
    return await getPublicBusinessSettingsData();
  } catch (error) {
    console.error("Public business settings failed", error);
    return { fssai_license_number: "", customer_support_phone: "" };
  }
});

export const getLatestWaterQualityReport = createServerFn({ method: "GET" }).handler(async () => {
  const { getLatestWaterQualityReportData } = await import("./public-content.server");
  return getLatestWaterQualityReportData();
});
