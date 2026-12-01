<script setup lang="ts">
import { useToast } from '../composables/useToast'
import { TONE_BADGE } from '../utils/tone'
import AppIcon from './AppIcon.vue'

const { toast, dismissToast } = useToast()

function runAction() {
  const action = toast.value?.action
  dismissToast()
  action?.run()
}
</script>

<template>
  <!--
    Sits above the mobile bar (same offset as its menu) and floats, so it takes
    the one real shadow. `role="status"` rather than an alert: confirming an
    action the user just took should be announced, not interrupt.
  -->
  <div
    class="pointer-events-none fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-50 flex justify-center md:bottom-6"
    role="status"
    aria-live="polite"
  >
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="translate-y-2 opacity-0"
      mode="out-in"
    >
      <div
        v-if="toast"
        :key="toast.id"
        class="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border border-line bg-surface py-2 pl-3 pr-2 shadow-lift"
      >
        <span
          class="flex size-7 shrink-0 items-center justify-center rounded-full"
          :class="TONE_BADGE[toast.tone]"
        >
          <AppIcon :name="toast.icon" :size="16" />
        </span>
        <p class="min-w-0 flex-1 text-sm text-ink">{{ toast.message }}</p>
        <button
          v-if="toast.action"
          class="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-primary-700 transition-colors hover:bg-surface-sunk"
          @click="runAction"
        >
          {{ toast.action.label }}
        </button>
        <button
          class="shrink-0 rounded-md p-1 text-ink-faint transition-colors hover:bg-surface-sunk hover:text-ink"
          :aria-label="$t('common.close')"
          @click="dismissToast"
        >
          <AppIcon name="close" :size="16" />
        </button>
      </div>
    </Transition>
  </div>
</template>
