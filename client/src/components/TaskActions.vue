<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { tasksApi } from '../api/tasks'
import type { Task } from '../types'
import type { Tone } from '../utils/tone'
import type { IconName } from './icons'
import { useApiError } from '../composables/useApiError'
import { useTaskLabels } from '../composables/useTaskLabels'
import { announceTaskChanged } from '../composables/useTaskEvents'
import { showToast, type ToastAction } from '../composables/useToast'
import AppIcon from './AppIcon.vue'

const { t } = useI18n()
const { taskType } = useTaskLabels()
const { apiErrorMessage } = useApiError()

const props = defineProps<{
  task: Task
}>()

const emit = defineEmits<{
  'task-updated': [task: Task]
}>()

const showSnooze = ref(false)
const acting = ref(false)

/**
 * One row of buttons, two server actions. A fixed lapse holds this same task
 * back (snooze); "next scheduled" gives up on this occurrence and lets the
 * schedule resume one interval out, which is what skipping already does.
 *
 * Durations, not labels: "3d" is not how every language abbreviates three
 * days, so the label is rendered from `tasks.snoozeDays`.
 */
const snoozeOptions = [
  { key: 'd1', action: 'snooze', hours: 24, days: 1 },
  { key: 'd3', action: 'snooze', hours: 72, days: 3 },
  { key: 'next', action: 'skip' },
] as const

type SnoozeOption = (typeof snoozeOptions)[number]

function optionLabel(opt: SnoozeOption) {
  return opt.action === 'snooze'
    ? t('tasks.snoozeDays', { count: opt.days }, opt.days)
    : t('tasks.snoozeNextScheduled')
}

/**
 * Every action ends in a toast. On the plant page a completed task's card is
 * replaced in place by its follow-up, so the only thing that visibly changed
 * was the relative date — the toast is what says the click landed.
 */
function notify(message: string, tone: Tone, icon: IconName, action?: ToastAction) {
  showToast({ message, tone, icon, action })
}

function fail(error: unknown) {
  showToast({ message: apiErrorMessage(error), tone: 'overdue', icon: 'alert' })
}

/**
 * Undo from the toast outlives this component: completing moves the task into
 * another group, which unmounts us, so the result is announced on the task
 * channel rather than emitted.
 */
async function undoFromToast(taskId: string, label: string) {
  try {
    announceTaskChanged(await tasksApi.undo(taskId))
    notify(t('tasks.toastUndone', { task: label }), 'idle', 'undo')
  } catch (e) {
    fail(e)
  }
}

async function completeTask() {
  if (acting.value) return
  acting.value = true
  const label = taskType(props.task.taskType)
  try {
    const updated = await tasksApi.complete(props.task.id)
    emit('task-updated', updated)
    notify(t('tasks.toastDone', { task: label }), 'done', 'check', {
      label: t('tasks.undo'),
      run: () => undoFromToast(updated.id, label),
    })
  } catch (e) {
    fail(e)
  } finally {
    acting.value = false
  }
}

async function undoTask() {
  if (acting.value) return
  acting.value = true
  try {
    const updated = await tasksApi.undo(props.task.id)
    emit('task-updated', updated)
    notify(t('tasks.toastUndone', { task: taskType(updated.taskType) }), 'idle', 'undo')
  } catch (e) {
    fail(e)
  } finally {
    acting.value = false
  }
}

async function snoozeTask(opt: SnoozeOption) {
  if (acting.value) return
  acting.value = true
  const label = taskType(props.task.taskType)
  try {
    const updated =
      opt.action === 'snooze'
        ? await tasksApi.snooze(props.task.id, opt.hours)
        : await tasksApi.skip(props.task.id)
    showSnooze.value = false
    emit('task-updated', updated)
    if (opt.action === 'snooze') {
      notify(t('tasks.toastSnoozed', { task: label, count: opt.days }, opt.days), 'due', 'clock')
    } else {
      notify(t('tasks.toastSkipped', { task: label }), 'idle', 'clock')
    }
  } catch (e) {
    fail(e)
  } finally {
    acting.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <!--
      Icon-only, because the row is dense and these three verbs are drawn
      unambiguously. Each button borrows its own status tone on hover rather
      than owning a permanent fill — at rest the row stays paper, and colour
      appears only where the pointer is.
    -->
    <button
      v-if="task.status === 'pending' || task.status === 'snoozed'"
      class="inline-flex items-center justify-center rounded-md border border-line bg-surface p-1.5 text-done transition-colors hover:bg-done-soft disabled:opacity-50"
      :title="$t('tasks.complete')"
      :aria-label="$t('tasks.complete')"
      :disabled="acting"
      @click="completeTask"
    >
      <AppIcon name="check" :size="16" />
    </button>

    <button
      v-if="task.status === 'pending' || task.status === 'snoozed'"
      class="inline-flex items-center justify-center rounded-md border border-line bg-surface p-1.5 text-due-ink transition-colors hover:bg-due-soft"
      :title="$t('tasks.snooze')"
      :aria-label="$t('tasks.snooze')"
      :aria-expanded="showSnooze"
      @click="showSnooze = !showSnooze"
    >
      <AppIcon name="clock" :size="16" />
    </button>

    <!-- Undo is neither good news nor bad, so it stays ink: the palette keeps
         one accent, and a blue button here was the app's only stray. -->
    <button
      v-if="task.status === 'done'"
      class="inline-flex items-center justify-center rounded-md border border-line bg-surface p-1.5 text-ink-muted transition-colors hover:bg-surface-sunk disabled:opacity-50"
      :title="$t('tasks.undo')"
      :aria-label="$t('tasks.undo')"
      :disabled="acting"
      @click="undoTask"
    >
      <AppIcon name="undo" :size="16" />
    </button>

    <div v-if="showSnooze" class="flex w-full flex-wrap items-center gap-1 pt-1">
      <button
        v-for="opt in snoozeOptions"
        :key="opt.key"
        class="rounded-sm border border-line bg-due-soft px-2 py-1 text-xs font-semibold text-due-ink transition-colors hover:border-due disabled:opacity-50"
        :disabled="acting"
        @click="snoozeTask(opt)"
      >
        {{ optionLabel(opt) }}
      </button>
    </div>
  </div>
</template>
