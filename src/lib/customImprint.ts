import { setPreset } from '$lib/geometry/presets'
import { encodeVariant } from '$lib/geometry/socketsParts'
import { encodeTuple } from '$lib/worker/config'
import type { CosmosCluster, CosmosKeyboard, CosmosKey } from '$lib/worker/config.cosmos'
import { decodeConfigIdk } from '$lib/worker/config.serialize'

const DEFAULT_CM_B64 =
  'Cp0BChUSBRCAPyAnEgIgExICIAASADgxQAAKFRIFEIBLICcSAiATEgIgABIAOB1AAAoiEgUQgFcgJxICIBMSAiAAEgMQsC8SBRCwayAoOAlAgPC8AgofEgUQgGMgJxICIBMSAiAAEgMQsDsSBRCwIyAoOApAAAoZEgUQgG8gJxICIBMSAiAAEgA4HkCAhorABxgAQOiFoK7wVUjc8KKgAQqOAQorEhMQwIACQICAmAJIwpmglZC8AVBDEhJAgIDMAkjCmaCVkLwBUIYBWDo4CAoVEhAQQECAgCBI0JWA3ZD1A1ALUJ4CCicSEBBAQICA+AFI5pn8p5ALUFcSEUCAgKQDSPCZxLXQMFB0WJUBUH8YAiIOCMgBEMgBGAAgADAAOABAy4v8n9AxSK2R3I3BkwaCAQIEAg=='

function makeKey(row: number, profileRow: number, letter: string, home: CosmosKey['profile']['home'] = null): CosmosKey {
  return {
    partType: {},
    profile: { row: profileRow, letter, home },
    row,
    position: undefined,
    rotation: undefined,
  }
}

/**
 * Create a Cyboard Imprint-inspired split keyboard configuration:
 * - 4 main rows (Number + 3 Alpha) + 5-key bottom row (outer 5 columns)
 * - 6-key curved 2-tier thumb cluster
 * - Dual 34mm ZMK trackballs (PMW3610 + ceramic ball bearings)
 * - nice!nano v2 Bluetooth MCU, USB-C + slide power switch, M3 heat-set inserts, 4mm bottom plate
 * - Universal 1/4"-20 tripod boss, 4x M3+10x3mm magnetic lifters, 800mAh LiPo+BMS cradle
 */
export function createCustomImprintConfig(): CosmosKeyboard {
  const cfg = decodeConfigIdk(DEFAULT_CM_B64)

  // Ensure 6 finger columns on right half (mirrored automatically to left half)
  const fingers = cfg.clusters.find(c => c.name === 'fingers' && c.side === 'right')!
  const col25 = fingers.clusters.find(c => c.column === -2.5)! // inner index
  const col15 = fingers.clusters.find(c => c.column === -1.5)! // index (home)
  const col05 = fingers.clusters.find(c => c.column === -0.5)! // middle (home)
  const colP05 = fingers.clusters.find(c => c.column === 0.5)! // ring (home)
  const colP15 = fingers.clusters.find(c => c.column === 1.5)! // pinky (home)

  // Inner index: 4 main rows only (leaves pocket for 34mm trackball + 5-key bottom row)
  col25.keys = [
    makeKey(-2, 1, '6'),
    makeKey(-1, 2, 'y'),
    makeKey(0, 3, 'h'),
    makeKey(1, 4, 'n'),
  ]

  // Dedicated 34mm ZMK Trackball column tucked into the inner-thumb pocket (flat curvature so web never clips)
  fingers.clusters.push({
    side: 'right',
    name: 'fingers',
    type: 'matrix',
    curvature: { curvatureA: 0, curvatureB: 0 },
    profile: undefined,
    partType: {},
    position: encodeTuple([-240, -120, 20]),
    rotation: undefined,
    column: -3.5,
    clusters: [],
    keys: [
      {
        partType: {
          type: 'trackball',
          aspect: 1,
          variant: encodeVariant('trackball', {
            size: '34mm',
            bearings: 'Ball',
            sensor: 'Skree (ZMK)',
          }),
        },
        profile: { row: 5, home: null },
        row: 1,
        column: -3.5,
        position: undefined,
        rotation: undefined,
      },
    ],
  })

  // Index column: 4 main rows + bottom key (5 keys)
  col15.keys = [
    makeKey(-2, 1, '7'),
    makeKey(-1, 2, 'u'),
    makeKey(0, 3, 'j', 'index'),
    makeKey(1, 4, 'm'),
    makeKey(2, 4, '['),
  ]

  // Middle column: 4 main rows + bottom key (5 keys)
  col05.keys = [
    makeKey(-2, 1, '8'),
    makeKey(-1, 2, 'i'),
    makeKey(0, 3, 'k', 'middle'),
    makeKey(1, 4, ','),
    makeKey(2, 4, ']'),
  ]

  // Ring column: 4 main rows + bottom key (5 keys)
  colP05.keys = [
    makeKey(-2, 1, '9'),
    makeKey(-1, 2, 'o'),
    makeKey(0, 3, 'l', 'ring'),
    makeKey(1, 4, '.'),
    makeKey(2, 4, '='),
  ]

  // Inner pinky column: 4 main rows + bottom key (5 keys)
  colP15.keys = [
    makeKey(-2, 1, '0'),
    makeKey(-1, 2, 'p'),
    makeKey(0, 3, ';', 'pinky'),
    makeKey(1, 4, '/'),
    makeKey(2, 4, '\\'),
  ]

  // Outer pinky column: 4 main rows + bottom key (5 keys)
  if (!fingers.clusters.find(c => c.column === 2.5)) {
    const outerPinky: CosmosCluster = {
      side: 'right',
      name: 'fingers',
      type: 'matrix',
      curvature: {},
      profile: undefined,
      partType: {},
      position: colP15.position,
      rotation: undefined,
      column: 2.5,
      clusters: [],
      keys: [
        makeKey(-2, 1, '-'),
        makeKey(-1, 2, '['),
        makeKey(0, 3, '\''),
        makeKey(1, 4, '/'),
        makeKey(2, 4, '`'),
      ],
    }
    fingers.clusters.push(outerPinky)
  }

  // 6-key curved Imprint-style thumb cluster, shifted away from the 5-key bottom row & 34mm trackball
  setPreset(cfg, 'thumbs', 'curved', 'right', 6)
  const thumb = cfg.clusters.find(c => c.name === 'thumbs' && c.side === 'right')
  if (thumb) {
    thumb.position = encodeTuple([-460, -480, -75])
  }

  // Wireless ZMK hardware: nice!nano v2 + USB-C + slide power switch + 4mm plate + M3 inserts
  cfg.microcontroller = 'nrfmicro-or-nicenano'
  cfg.fastenMicrocontroller = true
  cfg.plateThickness = 4
  cfg.screwSize = 'M3'
  cfg.screwType = 'screw insert'
  cfg.screwCountersink = true
  cfg.connectors = [
    { preset: 'usb', size: 'average', x: 0 },
    { width: 7.5, height: 3.6, x: 14, y: 5, radius: 0.8 }, // Universal MSK-12C02 / SS12D00 slide switch
  ]
  cfg.mirrorConnectors = true

  cfg.customHardware = {
    tripodMount: true,
    magneticLifters: true,
    batteryCradle: true,
  }

  return cfg
}
