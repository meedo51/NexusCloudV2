import { useCallback, useEffect, useState } from 'react';
import { FiBell, FiBellOff, FiSend, FiAlertCircle, FiSmartphone } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { Button } from './ui';
import {
  getDevicePushState, subscribePush, unsubscribePush, getNotificationPreferences,
  updateNotificationPreferences, sendTestNotification, DevicePushState, PushError,
  waitForPushReceipt, detectOS, DeviceOS,
} from '../services/push';
import type { NotificationPreferences } from '../types';

const CATEGORIES: { key: keyof Omit<NotificationPreferences, 'enabled'>; label: string; hint: string }[] = [
  { key: 'shareActivity', label: 'Share activity', hint: 'Someone downloads from or uploads to your share links' },
  { key: 'shareExpiration', label: 'Expiring links', hint: 'A share link stops working within 24 hours' },
  { key: 'uploadComplete', label: 'Uploads', hint: 'A video finished processing, or someone sent you a file' },
  { key: 'weeklySummary', label: 'Weekly summary', hint: 'Once a week: new files and share downloads' },
];

/** Where to look when the system hides notifications, per operating system. */
const OS_HELP: Record<DeviceOS, string[]> = {
  windows: [
    'Open Windows Settings → System → Notifications. Make sure "Notifications" is on and your browser (Chrome, Edge…) is switched on in the list.',
    'Turn off "Do not disturb" (and Focus sessions) in the same place.',
    'Check the notification centre (press Windows + N): it may be waiting there.',
  ],
  mac: [
    'Open System Settings → Notifications, select your browser and allow notifications (banners or alerts).',
    'Turn off any Focus mode (Control Centre → Focus).',
  ],
  android: [
    'Open Android Settings → Apps → your browser → Notifications and allow them, including the category for cloud.s2u.me.',
    'Turn off Do not disturb.',
  ],
  ios: ['Open Settings → Notifications → NexusCloud and allow notifications. Turn off any Focus mode.'],
  linux: ['Check your desktop\'s notification settings and Do not disturb mode.'],
  other: ['Check your device\'s notification settings and Do not disturb mode.'],
};

type Diagnosis =
  | { kind: 'shown' }
  | { kind: 'failed'; error: string }
  | { kind: 'not-received' };

/** Settings card: turn push on/off for this device and choose which alerts to get. */
export default function PushNotificationsCard() {
  const [state, setState] = useState<DevicePushState | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [busy, setBusy] = useState<'toggle' | 'test' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const os = detectOS();

  const refresh = useCallback(async () => {
    try { setState(await getDevicePushState()); } catch { setState(s => s); }
  }, []);

  useEffect(() => {
    void refresh();
    getNotificationPreferences().then(setPrefs).catch(() => {});
  }, [refresh]);

  const enable = async () => {
    setBusy('toggle'); setProblem(null);
    try {
      await subscribePush();
      toast.success('Notifications are on for this device');
    } catch (err: any) {
      const msg = err instanceof PushError ? err.message : err?.response?.data?.error || 'Could not turn on notifications';
      setProblem(msg);
    }
    await refresh();
    setBusy(null);
  };

  const disable = async () => {
    setBusy('toggle'); setProblem(null);
    await unsubscribePush();
    toast.success('Notifications are off for this device');
    await refresh();
    setBusy(null);
  };

  // Send a test and watch for the service worker's report, so we can say whether the
  // alert never reached this browser or arrived but was hidden by the system.
  const test = async () => {
    setBusy('test'); setDiagnosis(null);
    const receipt = waitForPushReceipt('test', 15000);
    try {
      await sendTestNotification();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not send a test notification');
      await refresh();
      setBusy(null);
      return;
    }
    const r = await receipt;
    if (!r) setDiagnosis({ kind: 'not-received' });
    else if (!r.shown) setDiagnosis({ kind: 'failed', error: r.error || 'unknown error' });
    else setDiagnosis({ kind: 'shown' });
    setBusy(null);
  };

  const resubscribe = async () => {
    setBusy('toggle'); setDiagnosis(null);
    await unsubscribePush();
    await enable();
  };

  const setPref = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, [key]: value });
    try { setPrefs(await updateNotificationPreferences({ [key]: value })); }
    catch { setPrefs(before); toast.error('Could not save the setting'); }
  };

  const status = (() => {
    if (!state) return { text: 'Checking…', tone: 'text-fg-subtle' };
    if (!state.serverEnabled) return { text: 'Not available: notifications are not set up on the server', tone: 'text-fg-subtle' };
    if (state.support === 'ios-needs-install') return { text: 'On iPhone and iPad, notifications work after adding NexusCloud to your Home Screen', tone: 'text-fg-muted' };
    if (state.support !== 'supported') return { text: 'This browser does not support push notifications', tone: 'text-fg-subtle' };
    if (state.permission === 'denied') return { text: 'Blocked in your browser settings for this site', tone: 'text-amber-400' };
    if (state.subscribed) return { text: 'On for this device', tone: 'text-emerald-400' };
    return { text: 'Off for this device', tone: 'text-fg-muted' };
  })();

  const canToggle = Boolean(state?.serverEnabled && state.support === 'supported' && state.permission !== 'denied');

  return (
    <section className="glass rounded-2xl p-6" aria-labelledby="push-title">
      <h3 id="push-title" className="text-lg font-semibold mb-1 flex items-center gap-2"><FiBell size={16} aria-hidden /> Push notifications</h3>
      <p className="text-sm text-fg-subtle mb-5">Get alerts about shares, uploads and expiring links, even when NexusCloud is closed.</p>

      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-white/5 border border-line">
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg flex items-center gap-2"><FiSmartphone size={14} aria-hidden /> This device</p>
          <p className={`text-xs mt-0.5 ${status.tone}`} role="status">{status.text}</p>
          {state && state.devices > (state.subscribed ? 1 : 0) && (
            <p className="text-xs text-fg-subtle mt-0.5">
              Also on {state.devices - (state.subscribed ? 1 : 0)} other device{state.devices - (state.subscribed ? 1 : 0) === 1 ? '' : 's'}
            </p>
          )}
        </div>
        {state?.subscribed ? (
          <Button variant="secondary" size="sm" icon={<FiBellOff size={14} />} loading={busy === 'toggle'} onClick={disable}>Turn off</Button>
        ) : (
          <Button variant="primary" size="sm" icon={<FiBell size={14} />} loading={busy === 'toggle'} disabled={!canToggle} onClick={enable}>Turn on</Button>
        )}
      </div>

      {problem && (
        <p className="mt-3 text-sm text-amber-400 flex items-start gap-2" role="alert"><FiAlertCircle className="mt-0.5 shrink-0" aria-hidden /> {problem}</p>
      )}

      {prefs && state?.serverEnabled && (
        <fieldset className="mt-5">
          <legend className="text-xs font-semibold uppercase tracking-wider text-fg-subtle mb-2">Send me alerts about</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CATEGORIES.map(c => (
              <label key={c.key} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white/5 border border-line cursor-pointer hover:bg-white/[0.07]">
                <span>
                  <span className="block text-sm text-fg">{c.label}</span>
                  <span className="block text-xs text-fg-subtle mt-0.5">{c.hint}</span>
                </span>
                <input type="checkbox" checked={prefs[c.key]} onChange={e => setPref(c.key, e.target.checked)} className="mt-1 w-4 h-4 accent-cyan shrink-0" />
              </label>
            ))}
          </div>
          <p className="text-xs text-fg-subtle mt-2">These choices apply to all your devices.</p>
        </fieldset>
      )}

      {state?.subscribed && (
        <Button className="mt-4" variant="secondary" size="sm" icon={<FiSend size={14} />} loading={busy === 'test'} onClick={test}>
          {busy === 'test' ? 'Sending… (waiting for it to arrive)' : 'Send a test notification'}
        </Button>
      )}

      {diagnosis && (
        <div className="mt-4 p-4 rounded-xl border border-line bg-white/5 text-sm" role="status" aria-live="polite">
          {diagnosis.kind === 'shown' && (
            <>
              <p className="font-medium text-emerald-400">The test notification reached this browser and was handed to your system to display.</p>
              <p className="mt-2 text-fg-muted">If you did not see it, your device is hiding notifications from your browser:</p>
              <ul className="mt-2 list-disc pl-5 space-y-1 text-fg-muted">
                {OS_HELP[os].map(t => <li key={t}>{t}</li>)}
              </ul>
            </>
          )}
          {diagnosis.kind === 'failed' && (
            <>
              <p className="font-medium text-amber-400">The notification arrived, but the browser refused to show it ({diagnosis.error}).</p>
              <p className="mt-2 text-fg-muted">Allow notifications for this site in the browser's site settings (the icon left of the address bar), then try again.</p>
            </>
          )}
          {diagnosis.kind === 'not-received' && (
            <>
              <p className="font-medium text-amber-400">The server sent it, but it did not reach this browser within 15 seconds.</p>
              <ul className="mt-2 list-disc pl-5 space-y-1 text-fg-muted">
                <li>Re-register this device: <button type="button" className="text-cyan underline" onClick={resubscribe}>turn notifications off and on again</button>.</li>
                <li>In Brave, enable "Use Google services for push messaging" (brave://settings/privacy), then re-register.</li>
                <li>Corporate networks or VPNs can block the browser's push connection; try another network.</li>
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
