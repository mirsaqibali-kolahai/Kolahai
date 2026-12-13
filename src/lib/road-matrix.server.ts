import { z } from "zod";
import type { Point } from "./route";
import type { RoadLeg } from "./delivery-planner";

const elementSchema = z.object({
  originIndex: z.number().int().nonnegative().default(0), destinationIndex: z.number().int().nonnegative().default(0),
  status: z.object({ code: z.number().optional() }).optional(), condition: z.string().optional(),
  distanceMeters: z.number().nonnegative().optional(), duration: z.string().optional(),
});

export async function roadMatrix(points: readonly Point[]): Promise<(RoadLeg | null)[][]> {
  const key = process.env['GOOGLE_MAPS_API_KEY'];
  const appKey = process.env['LOVABLE_API_KEY'];
  if (!key || !appKey) throw new Error("Connect Google Maps before preparing routes.");
  if (points.length > 101) throw new Error("Delivery batch exceeds the safe road-distance calculation size.");
  const matrix: (RoadLeg | null)[][] = points.map(() => points.map(() => null));
  const chunks: { from: number; to: number }[] = [];
  for (let from = 0; from < points.length; from += 25) for (let to = 0; to < points.length; to += 25) chunks.push({ from, to });
  const waypoint = (p: Point) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });
  // Two bounded requests at a time; each matrix cell is requested only once per generation.
  for (let i = 0; i < chunks.length; i += 2) {
    await Promise.all(chunks.slice(i, i + 2).map(async ({ from, to }) => {
      const response = await fetch("https://connector-gateway.lovable.dev/google_maps/routes/distanceMatrix/v2:computeRouteMatrix", {
        method: "POST", signal: AbortSignal.timeout(30000),
        headers: { Authorization: `Bearer ${appKey}`, "X-Connection-Api-Key": key, "Content-Type": "application/json", "X-Goog-FieldMask": "originIndex,destinationIndex,status,condition,distanceMeters,duration" },
        body: JSON.stringify({ origins: points.slice(from, from + 25).map(waypoint), destinations: points.slice(to, to + 25).map(waypoint), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" }),
      });
      if (response.status === 403) {
        const body = await response.text();
        console.error("Road calculation denied", response.status, body);
        if (body.includes("API_KEY_HTTP_REFERRER_BLOCKED")) throw new Error("Google Maps server key is website-restricted. Allow server access in Google Cloud Console.");
        if (body.includes("API_KEY_SERVICE_BLOCKED")) throw new Error("Enable the Routes API for your Google Maps server key in Google Cloud Console.");
        throw new Error("Google Maps denied the road calculation (403). Check the connection's API access.");
      }
      if (!response.ok) {
        const body = await response.text();
        console.error("Road calculation failed", response.status, body);
        throw new Error(`Google Maps road calculation failed (${response.status}). Check its billing and service availability, then retry.`);
      }
      const elements = z.array(elementSchema).parse(await response.json());
      for (const cell of elements) {
        const row = matrix[from + cell.originIndex];
        if (!row || cell.originIndex >= Math.min(25, points.length - from) || cell.destinationIndex >= Math.min(25, points.length - to)) throw new Error("Google Maps returned an invalid matrix position.");
        if ((cell.status?.code ?? 0) !== 0 || cell.condition !== "ROUTE_EXISTS") continue;
        if (!cell.duration || !/^\d+(\.\d+)?s$/.test(cell.duration)) throw new Error("Google Maps returned an incomplete driving duration.");
        row[to + cell.destinationIndex] = { distanceMeters: cell.distanceMeters ?? 0, durationSeconds: Number(cell.duration.slice(0, -1)) };
      }
    }));
  }
  return matrix;
}