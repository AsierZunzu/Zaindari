import { ref, computed, watch } from 'vue'
import { pushApi } from '../api/push'
import { useAuthStore } from '../stores/auth'
import type { User } from '../types'

// Uint8Array<ArrayBuffer>, not bare Uint8Array: since TS 5.7 the bare form widens
// to Uint8Array<ArrayBufferLike>, which PushSubscriptionOptions.applicationServerKey
// rejects because ArrayBufferLike admits SharedArrayBuffer.
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

const permission = ref<NotificationPermission>(
  typeof Notification !== 'undefined' ? Notification.permission : 'default',
)
const isSubscribed = ref(false)

/** Message the service worker posts when the browser replaced the subscription. */
export const PUSH_SUBSCRIPTION_CHANGED = 'PUSH_SUBSCRIPTION_CHANGED'

function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window
}

function sameKey(current: ArrayBuffer | null, publicKey: string): boolean {
  // Not every browser exposes the key; without it there is nothing to compare.
  if (!current) return true
  const a = new Uint8Array(current)
  const b = urlBase64ToUint8Array(publicKey)
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}

/**
 * Brings this device's push subscription in line with the account's choice.
 *
 * The decision lives on the account (`User.pushEnabled`); the browser's
 * subscription and the server's copy of it are both just means to it, and both
 * get lost: a browser rotates its endpoint, the server drops a row after a 410,
 * a restored database regenerates the VAPID keys, a session ends and someone
 * else signs in on the device. Treating the subscription as the setting is
 * what used to leave reminders off after signing back in.
 *
 * - `true`: make sure a subscription exists and the server has it, creating
 *   one if needed. Permission is already granted, so no prompt is shown.
 * - `false`: the user switched reminders off, perhaps on another device. The
 *   server drops this endpoint if it is theirs; the browser's copy is left
 *   alone, since it may be someone else's who signs in on this device later.
 * - `null`: never decided. A subscription the browser already holds is
 *   adopted, which covers accounts from before the setting existed and ones
 *   restored from an export; none is created unasked.
 *
 * The server upserts by endpoint, so repeating this is harmless.
 */
export async function syncPushSubscription(pushEnabled: boolean | null): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return

  const registration = await navigator.serviceWorker.ready
  let sub = await registration.pushManager.getSubscription()

  if (pushEnabled === false) {
    if (sub) await pushApi.unsubscribe(sub.endpoint)
    isSubscribed.value = false
    return
  }
  if (!sub && pushEnabled === null) return

  const { publicKey } = await pushApi.getVapidKey()
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })
  } else if (publicKey && !sameKey(sub.options.applicationServerKey, publicKey)) {
    // Signed for a keypair the server no longer has, so every push to it is
    // refused. The browser will not subscribe under a new key while the old
    // subscription exists, hence the unsubscribe first. Permission is already
    // granted, so no prompt is shown.
    await sub.unsubscribe()
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })
  }

  // Registering also records `pushEnabled: true` on the account server-side.
  await pushApi.subscribe(sub)
  isSubscribed.value = true
}

type PushUser = Pick<User, 'id' | 'pushEnabled'>

/**
 * Keeps this device in line with the signed-in account's reminder setting:
 * at boot, on every sign-in (so the same user coming back gets reminders
 * again without touching Settings, and a shared device follows whoever is on
 * it), and whenever the service worker reports that the browser replaced the
 * subscription. `onEnabled` mirrors into the local profile the `true` the
 * server records when an undecided account adopts a subscription.
 */
export function initPushSubscriptionSync(
  currentUser: () => PushUser | null | undefined,
  onEnabled: () => void,
) {
  if (!pushSupported()) return

  // Best-effort: offline, no service worker in dev, or a browser that refuses
  // to subscribe outside a user gesture. The next boot retries.
  const sync = () => {
    const user = currentUser()
    if (!user) return
    syncPushSubscription(user.pushEnabled)
      .then(() => {
        if (isSubscribed.value && user.pushEnabled !== true) onEnabled()
      })
      .catch(() => {})
  }

  watch(() => currentUser()?.id, sync, { immediate: true })
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === PUSH_SUBSCRIPTION_CHANGED) sync()
  })
}

export function useNotifications() {
  const isSupported = computed(pushSupported)
  const auth = useAuthStore()

  async function checkSubscription() {
    if (!isSupported.value) return
    const registration = await navigator.serviceWorker.ready
    const sub = await registration.pushManager.getSubscription()
    // A subscription held for an account that switched reminders off (or for
    // someone else who used this device) is not this user's reminders.
    isSubscribed.value = !!sub && auth.user?.pushEnabled !== false
  }

  async function subscribe() {
    if (!isSupported.value) return

    const perm = await Notification.requestPermission()
    permission.value = perm
    if (perm !== 'granted') return

    const registration = await navigator.serviceWorker.ready
    const { publicKey } = await pushApi.getVapidKey()

    const sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })

    await pushApi.subscribe(sub)
    isSubscribed.value = true
    auth.setPushEnabled(true)
  }

  async function unsubscribe() {
    if (!isSupported.value) return

    const registration = await navigator.serviceWorker.ready
    const sub = await registration.pushManager.getSubscription()
    if (sub) {
      await pushApi.unsubscribe(sub.endpoint)
      await sub.unsubscribe()
      auth.setPushEnabled(false)
    }
    isSubscribed.value = false
  }

  // Check initial state
  checkSubscription()

  return {
    isSupported,
    permission,
    isSubscribed,
    subscribe,
    unsubscribe,
  }
}
