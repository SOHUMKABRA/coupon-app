/** A message captured on the device, before parsing. */
export interface CapturedMessage {
  id: string;
  source: 'notification' | 'sms';
  /** Android package name for app notifications; SMS sender header ("JD-HDFCBK-S") for SMS. */
  sender: string | null;
  title: string | null;
  text: string;
  /** Epoch milliseconds. */
  timestamp: number;
}
