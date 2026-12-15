import { drawCircle, drawRoundedRectangle, type Solid } from 'replicad'
import type { Cuttleform } from './config'
import type Trsf from './modeling/transformation'
import type { Vector } from './modeling/transformation'

export interface CustomHardwarePlateParams {
  worldX: Vector
  worldY: Vector
  worldZ: Vector
  bottomZ: number
  allWallCriticalPoints: (offset?: number) => { bi: Trsf; bo: Trsf }[]
  screwPositions?: Trsf[]
}

type Pt2 = [number, number]

const OVERLAP = 0.5

function project2D(v: Vector, worldX: Vector, worldY: Vector): Pt2 {
  return [v.dot(worldX), v.dot(worldY)]
}

function polygonCentroid(pts: Pt2[]): Pt2 {
  let area2 = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[(i + 1) % pts.length]
    const cross = x0 * y1 - x1 * y0
    area2 += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  if (Math.abs(area2) < 1e-6) {
    const n = Math.max(1, pts.length)
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]
  }
  return [cx / (3 * area2), cy / (3 * area2)]
}

function pointInPolygon(pt: Pt2, poly: Pt2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const intersect = (yi > pt[1]) !== (yj > pt[1])
      && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function distPointToSegment(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1])
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

function signedClearance(pt: Pt2, poly: Pt2[]): number {
  let minD = Infinity
  for (let i = 0; i < poly.length; i++) {
    minD = Math.min(minD, distPointToSegment(pt, poly[i], poly[(i + 1) % poly.length]))
  }
  return pointInPolygon(pt, poly) ? minD : -minD
}

function dist2(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function extrudeBoss(drawing: ReturnType<typeof drawCircle>, heightAboveFloor: number): Solid {
  return drawing.sketchOnPlane('XY').extrude(heightAboveFloor + OVERLAP).translateZ(-OVERLAP) as Solid
}

function extrudeBottomCut(drawing: ReturnType<typeof drawCircle>, plateThickness: number, depthFromBottom: number): Solid {
  return drawing.sketchOnPlane('XY').extrude(depthFromBottom + OVERLAP).translateZ(-plateThickness - OVERLAP) as Solid
}

/**
 * Find the safest interior point near the polygon centroid for the 1/4"-20 tripod boss.
 */
function findTripodCenter(biPts: Pt2[]): Pt2 | null {
  let best = polygonCentroid(biPts)
  let bestClearance = signedClearance(best, biPts)
  if (bestClearance >= 14) return best

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of biPts) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  for (let x = minX + 10; x <= maxX - 10; x += 6) {
    for (let y = minY + 10; y <= maxY - 10; y += 6) {
      const clr = signedClearance([x, y], biPts)
      if (clr > bestClearance) {
        bestClearance = clr
        best = [x, y]
      }
    }
  }
  return bestClearance >= 10 ? best : null
}

/**
 * Select up to 4 perimeter corner stations (one per quadrant relative to centroid)
 * for combined M3 heat-set + 10x3mm magnetic lifter pods.
 */
function findLifterStations(biPts: Pt2[], center: Pt2, screwPts: Pt2[]): { screw: Pt2; magnet: Pt2 }[] {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of biPts) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }

  const bestByQuad: Record<string, { score: number; screw: Pt2; magnet: Pt2 }> = {}
  for (let x = minX + 8; x <= maxX - 8; x += 5) {
    for (let y = minY + 8; y <= maxY - 8; y += 5) {
      const pt: Pt2 = [x, y]
      const clr = signedClearance(pt, biPts)
      if (clr < 7.0) continue
      const dCenter = dist2(pt, center)
      if (dCenter < 22) continue
      if (screwPts.some(sp => dist2(pt, sp) < 11)) continue

      const ux = (center[0] - x) / dCenter
      const uy = (center[1] - y) / dCenter
      const magnet: Pt2 = [x + ux * 10.5, y + uy * 10.5]
      if (signedClearance(magnet, biPts) < 7.5) continue
      if (dist2(magnet, center) < 19) continue
      if (screwPts.some(sp => dist2(magnet, sp) < 11)) continue

      const quad = `${x >= center[0] ? 'R' : 'L'}${y >= center[1] ? 'T' : 'B'}`
      const score = dCenter + Math.min(clr, 12) * 0.4
      if (!bestByQuad[quad] || score > bestByQuad[quad].score) {
        bestByQuad[quad] = { score, screw: pt, magnet }
      }
    }
  }
  return Object.values(bestByQuad).map(({ screw, magnet }) => ({ screw, magnet }))
}

/**
 * Find an interior placement for the universal 800mAh (803040) LiPo + BMS cradle
 * clear of the tripod boss and polygon walls.
 */
function findBatteryPlacement(
  biPts: Pt2[],
  tripodCenter: Pt2 | null,
  screwPts: Pt2[],
): { center: Pt2; rotated: boolean } | null {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const [x, y] of biPts) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }

  let best: { score: number; center: Pt2; rotated: boolean } | null = null
  for (const rotated of [false, true]) {
    const hw = rotated ? 17.4 : 31.0 // ~62 x 35mm outer footprint (800mAh LiPo + BMS bay)
    const hh = rotated ? 31.0 : 17.4
    for (let x = minX + hw; x <= maxX - hw; x += 4) {
      for (let y = minY + hh; y <= maxY - hh; y += 4) {
        const corners: Pt2[] = [
          [x - hw, y - hh],
          [x + hw, y - hh],
          [x + hw, y + hh],
          [x - hw, y + hh],
        ]
        if (corners.some(c => signedClearance(c, biPts) < 2.5)) continue
        if (signedClearance([x, y], biPts) < 16) continue
        if (tripodCenter && dist2([x, y], tripodCenter) < 30) continue
        if (screwPts.some(sp => Math.abs(sp[0] - x) < hw + 4 && Math.abs(sp[1] - y) < hh + 4)) continue

        // Prefer lower-inner area away from tripod CoG
        const clr = Math.min(...corners.map(c => signedClearance(c, biPts)))
        const score = clr + (tripodCenter ? dist2([x, y], tripodCenter) * 0.2 : 0)
        if (!best || score > best.score) {
          best = { score, center: [x, y], rotated }
        }
      }
    }
  }
  return best ? { center: best.center, rotated: best.rotated } : null
}

/**
 * Apply universal bottom-plate hardware features in the plate's local XY frame
 * (Z = 0 is the interior floor, Z = -plateThickness is the exterior bottom surface).
 */
export function applyCustomBottomPlateHardware(
  c: Cuttleform,
  geo: CustomHardwarePlateParams,
  plate: Solid,
): Solid {
  const hw = c.customHardware
  if (!hw || (!hw.tripodMount && !hw.magneticLifters && !hw.batteryCradle)) return plate

  const biPts = geo.allWallCriticalPoints(0).map(w => project2D(w.bi.origin(), geo.worldX, geo.worldY))
  if (biPts.length < 3) return plate

  const screwPts = (geo.screwPositions ?? []).map(s => project2D(s.origin(), geo.worldX, geo.worldY))
  const pt = c.plateThickness

  let result = plate
  const tripodCenter = findTripodCenter(biPts)

  // 1. Universal 1/4"-20 UNC Tripod Boss (8.0mm ID x 7.0mm deep heat-set) + MagSafe ring groove
  if (hw.tripodMount && tripodCenter) {
    const [tx, ty] = tripodCenter
    const boss = extrudeBoss(drawCircle(9.0).translate(tx, ty), 5.0)
    result = result.fuse(boss)

    const insertHole = extrudeBottomCut(drawCircle(4.0).translate(tx, ty), pt, 7.0)
    const chamfer = extrudeBottomCut(drawCircle(4.5).translate(tx, ty), pt, 0.6)
    result = result.cut(insertHole).cut(chamfer)

    if (signedClearance(tripodCenter, biPts) >= 29) {
      const magSafeRing = drawCircle(27.8).cut(drawCircle(22.3)).translate(tx, ty)
      const groove = magSafeRing.sketchOnPlane('XY').extrude(0.6 + OVERLAP).translateZ(-pt - OVERLAP) as Solid
      result = result.cut(groove)
    }
  }

  // 2. 4x Corner Magnetic Tilt / Lifter Stations (M3 heat-set + 10x3mm neodymium magnet)
  if (hw.magneticLifters) {
    const center = tripodCenter ?? polygonCentroid(biPts)
    const stations = findLifterStations(biPts, center, screwPts)
    for (const { screw, magnet } of stations) {
      const screwPad = extrudeBoss(drawCircle(4.5).translate(screw[0], screw[1]), 2.5)
      const magPad = extrudeBoss(drawCircle(7.0).translate(magnet[0], magnet[1]), 2.5)
      result = result.fuse(screwPad).fuse(magPad)

      const m3Hole = extrudeBottomCut(drawCircle(2.0).translate(screw[0], screw[1]), pt, 5.0)
      const magPocket = extrudeBottomCut(drawCircle(5.125).translate(magnet[0], magnet[1]), pt, 3.1)
      result = result.cut(m3Hole).cut(magPocket)
    }
  }

  // 3. Universal 800mAh (803040) LiPo Battery Cradle + attached BMS / MAX17048 pocket
  if (hw.batteryCradle) {
    const placement = findBatteryPlacement(biPts, hw.tripodMount ? tripodCenter : null, screwPts)
    if (placement) {
      const [bx, by] = placement.center
      const wall = 1.8
      const batX = placement.rotated ? bx : bx - 8.5
      const batY = placement.rotated ? by - 8.5 : by
      const iw = placement.rotated ? 31.2 : 41.2
      const ih = placement.rotated ? 41.2 : 31.2
      const batFrameSketch = drawRoundedRectangle(iw + wall * 2, ih + wall * 2, 2.0)
        .cut(drawRoundedRectangle(iw, ih, 1.0))
        .translate(batX, batY)
      let batFrame = batFrameSketch.sketchOnPlane('XY').extrude(5.5 + OVERLAP).translateZ(-OVERLAP) as Solid

      const bmsX = placement.rotated ? bx : bx + 21.6
      const bmsY = placement.rotated ? by + 21.6 : by
      const bw = placement.rotated ? 24.0 : 15.5
      const bh = placement.rotated ? 15.5 : 24.0
      const bmsFrameSketch = drawRoundedRectangle(bw + wall * 2, bh + wall * 2, 1.5)
        .cut(drawRoundedRectangle(bw, bh, 0.8))
        .translate(bmsX, bmsY)
      const bmsFrame = bmsFrameSketch.sketchOnPlane('XY').extrude(4.5 + OVERLAP).translateZ(-OVERLAP) as Solid

      // Cut wire-routing channels through the cradle walls (including pass-through between LiPo & BMS)
      const slotX = drawRoundedRectangle(iw + wall * 4, 8.0, 0.5)
        .translate(batX, batY)
        .sketchOnPlane('XY')
        .extrude(6.0)
        .translateZ(0.8) as Solid
      const slotY = drawRoundedRectangle(8.0, ih + wall * 4, 0.5)
        .translate(batX, batY)
        .sketchOnPlane('XY')
        .extrude(6.0)
        .translateZ(0.8) as Solid
      const bridgeSlot = drawRoundedRectangle(placement.rotated ? 8.0 : 14.0, placement.rotated ? 14.0 : 8.0, 0.5)
        .translate(placement.rotated ? bx : bx + 13.0, placement.rotated ? by + 13.0 : by)
        .sketchOnPlane('XY')
        .extrude(6.0)
        .translateZ(0.8) as Solid

      batFrame = batFrame.fuse(bmsFrame).cut(slotX).cut(slotY).cut(bridgeSlot)
      result = result.fuse(batFrame)
    }
  }

  return result
}
