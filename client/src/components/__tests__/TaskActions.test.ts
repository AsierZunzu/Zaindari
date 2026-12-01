import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import TaskActions from '../TaskActions.vue'
import { tasksApi } from '../../api/tasks'
import { NetworkError } from '../../api/client'
import { dismissToast, useToast } from '../../composables/useToast'
import { onTaskChanged } from '../../composables/useTaskEvents'
import type { Task } from '../../types'
import { createTestI18n } from '../../test/i18n'

vi.mock('../../api/tasks', () => ({
  tasksApi: { complete: vi.fn(), undo: vi.fn(), snooze: vi.fn(), skip: vi.fn() },
}))

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    plantId: 'plant-1',
    taskType: 'watering',
    status: 'pending',
    dueAt: new Date().toISOString(),
    completedAt: null,
    completedBy: null,
    snoozeUntil: null,
    ...overrides,
  }
}

function mountActions(task: Task) {
  return mount(TaskActions, {
    props: { task },
    global: { plugins: [createTestI18n()] },
  })
}

const { toast } = useToast()

describe('TaskActions feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dismissToast()
  })

  it('confirms a completion with a toast that can undo it', async () => {
    vi.mocked(tasksApi.complete).mockResolvedValue(makeTask({ status: 'done' }))
    const wrapper = mountActions(makeTask())

    await wrapper.get('button[aria-label="Complete"]').trigger('click')
    await flushPromises()

    expect(toast.value?.message).toBe('Watering marked as done')
    expect(toast.value?.tone).toBe('done')
    expect(toast.value?.action?.label).toBe('Undo')
  })

  it('announces a toast undo even after the row is gone', async () => {
    vi.mocked(tasksApi.complete).mockResolvedValue(makeTask({ status: 'done' }))
    vi.mocked(tasksApi.undo).mockResolvedValue(makeTask())
    const changed = vi.fn()
    // onTaskChanged needs a component to scope its cleanup to.
    mount(defineComponent({ setup() { onTaskChanged(changed); return () => h('div') } }))
    const wrapper = mountActions(makeTask())

    await wrapper.get('button[aria-label="Complete"]').trigger('click')
    await flushPromises()
    const undo = toast.value!.action!
    wrapper.unmount()
    await undo.run()
    await flushPromises()

    expect(tasksApi.undo).toHaveBeenCalledWith('t1')
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }))
    expect(toast.value?.message).toBe('Watering is pending again')
  })

  it('says how long a snooze lasts', async () => {
    vi.mocked(tasksApi.snooze).mockResolvedValue(makeTask({ status: 'snoozed' }))
    const wrapper = mountActions(makeTask())

    await wrapper.get('button[aria-label="Snooze"]').trigger('click')
    const threeDays = wrapper.findAll('button').find((b) => b.text() === '3 days')!
    await threeDays.trigger('click')
    await flushPromises()

    expect(tasksApi.snooze).toHaveBeenCalledWith('t1', 72)
    expect(toast.value?.message).toBe('Watering snoozed for 3 days')
  })

  it('reports a failure instead of swallowing it', async () => {
    vi.mocked(tasksApi.complete).mockRejectedValue(new NetworkError())
    const wrapper = mountActions(makeTask())

    await wrapper.get('button[aria-label="Complete"]').trigger('click')
    await flushPromises()

    expect(toast.value?.tone).toBe('overdue')
    expect(toast.value?.message).toContain('Could not reach the server')
    expect(wrapper.emitted('task-updated')).toBeUndefined()
  })
})
