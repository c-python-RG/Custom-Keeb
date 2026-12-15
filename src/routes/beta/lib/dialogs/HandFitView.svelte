<script lang="ts">
  import { protoConfig } from '$lib/store'
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import { readHands, type HandData } from '$lib/handhelpers'
  import Icon from '$lib/presentation/Icon.svelte'
  import { mdiCamera, mdiHandBackLeft, mdiHandBackRight, mdiQrcodeScan, mdiRuler } from '@mdi/js'
  import { FINGERS, type Finger } from '$lib/hand'
  import HandFitViewTable from './HandFitViewTable.svelte'
  import { mirrorCluster } from '$lib/worker/config.cosmos'
  import {
    applyFitToClusters,
    applyHandDimensionsMM,
    computeThumbAwareFit,
    createBaselineHandData,
    extractHandDimensionsMM,
    type HandDimensionsMM,
  } from '$lib/handFitEngine'

  let hands: HandData | undefined = undefined
  const dispatch = createEventDispatcher()

  let applyError: Error | undefined = undefined
  let fitSpacingAndCurvature = true
  let fitThumbCluster = true
  let showRulerEditor = false

  let leftDims: HandDimensionsMM | undefined
  let rightDims: HandDimensionsMM | undefined

  const FINGER_LABELS: Record<Finger, string> = {
    thumb: 'Thumb (CMC/Prox/Mid/Dist)',
    indexFinger: 'Index',
    middleFinger: 'Middle',
    ringFinger: 'Ring',
    pinky: 'Pinky',
  }

  function refreshFromStorage() {
    hands = readHands()
    if (hands) {
      leftDims = extractHandDimensionsMM(hands.left)
      rightDims = extractHandDimensionsMM(hands.right)
    }
  }

  function loadBaselineHand() {
    const baseline = createBaselineHandData()
    localStorage.setItem('cosmosHands', JSON.stringify([baseline]))
    refreshFromStorage()
    showRulerEditor = true
  }

  function saveManualDimensions() {
    if (!hands || !leftDims || !rightDims) return
    const updated: HandData = {
      ...hands,
      version: 2,
      time: new Date().toISOString(),
      left: applyHandDimensionsMM(hands.left, leftDims),
      right: applyHandDimensionsMM(hands.right, rightDims),
    }
    localStorage.setItem('cosmosHands', JSON.stringify([updated]))
    refreshFromStorage()
  }

  function onStorageOrFocus() {
    refreshFromStorage()
  }

  onMount(() => {
    refreshFromStorage()
    window.addEventListener('focus', onStorageOrFocus)
    window.addEventListener('storage', onStorageOrFocus)
  })

  onDestroy(() => {
    window.removeEventListener('focus', onStorageOrFocus)
    window.removeEventListener('storage', onStorageOrFocus)
  })

  $: leftFit = hands ? computeThumbAwareFit(hands.left) : undefined
  $: rightFit = hands ? computeThumbAwareFit(hands.right) : undefined

  function apply(side?: 'left' | 'right') {
    try {
      saveManualDimensions()
      protoConfig.update((c) => {
        const rightSide = c.clusters.find((cl) => cl.name == 'fingers' && cl.side == 'right')
        if (!c.clusters.find((cl) => cl.name == 'fingers' && cl.side == 'left') && rightSide) {
          c.clusters.splice(2, 0, mirrorCluster(rightSide, c))
        }
        const rightThumb = c.clusters.find((cl) => cl.name == 'thumbs' && cl.side == 'right')
        if (!c.clusters.find((cl) => cl.name == 'thumbs' && cl.side == 'left') && rightThumb) {
          c.clusters.push(mirrorCluster(rightThumb, c))
        }

        if (side === 'left' && leftFit) {
          applyFitToClusters(c, leftFit, 'left', { fitSpacingAndCurvature, fitThumbCluster })
          applyFitToClusters(c, leftFit, 'right', { fitSpacingAndCurvature, fitThumbCluster })
        } else if (side === 'right' && rightFit) {
          applyFitToClusters(c, rightFit, 'left', { fitSpacingAndCurvature, fitThumbCluster })
          applyFitToClusters(c, rightFit, 'right', { fitSpacingAndCurvature, fitThumbCluster })
        } else if (leftFit && rightFit) {
          applyFitToClusters(c, leftFit, 'left', { fitSpacingAndCurvature, fitThumbCluster })
          applyFitToClusters(c, rightFit, 'right', { fitSpacingAndCurvature, fitThumbCluster })
        }
        return c
      })
      dispatch('apply')
    } catch (e) {
      applyError = e as Error
    }
  }
</script>

<div class="bg-amber-200 m-4 rounded px-4 py-2 dark:bg-yellow-700 text-sm">
  Thumb-Aware Hand Fitting: uses your <b>/scan2</b> phone-QR + screen-grid scan or millimeter ruler
  inputs to fit finger staggers, spacing, curvature, and <b>thumb cluster position</b> (keeping
  clearance around the 34mm trackball).
</div>

<div class="flex flex-wrap justify-center gap-2 mx-4 mb-4">
  <button class="button flex items-center gap-2 text-sm" on:click={() => window.open('/scan2', '_blank')}>
    <Icon path={mdiQrcodeScan} /> Phone QR + Grid Scan (/scan2)
  </button>
  <button class="button flex items-center gap-2 text-sm" on:click={() => window.open('/scan', '_blank')}>
    <Icon path={mdiCamera} /> Webcam Scan (/scan)
  </button>
  <button class="button flex items-center gap-2 text-sm" on:click={loadBaselineHand}>
    <Icon path={mdiRuler} /> {hands ? 'Reset Baseline Hand (mm)' : 'Load Baseline Hand (mm)'}
  </button>
</div>

{#if hands && leftFit && rightFit}
  <div class="m-4">
    <div class="flex flex-wrap justify-center gap-6 mb-4 text-sm">
      <label class="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" bind:checked={fitThumbCluster} />
        Fit Thumb Cluster (Trackball-Safe)
      </label>
      <label class="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" bind:checked={fitSpacingAndCurvature} />
        Scale Spacing &amp; Curvature ({rightFit.horizontalSpacing}×{rightFit.verticalSpacing}mm, {rightFit.curvatureB}°)
      </label>
      <button class="underline text-teal-600 dark:text-teal-300" on:click={() => (showRulerEditor = !showRulerEditor)}>
        {showRulerEditor ? 'Hide mm Ruler Editor' : 'Fine-Tune Bone Lengths (mm)'}
      </button>
    </div>

    {#if showRulerEditor && leftDims && rightDims}
      <div class="bg-gray-100 dark:bg-gray-800 rounded p-3 mb-4 text-xs overflow-x-auto">
        <div class="flex justify-between items-center mb-2">
          <span class="font-semibold">Bone Lengths in mm (Metacarpal/CMC, Proximal, Middle, Distal)</span>
          <button class="button py-1 px-2 text-xs" on:click={saveManualDimensions}>Update Preview</button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          {#each [{ label: 'Left Hand (mm)', dims: leftDims }, { label: 'Right Hand (mm)', dims: rightDims }] as sideEntry}
            <div>
              <div class="font-semibold text-teal-600 dark:text-teal-300 mb-1">{sideEntry.label}</div>
              {#each FINGERS as f}
                <div class="flex items-center gap-1 mb-1">
                  <span class="w-36 truncate">{FINGER_LABELS[f]}</span>
                  {#each [0, 1, 2, 3] as idx}
                    <input
                      type="number"
                      step="0.5"
                      min="5"
                      max="100"
                      class="w-12 px-1 py-0.5 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600"
                      bind:value={sideEntry.dims[f][idx]}
                      on:change={saveManualDimensions}
                    />
                  {/each}
                </div>
              {/each}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    <div class="flex flex-wrap justify-around gap-4 my-4">
      <div>
        <h3 class="text-lg text-teal-500 dark:text-teal-300 font-semibold mb-1 ml-7">
          LEFT FIT (Thumb {leftFit.thumbReachMM}mm)
        </h3>
        <HandFitViewTable stagger={leftFit.staggers} />
      </div>
      <div>
        <h3 class="text-lg text-teal-500 dark:text-teal-300 font-semibold mb-1 ml-7">
          RIGHT FIT (Thumb {rightFit.thumbReachMM}mm)
        </h3>
        <HandFitViewTable stagger={rightFit.staggers} />
      </div>
    </div>
  </div>

  <div class="text-center mt-4">
    <p class="flex justify-center gap-4 items-center">
      <button
        class="button flex items-center gap-2 h-9 text-sm font-medium!"
        on:click={() => apply('left')}
      >
        <Icon path={mdiHandBackLeft} /> Apply Left To Both
      </button>
      <button class="button flex items-center gap-2" on:click={() => apply()}>
        <Icon path={mdiHandBackRight} /> Apply Both (Thumb + Fingers)
      </button>
      <button
        class="button flex items-center gap-2 h-9 text-sm font-medium!"
        on:click={() => apply('right')}
      >
        <Icon path={mdiHandBackRight} /> Apply Right To Both
      </button>
    </p>
  </div>
{:else}
  <div class="text-center text-sm opacity-80 m-6">
    No hand scan saved yet. Click <b>Phone QR + Grid Scan (/scan2)</b> above (or <b>Load Baseline Hand (mm)</b> to enter ruler measurements directly).
  </div>
{/if}

{#if applyError}
  <div class="bg-red-200 m-4 mb-2 rounded p-4 dark:bg-red-700 font-mono text-sm whitespace-pre-wrap">
    Error applying the stagger: {applyError.message}
  </div>
{/if}

<style>
  .button {
    --at-apply: 'bg-purple-300 dark:bg-gray-900 hover:bg-purple-400 dark:hover:bg-pink-900 text-black dark:text-white font-bold py-2 px-4 rounded focus:outline-none border border-transparent focus:border-pink-500';
  }
</style>
