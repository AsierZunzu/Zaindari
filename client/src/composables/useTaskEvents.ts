import { onUnmounted } from 'vue'
import type { Task } from '../types'

type Listener = (task: Task) => void

const listeners = new Set<Listener>()

/**
 * A side channel for task changes that happen after the component that started
 * them is gone. Undo from a toast is the case: completing a task moves it to
 * another group, so the TaskActions that raised the toast has been unmounted by
 * the time anyone presses Undo, and Vue drops emits from unmounted components.
 * Views subscribe here as well as listening for `task-updated`.
 */
export function onTaskChanged(listener: Listener) {
  listeners.add(listener)
  onUnmounted(() => listeners.delete(listener))
}

export function announceTaskChanged(task: Task) {
  for (const listener of listeners) listener(task)
}
