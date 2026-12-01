import { readonly, ref } from 'vue'
import type { IconName } from '../components/icons'
import type { Tone } from '../utils/tone'

export interface ToastAction {
  label: string
  run: () => unknown
}

export interface Toast {
  id: number
  message: string
  tone: Tone
  icon: IconName
  action?: ToastAction
}

/** Long enough to reach an Undo button with a thumb, short enough that a
 *  second action replaces the first rather than queueing behind it. */
export const TOAST_DURATION_MS = 5000

/**
 * One toast at a time, held at module scope rather than in Pinia: the
 * components that raise one (TaskActions) are mounted in tests without a store,
 * and a single slot needs no more machinery than a ref.
 */
const current = ref<Toast | null>(null)
let nextId = 1
let timer: ReturnType<typeof setTimeout> | undefined

export function showToast(toast: Omit<Toast, 'id'>) {
  clearTimeout(timer)
  current.value = { ...toast, id: nextId++ }
  timer = setTimeout(dismissToast, TOAST_DURATION_MS)
}

export function dismissToast() {
  clearTimeout(timer)
  current.value = null
}

export function useToast() {
  return { toast: readonly(current), showToast, dismissToast }
}
