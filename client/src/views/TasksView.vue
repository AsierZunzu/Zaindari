<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/auth'
import { useTasksStore } from '../stores/tasks'
import { onTaskChanged } from '../composables/useTaskEvents'
import type { Task } from '../types'
import { isActive } from '../utils/agenda'
import AppIcon from '../components/AppIcon.vue'
import TaskAgenda from '../components/TaskAgenda.vue'
import TaskCalendar from '../components/TaskCalendar.vue'
import LoadingPlaceholder from '../components/LoadingPlaceholder.vue'
import SegmentedControl from '../components/SegmentedControl.vue'

type ViewMode = 'agenda' | 'calendar'

const VIEW_MODE_KEY = 'tasksViewMode'

const auth = useAuthStore()
const tasksStore = useTasksStore()
const { t } = useI18n()

// Agenda is the default the app opens on; the choice sticks so someone who
// thinks in months is not dropped back into a list on every visit.
const mode = ref<ViewMode>(
  localStorage.getItem(VIEW_MODE_KEY) === 'calendar' ? 'calendar' : 'agenda',
)
const month = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1))

const outstanding = computed(
  () => tasksStore.tasks.filter((t) => isActive(t) && new Date(t.dueAt) <= new Date()).length,
)

function refresh() {
  return mode.value === 'agenda'
    ? tasksStore.fetchAgenda()
    : tasksStore.fetchMonth(month.value)
}

// The two views need different slices of the feed, so switching refetches
// rather than showing whichever window happened to be loaded last.
watch(mode, (value) => {
  localStorage.setItem(VIEW_MODE_KEY, value)
  refresh()
})

watch(month, () => {
  if (mode.value === 'calendar') tasksStore.fetchMonth(month.value)
})

function onTaskUpdated(task: Task) {
  // Completing or skipping schedules the next occurrence server-side, so the
  // feed has to come back from the server to show it.
  tasksStore.applyUpdate(task)
  refresh()
}

// Undo pressed on a toast, after the row that raised it has re-rendered away.
onTaskChanged(onTaskUpdated)

onMounted(refresh)
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="font-display text-3xl font-semibold text-ink">{{ $t('tasks.title') }}</h1>
        <!-- One whole sentence per branch, not "task" + a conditional "s":
             Spanish and Basque inflect the verb differently from English, so
             the fragments cannot be reassembled per locale. -->
        <p class="mt-1 text-sm text-ink-muted">
          {{
            outstanding > 0
              ? t('tasks.outstanding', { count: outstanding, name: auth.user?.displayName }, outstanding)
              : t('tasks.allClear', { name: auth.user?.displayName })
          }}
        </p>
      </div>

      <SegmentedControl
        v-model="mode"
        :options="[
          { value: 'agenda', label: t('tasks.agenda') },
          { value: 'calendar', label: t('tasks.calendar') },
        ]"
      />
    </div>

    <p
      v-if="tasksStore.error"
      class="mt-4 flex items-center gap-2 rounded-md bg-overdue-soft px-3 py-2.5 text-sm text-overdue-ink"
    >
      <AppIcon name="alert" :size="16" class="shrink-0" />
      {{ tasksStore.error }}
    </p>

    <!-- A skeleton in the shape of the agenda, not a spinner: the rows land
         where the placeholders already are. -->
    <LoadingPlaceholder
      v-if="tasksStore.loading && tasksStore.tasks.length === 0"
      class="mt-6"
      :count="4"
    />

    <div v-else class="mt-6">
      <TaskAgenda
        v-if="mode === 'agenda'"
        :sections="tasksStore.agenda"
        @task-updated="onTaskUpdated"
      />
      <TaskCalendar
        v-else
        v-model:month="month"
        :tasks="tasksStore.tasks"
        @task-updated="onTaskUpdated"
      />
    </div>
  </div>
</template>
