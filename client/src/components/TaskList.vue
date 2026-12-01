<script setup lang="ts">
import { computed } from 'vue'
import type { Task } from '../types'
import { taskTypeIcon } from '../utils/date'
import { statusTone, urgency, TONE_BADGE, URGENT_CARD, URGENT_TEXT } from '../utils/tone'
import { useTaskLabels } from '../composables/useTaskLabels'
import AppIcon from './AppIcon.vue'
import EmptyState from './EmptyState.vue'
import TaskActions from './TaskActions.vue'

const props = defineProps<{
  tasks: Task[]
}>()

const emit = defineEmits<{
  'task-updated': [task: Task]
}>()

const { relativeDate, taskType, taskStatus } = useTaskLabels()

/**
 * One plant's tasks, grouped. This was three copies of the same markup that
 * had drifted apart — different opacities, one of them hardcoding its badge
 * text instead of asking `taskStatus`. The differences that are real are the
 * three flags below.
 */
const groups = computed(() => [
  {
    id: 'pending',
    title: 'tasks.pending',
    // The API returns newest due date first, which is right for history but
    // put next year's repotting above today's watering. Outstanding work reads
    // soonest first, so whatever is late is at the top.
    tasks: props.tasks
      .filter((t) => t.status === 'pending' || t.status === 'snoozed')
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    dim: false,
    actions: true,
    showDue: true,
  },
  {
    id: 'done',
    title: 'tasks.recentlyCompleted',
    tasks: props.tasks.filter((t) => t.status === 'done'),
    dim: true,
    actions: true,
    showDue: true,
  },
  {
    id: 'skipped',
    title: 'tasks.skippedHeading',
    // Skipped tasks are history: no date worth reading, and nothing to undo.
    tasks: props.tasks.filter((t) => t.status === 'skipped'),
    dim: true,
    actions: false,
    showDue: false,
  },
])

const isEmpty = computed(() => props.tasks.length === 0)

/** Due today or late: tint the card, the icon chip and the date in its tone. */
function urgentCard(task: Task) {
  const u = urgency(task)
  return u ? URGENT_CARD[u] : ''
}

function urgentChip(task: Task) {
  const u = urgency(task)
  return u ? TONE_BADGE[u] : 'bg-surface-sunk text-ink-muted'
}

function urgentDate(task: Task) {
  const u = urgency(task)
  return u ? URGENT_TEXT[u] : 'text-ink-faint'
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <EmptyState v-if="isEmpty" :title="$t('tasks.none')" />

    <div
      v-for="group in groups.filter((g) => g.tasks.length > 0)"
      :key="group.id"
      class="flex flex-col gap-2"
    >
      <h3 class="section-label">{{ $t(group.title) }}</h3>

      <!--
        Completing a task replaces its card with the follow-up at the same spot,
        so without motion the only visible change was the relative date. Cards
        arriving slide in and cards leaving fade out, which makes the swap read
        as "that one went, a new one came".
      -->
      <TransitionGroup
        tag="div"
        class="flex flex-col gap-2"
        enter-active-class="transition duration-300 ease-out"
        enter-from-class="-translate-y-2 opacity-0"
        leave-active-class="transition duration-150 ease-in"
        leave-to-class="opacity-0"
      >
        <div
          v-for="task in group.tasks"
          :key="task.id"
          class="card p-3"
          :class="group.dim ? 'opacity-75' : urgentCard(task)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 items-center gap-2.5">
              <span
                class="flex size-8 shrink-0 items-center justify-center rounded-md"
                :class="urgentChip(task)"
              >
                <AppIcon :name="taskTypeIcon(task.taskType)" :size="18" />
              </span>
              <div class="min-w-0">
                <p
                  class="truncate text-sm font-semibold text-ink"
                  :class="group.dim ? 'line-through' : ''"
                >
                  {{ taskType(task.taskType) }}
                </p>
                <p v-if="group.showDue" class="text-xs" :class="urgentDate(task)">
                  {{ relativeDate(task.dueAt) }}
                </p>
              </div>
            </div>
            <span class="badge shrink-0" :class="TONE_BADGE[statusTone(task)]">
              {{ taskStatus(task) }}
            </span>
          </div>
          <div v-if="group.actions" class="mt-2.5">
            <TaskActions :task="task" @task-updated="emit('task-updated', $event)" />
          </div>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>
