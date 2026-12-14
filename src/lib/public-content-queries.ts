import { queryOptions } from "@tanstack/react-query";
import { getLatestWaterQualityReport, getPublicBusinessSettings } from "./public-content.functions";

export const publicBusinessSettingsQuery = queryOptions({
  queryKey: ["public-business-settings"],
  queryFn: () => getPublicBusinessSettings(),
});

export const latestWaterQualityReportQuery = queryOptions({
  queryKey: ["public-water-quality-report"],
  queryFn: () => getLatestWaterQualityReport(),
});
