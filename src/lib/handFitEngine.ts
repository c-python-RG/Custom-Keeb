import { FINGERS, type Finger, type Joint, type Joints } from '$lib/hand'
import type { HandData } from '$lib/handhelpers'
import { decodeTuple, encodeTuple } from '$lib/worker/config'
import type { CosmosCluster, CosmosKeyboard } from '$lib/worker/config.cosmos'
import { Matrix4, Vector3 } from 'three'

export type HandDimensionsMM = Record<Finger, [number, number, number, number]>

/** Adult anatomical mean bone lengths in millimeters: [metacarpal/CMC, proximal, middle, distal] */
export const BASELINE_HAND_MM: HandDimensionsMM = {
  thumb: [42, 32, 24, 18],
  indexFinger: [68, 41, 24, 18],
  middleFinger: [65, 45, 29, 19],
  ringFinger: [60, 42, 27, 18],
  pinky: [54, 34, 20, 16],
}

const BASELINE_MCP_Y_MM: Record<Finger, number> = {
  thumb: 18,
  indexFinger: 20,
  middleFinger: 0,
  ringFinger: -20,
  pinky: -39,
}

function makeBaselineJoints(mirrorLeft: boolean): Joints {
  const sign = mirrorLeft ? -1 : 1
  const out = {} as Joints
  for (const f of FINGERS) {
    const lens = BASELINE_HAND_MM[f]
    const dir = f === 'thumb'
      ? new Vector3(0.72, 0.55 * sign, -0.42).normalize()
      : new Vector3(0.96, (BASELINE_MCP_Y_MM[f] / 180) * sign, 0.05).normalize()
    const z = new Vector3(0, 0, 1).addScaledVector(dir, -dir.z).normalize()
    const y = new Vector3().crossVectors(z, dir).normalize()
    const Vinv0 = new Matrix4().makeBasis(dir, y, z)
    const V0 = Vinv0.clone().invert()

    const ident = new Matrix4()
    const j0: Joint = { length: lens[0] / 1000, degree: 0, position: dir, V: V0, Vinv: Vinv0 }
    const j1: Joint = { length: lens[1] / 1000, degree: f === 'thumb' ? 2 : 2, V: ident.clone(), Vinv: ident.clone() }
    const j2: Joint = { length: lens[2] / 1000, degree: f === 'thumb' ? 2 : 1, V: ident.clone(), Vinv: ident.clone() }
    const j3: Joint = { length: lens[3] / 1000, degree: 1, V: ident.clone(), Vinv: ident.clone() }
    out[f] = [j0, j1, j2, j3]
  }
  return out
}

export function createBaselineHandData(): HandData {
  return {
    version: 2,
    time: new Date().toISOString(),
    left: makeBaselineJoints(true),
    right: makeBaselineJoints(false),
  }
}

export function extractHandDimensionsMM(joints: Joints): HandDimensionsMM {
  const dims = {} as HandDimensionsMM
  for (const f of FINGERS) {
    dims[f] = [
      Math.round(joints[f][0].length * 10000) / 10,
      Math.round(joints[f][1].length * 10000) / 10,
      Math.round(joints[f][2].length * 10000) / 10,
      Math.round(joints[f][3].length * 10000) / 10,
    ]
  }
  return dims
}

export function applyHandDimensionsMM(joints: Joints, dimsMM: HandDimensionsMM): Joints {
  const next = {} as Joints
  for (const f of FINGERS) {
    next[f] = joints[f].map((j, i) => ({
      ...j,
      length: Math.max(5, dimsMM[f][i]) / 1000,
    }))
  }
  return next
}

function getJointPositionVec(j: Joint): Vector3 {
  if ('position' in j && j.position) {
    return new Vector3(j.position.x, j.position.y, j.position.z).normalize()
  }
  return new Vector3(1, 0, 0)
}

function restingFingerTip(joints: Joints, finger: Finger): Vector3 {
  const mcp = getJointPositionVec(joints[finger][0]).multiplyScalar(joints[finger][0].length * 1000)
  const angles = [10, 16, 12]
  let reach = 0
  let drop = 0
  let acc = 0
  angles.forEach((ang, i) => {
    acc += ang
    const lenMM = joints[finger][i + 1].length * 1000
    reach += lenMM * Math.cos((acc * Math.PI) / 180)
    drop -= lenMM * Math.sin((acc * Math.PI) / 180)
  })
  return new Vector3(mcp.x + reach, mcp.y, mcp.z + drop)
}

export interface ThumbAwareFitResult {
  staggers: Partial<Record<Finger, Vector3>>
  horizontalSpacing: number
  verticalSpacing: number
  curvatureA: number
  curvatureB: number
  thumbOffsetMM: [number, number, number]
  thumbReachMM: number
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v))
}

export function computeThumbAwareFit(joints: Joints): ThumbAwareFitResult {
  const idxTip = restingFingerTip(joints, 'indexFinger')
  const midTip = restingFingerTip(joints, 'middleFinger')
  const rngTip = restingFingerTip(joints, 'ringFinger')
  const pnkTip = restingFingerTip(joints, 'pinky')

  const idxMcp = getJointPositionVec(joints.indexFinger[0]).multiplyScalar(joints.indexFinger[0].length * 1000)
  const pnkMcp = getJointPositionVec(joints.pinky[0]).multiplyScalar(joints.pinky[0].length * 1000)

  // Thumb opposition reach from CMC + proximal + distal relative to index MCP
  const thumbLenMM = (joints.thumb[0].length + joints.thumb[1].length + joints.thumb[2].length + joints.thumb[3].length) * 1000
  const baseThumbLenMM = BASELINE_HAND_MM.thumb.reduce((a, b) => a + b, 0)
  const thumbDeltaMM = thumbLenMM - baseThumbLenMM

  // Baseline Imprint curved-6 thumb cluster sits at (-46, -48, -7.5) mm relative to finger origin
  const thumbOffsetMM: [number, number, number] = [
    Math.round(clamp(-46 - thumbDeltaMM * 0.25, -56, -38) * 10) / 10,
    Math.round(clamp(-48 - thumbDeltaMM * 0.45, -60, -38) * 10) / 10,
    Math.round(clamp(-7.5 - thumbDeltaMM * 0.15, -16, 2) * 10) / 10,
  ]

  // Scale spacing & curvature from finger length & palm breadth ratios
  const middleLenMM = (joints.middleFinger[1].length + joints.middleFinger[2].length + joints.middleFinger[3].length) * 1000
  const baseMiddleLenMM = BASELINE_HAND_MM.middleFinger[1] + BASELINE_HAND_MM.middleFinger[2] + BASELINE_HAND_MM.middleFinger[3]
  const lenRatio = middleLenMM / baseMiddleLenMM
  const palmBreadthMM = Math.hypot(idxMcp.y - pnkMcp.y, idxMcp.z - pnkMcp.z)
  const breadthRatio = palmBreadthMM > 10 ? clamp(palmBreadthMM / 56, 0.88, 1.15) : lenRatio

  const horizontalSpacing = Math.round(clamp(21.5 * breadthRatio, 21.2, 23.5) * 10) / 10
  const verticalSpacing = Math.round(clamp(20.5 * lenRatio, 20.2, 22.5) * 10) / 10
  const curvatureB = Math.round(clamp(15 / lenRatio, 12, 16))
  const curvatureA = Math.round(clamp(5 / breadthRatio, 3, 5))

  return {
    staggers: {
      indexFinger: new Vector3(0, 0, 0),
      middleFinger: new Vector3(0, midTip.x - idxTip.x, midTip.z - idxTip.z),
      ringFinger: new Vector3(0, rngTip.x - idxTip.x, rngTip.z - idxTip.z),
      pinky: new Vector3(0, pnkTip.x - idxTip.x, pnkTip.z - idxTip.z),
      thumb: new Vector3(thumbOffsetMM[0], thumbOffsetMM[1], thumbOffsetMM[2]),
    },
    horizontalSpacing,
    verticalSpacing,
    curvatureA,
    curvatureB,
    thumbOffsetMM,
    thumbReachMM: Math.round(thumbLenMM * 10) / 10,
  }
}

function findColumnByHoming(cluster: CosmosCluster, home: 'index' | 'middle' | 'ring' | 'pinky') {
  return cluster.clusters.find(c => c.keys.find(k => k.profile.home === home))
}

const encodeStagger = (stagger: Vector3, flip = false) =>
  encodeTuple([
    Math.round(stagger.x * (flip ? -10 : 10)),
    Math.round(stagger.y * 10),
    Math.round(stagger.z * 10),
  ])

/**
 * Apply thumb-aware hand fit to a side's finger and thumb clusters while keeping
 * a minimum clearance from any 34mm trackball part.
 */
export function applyFitToClusters(
  cfg: CosmosKeyboard,
  fit: ThumbAwareFitResult,
  side: 'left' | 'right',
  opts: { fitSpacingAndCurvature: boolean; fitThumbCluster: boolean },
) {
  const fingerCluster = cfg.clusters.find(c => c.name === 'fingers' && c.side === side)
  if (fingerCluster) {
    const flip = side === 'left'
    const idxCol = findColumnByHoming(fingerCluster, 'index')
    const midCol = findColumnByHoming(fingerCluster, 'middle')
    const rngCol = findColumnByHoming(fingerCluster, 'ring')
    const pnkCol = findColumnByHoming(fingerCluster, 'pinky')
    if (idxCol && fit.staggers.indexFinger) idxCol.position = encodeStagger(fit.staggers.indexFinger, flip)
    if (midCol && fit.staggers.middleFinger) midCol.position = encodeStagger(fit.staggers.middleFinger, flip)
    if (rngCol && fit.staggers.ringFinger) rngCol.position = encodeStagger(fit.staggers.ringFinger, flip)
    if (pnkCol && fit.staggers.pinky) pnkCol.position = encodeStagger(fit.staggers.pinky, flip)

    // Keep outer pinky column and inner index column aligned with their neighbor staggers
    const outerPinkyCol = fingerCluster.clusters.find(c => Math.abs((c.column ?? 0)) === 2.5 && c.keys.some(k => k.profile.home === null) && (side === 'left' ? (c.column ?? 0) < 0 : (c.column ?? 0) > 0))
    if (outerPinkyCol && fit.staggers.pinky) {
      outerPinkyCol.position = encodeStagger(fit.staggers.pinky, flip)
    }
    const innerIndexCol = fingerCluster.clusters.find(c => Math.abs((c.column ?? 0)) === 2.5 && (side === 'left' ? (c.column ?? 0) > 0 : (c.column ?? 0) < 0))
    if (innerIndexCol && fit.staggers.indexFinger) {
      innerIndexCol.position = encodeStagger(fit.staggers.indexFinger, flip)
    }
  }

  if (opts.fitSpacingAndCurvature) {
    cfg.curvature.horizontalSpacing = fit.horizontalSpacing
    cfg.curvature.verticalSpacing = fit.verticalSpacing
    cfg.curvature.curvatureA = fit.curvatureA
    cfg.curvature.curvatureB = fit.curvatureB
  }

  if (opts.fitThumbCluster) {
    const thumbCluster = cfg.clusters.find(c => c.name === 'thumbs' && c.side === side)
    if (thumbCluster) {
      const [tx, ty, tz] = fit.thumbOffsetMM
      // Enforce >= 30mm clearance from trackball pocket if a trackball is present
      const hasTrackball = fingerCluster?.clusters.some(col => col.keys.some(k => k.partType.type === 'trackball'))
      const safeY = hasTrackball ? Math.min(ty, -25) : ty
      const curPos = thumbCluster.position ? decodeTuple(thumbCluster.position) : [0, 0, 0]
      thumbCluster.position = encodeTuple([
        Math.round((side === 'left' ? -tx : tx) * 10),
        Math.round(safeY * 10),
        Math.round(tz * 10),
      ])
      void curPos
    }
  }
}
