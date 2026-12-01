import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

const native = Capacitor.isNativePlatform();

export const haptic = {
  tap(): void {
    if (native) void Haptics.impact({ style: ImpactStyle.Light });
  },
  bump(): void {
    if (native) void Haptics.notification({ type: NotificationType.Warning });
    else navigator.vibrate?.(40);
  },
  win(): void {
    if (native) void Haptics.notification({ type: NotificationType.Success });
  },
};

/** Native share sheet, Web Share API, then clipboard. Returns how it was shared. */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (native) {
      await Share.share({ text });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
}
