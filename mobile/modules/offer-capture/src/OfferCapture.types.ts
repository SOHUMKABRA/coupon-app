/** A message captured on the device, before parsing. */
export interface CapturedMessage {
  id: string;
  source: 'notification' | 'sms' | 'email';
  /** Android package name for app notifications; SMS sender header ("JD-HDFCBK-S") for SMS; from-address for email. */
  sender: string | null;
  title: string | null;
  text: string;
  /** Epoch milliseconds. */
  timestamp: number;
}

/** Something sent to the app through Android's Share menu. */
export interface SharedContent {
  text: string | null;
  title: string | null;
  /** file:// URI of a copied screenshot, ready for OCR. */
  imageUri: string | null;
  /** Epoch milliseconds. */
  timestamp: number;
}
