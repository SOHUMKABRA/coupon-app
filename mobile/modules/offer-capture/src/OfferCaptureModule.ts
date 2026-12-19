import { NativeModule, requireOptionalNativeModule } from 'expo';

import type { CapturedMessage, SharedContent } from './OfferCapture.types';

declare class OfferCaptureModule extends NativeModule<{}> {
  getInstalledPackages(candidates: string[]): string[];
  isNotificationAccessGranted(): boolean;
  openNotificationAccessSettings(): Promise<void>;
  openAppNotificationSettings(packageName: string): Promise<boolean>;
  consumeSharedContent(): SharedContent | null;
  drainCapturedNotifications(): CapturedMessage[];
  pendingNotificationCount(): number;
  isSmsPermissionGranted(): boolean;
  readSmsInbox(sinceMs: number, limit: number): Promise<CapturedMessage[]>;
  recognizeText(uri: string): Promise<string>;
  openUrl(url: string, packageName: string | null): Promise<boolean>;
}

/** Null when the native module isn't compiled in (Expo Go, web, unit tests). */
export default requireOptionalNativeModule<OfferCaptureModule>('OfferCapture');
