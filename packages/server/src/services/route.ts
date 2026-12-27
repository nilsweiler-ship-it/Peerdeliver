import { prisma } from '../config';
import type { CreateRouteInput, EditRouteInput } from '@peerdeliver/shared';
import { assertCanTakeDeliveries, phoneOnlyDriversAllowed } from './driverEligibility';

const ROUTE_COLS = `
  dr.id, dr."driverId",
  dr."originAddress", dr."destinationAddress",
  ST_AsGeoJSON(dr."originPoint") AS "originGeoJSON",
  ST_AsGeoJSON(dr."destinationPoint") AS "destinationGeoJSON",
  dr."routeType", dr."departureTime", dr."recurringDays",
  dr."availableSize", dr."maxDetourMinutes", dr."isActive",
  dr."createdAt", dr."updatedAt"
`;

interface RawRouteRow {
  id: string;
  driverId: string;
  originAddress: string;
  destinationAddress: string;
  originGeoJSON: string;
  destinationGeoJSON: string;
  routeType: string;
  departureTime: Date;
  recurringDays: string[];
  availableSize: string;
  maxDetourMinutes: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  originDistanceKm?: number;
  destinationDistanceKm?: number;
  driver?: unknown;
  [key: string]: unknown;
}

function transformRoute(row: RawRouteRow) {
  const originCoords = JSON.parse(row.originGeoJSON).coordinates;
  const destCoords = JSON.parse(row.destinationGeoJSON).coordinates;

  const { originGeoJSON, destinationGeoJSON, ...rest } = row;

  return {
    ...rest,
    originPoint: { lat: originCoords[1], lng: originCoords[0] },
    destinationPoint: { lat: destCoords[1], lng: destCoords[0] },
  };
}

export async function createRoute(driverId: string, input: CreateRouteInput) {
  // A published route is an offer to carry strangers' parcels; senders can
  // pick it directly. Same bar as claiming a delivery.
  await assertCanTakeDeliveries(driverId);
  const inserted: { id: string }[] = await prisma.$queryRaw`
    INSERT INTO driver_routes (
      id, "driverId", "originAddress", "originPoint",
      "destinationAddress", "destinationPoint",
      "routeType", "departureTime", "recurringDays",
      "availableSize", "maxDetourMinutes", "isActive", "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, ${driverId}, ${input.originAddress},
      ST_SetSRID(ST_MakePoint(${input.originPoint.lng}, ${input.originPoint.lat}), 4326),
      ${input.destinationAddress},
      ST_SetSRID(ST_MakePoint(${input.destinationPoint.lng}, ${input.destinationPoint.lat}), 4326),
      ${input.routeType}::"RouteType", ${new Date(input.departureTime)}::timestamp,
      ${input.recurringDays ?? []}::text[],
      ${input.availableSize}::"PackageSize", ${input.maxDetourMinutes ?? 15},
      true, NOW(), NOW()
    )
    RETURNING id
  `;

  return getRouteById(inserted[0].id);
}

/**
 * Replace a route's description (addresses, time, days, space, detour).
 *
 * Open offers made against the route stay: a sender offered a specific parcel
 * to this driver, and the driver still accepts or declines it. Whether the
 * route is active is not part of an edit; that has its own switch.
 */
export async function updateRoute(id: string, driverId: string, input: EditRouteInput) {
  await assertCanTakeDeliveries(driverId);
  await prisma.$executeRaw`
    UPDATE driver_routes SET
      "originAddress" = ${input.originAddress},
      "originPoint" = ST_SetSRID(ST_MakePoint(${input.originPoint.lng}, ${input.originPoint.lat}), 4326),
      "destinationAddress" = ${input.destinationAddress},
      "destinationPoint" = ST_SetSRID(ST_MakePoint(${input.destinationPoint.lng}, ${input.destinationPoint.lat}), 4326),
      "routeType" = ${input.routeType}::"RouteType",
      "departureTime" = ${new Date(input.departureTime)}::timestamp,
      "recurringDays" = ${input.routeType === 'recurring' ? input.recurringDays ?? [] : []}::text[],
      "availableSize" = ${input.availableSize}::"PackageSize",
      "maxDetourMinutes" = ${input.maxDetourMinutes ?? 15},
      "updatedAt" = NOW()
    WHERE id = ${id} AND "driverId" = ${driverId}
  `;
  return getRouteById(id);
}

export async function getRoutesByDriver(driverId: string) {
  const rows: RawRouteRow[] = await prisma.$queryRawUnsafe(
    `SELECT ${ROUTE_COLS} FROM driver_routes dr WHERE dr."driverId" = $1 ORDER BY dr."createdAt" DESC`,
    driverId,
  );
  return rows.map(transformRoute);
}

export async function getRouteById(id: string) {
  const rows: RawRouteRow[] = await prisma.$queryRawUnsafe(
    `SELECT ${ROUTE_COLS} FROM driver_routes dr WHERE dr.id = $1 LIMIT 1`,
    id,
  );
  return rows[0] ? transformRoute(rows[0]) : null;
}

export async function toggleRouteActive(id: string, isActive: boolean) {
  await prisma.driverRoute.update({
    where: { id },
    data: { isActive },
  });
  return getRouteById(id);
}

export async function deleteRoute(id: string) {
  return prisma.driverRoute.delete({ where: { id } });
}

export async function searchRoutes(fromLat: number, fromLng: number, toLat: number, toLng: number, radiusKm: number = 30) {
  const rows: RawRouteRow[] = await prisma.$queryRawUnsafe(
    `SELECT ${ROUTE_COLS},
      ST_Distance(
        dr."originPoint"::geography,
        ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography
      ) / 1000 AS "originDistanceKm",
      ST_Distance(
        dr."destinationPoint"::geography,
        ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography
      ) / 1000 AS "destinationDistanceKm",
      json_build_object(
        'id', u.id, 'firstName', u."firstName", 'lastName', u."lastName", 'avatarUrl', u."avatarUrl"
      ) AS driver
    FROM driver_routes dr
    JOIN users u ON u.id = dr."driverId"
    WHERE dr."isActive" = true
      -- Only drivers who may take a delivery (see driverEligibility). A route
      -- from an unverified driver used to be offered to senders, who could
      -- then hand their parcel to someone nobody had checked.
      AND (u."verificationStatus" = 'verified' OR ($6::boolean AND u."phoneVerified"))
      AND ST_DWithin(
        dr."originPoint"::geography,
        ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography,
        $5
      )
      AND ST_DWithin(
        dr."destinationPoint"::geography,
        ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography,
        $5
      )
    ORDER BY "originDistanceKm" + "destinationDistanceKm" ASC
    LIMIT 50`,
    fromLat,
    fromLng,
    toLat,
    toLng,
    radiusKm * 1000,
    phoneOnlyDriversAllowed(),
  );
  return rows.map(transformRoute);
}
