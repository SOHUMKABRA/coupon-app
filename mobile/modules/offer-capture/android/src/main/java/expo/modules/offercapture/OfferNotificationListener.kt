package expo.modules.offercapture

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Receives notifications from other apps once the user grants "Notification access"
 * in system settings. Offer-like notifications are queued in [CapturedStore];
 * everything else is dropped immediately and never stored.
 */
class OfferNotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    try {
      val pkg = sbn.packageName ?: return
      if (pkg == packageName || pkg in OfferFilter.ignoredPackages) return
      if (sbn.isOngoing) return

      val notification = sbn.notification ?: return
      if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

      val extras = notification.extras ?: return
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim()
      val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
        ?.toString()
        ?.trim()
      if (text.isNullOrEmpty()) return

      // SMS apps: keep business senders only, never messages from people.
      val isSmsApp = pkg in OfferFilter.smsAppPackages
      if (isSmsApp && !OfferFilter.isBusinessSender(title)) return

      val combined = if (title.isNullOrEmpty()) text else "$title\n$text"
      if (!OfferFilter.looksLikeOffer(combined)) return

      CapturedStore.append(
        context = applicationContext,
        id = "n:$pkg:${sbn.id}:${sbn.postTime}",
        source = if (isSmsApp) "sms" else "notification",
        // For SMS apps the title is the sender header ("JD-HDFCBK-S"), which identifies the business.
        sender = if (isSmsApp) title else pkg,
        title = if (isSmsApp) null else title,
        text = text,
        timestamp = sbn.postTime
      )
    } catch (_: Throwable) {
      // A misbehaving notification must never crash the listener.
    }
  }
}
