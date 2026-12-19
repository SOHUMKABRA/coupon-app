package expo.modules.offercapture

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Native side of on-device offer capture. Nothing here talks to the network:
 * it only reads what the user has allowed (notifications, SMS, a picked image)
 * and hands the text to JS, where it is parsed and stored in the local database.
 */
class OfferCaptureModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "React context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("OfferCapture")

    /** Which of the given package names are installed. Requires matching <queries> entries (added by the config plugin). */
    Function("getInstalledPackages") { candidates: List<String> ->
      val pm = context.packageManager
      candidates.filter { isInstalled(pm, it) }
    }

    Function("isNotificationAccessGranted") {
      isNotificationListenerEnabled()
    }

    AsyncFunction("openNotificationAccessSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }.runOnQueue(Queues.MAIN)

    /**
     * Opens Android's notification settings page for another app (the "Turn on" button of the
     * guided setup). Falls back to that app's details page on old Android or custom skins.
     */
    AsyncFunction("openAppNotificationSettings") { packageName: String ->
      openAppNotificationSettings(packageName)
    }.runOnQueue(Queues.MAIN)

    /** Text/image shared to the app via Android's Share menu, if any. Consumed once. */
    Function("consumeSharedContent") {
      SharedContentStore.consume(context)
    }

    /** Returns queued offer notifications and clears the queue. */
    Function("drainCapturedNotifications") {
      CapturedStore.drain(context)
    }

    Function("pendingNotificationCount") {
      CapturedStore.size(context)
    }

    Function("isSmsPermissionGranted") {
      context.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED
    }

    /** Offer-like SMS from business senders received after [sinceMs], newest first. */
    AsyncFunction("readSmsInbox") { sinceMs: Double, limit: Int ->
      readSms(sinceMs.toLong(), limit)
    }

    /** On-device text recognition (ML Kit) for a screenshot picked by the user. */
    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      try {
        val image = InputImage.fromFilePath(context, Uri.parse(uri))
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer.process(image)
          .addOnSuccessListener { result ->
            promise.resolve(result.text)
            recognizer.close()
          }
          .addOnFailureListener { e ->
            promise.reject("ERR_OCR", e.message ?: "Text recognition failed", e)
            recognizer.close()
          }
      } catch (e: Exception) {
        promise.reject("ERR_OCR", e.message ?: "Could not read image", e)
      }
    }

    /** Opens [url] in the merchant's app when installed, else its launcher screen, else the browser. */
    AsyncFunction("openUrl") { url: String, packageName: String? ->
      openUrl(url, packageName)
    }.runOnQueue(Queues.MAIN)
  }

  private fun openAppNotificationSettings(packageName: String): Boolean {
    val activity: Activity? = appContext.currentActivity
    val starter: Context = activity ?: context
    val newTask = if (activity == null) Intent.FLAG_ACTIVITY_NEW_TASK else 0
    if (Build.VERSION.SDK_INT >= 26) {
      try {
        starter.startActivity(
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            .addFlags(newTask)
        )
        return true
      } catch (_: ActivityNotFoundException) {
        // Some OEM skins don't handle this; fall through to the app's details page.
      }
    }
    return try {
      starter.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")).addFlags(newTask)
      )
      true
    } catch (_: ActivityNotFoundException) {
      false
    }
  }

  @Suppress("DEPRECATION")
  private fun isInstalled(pm: PackageManager, pkg: String): Boolean =
    try {
      pm.getPackageInfo(pkg, 0)
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }

  private fun isNotificationListenerEnabled(): Boolean {
    val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
    val me = ComponentName(context, OfferNotificationListener::class.java)
    return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
  }

  private fun readSms(sinceMs: Long, limit: Int): List<Map<String, Any?>> {
    if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
      throw CodedException("ERR_SMS_PERMISSION", "SMS permission has not been granted", null)
    }
    val out = ArrayList<Map<String, Any?>>()
    // Column names of the public SMS provider (Telephony.Sms / TextBasedSmsColumns).
    val projection = arrayOf("_id", "address", "body", "date")
    context.contentResolver.query(
      Telephony.Sms.Inbox.CONTENT_URI,
      projection,
      "date > ?",
      arrayOf(sinceMs.toString()),
      "date DESC"
    )?.use { c ->
      val idIdx = c.getColumnIndexOrThrow("_id")
      val addrIdx = c.getColumnIndexOrThrow("address")
      val bodyIdx = c.getColumnIndexOrThrow("body")
      val dateIdx = c.getColumnIndexOrThrow("date")
      var scanned = 0
      while (c.moveToNext() && out.size < limit && scanned < 10_000) {
        scanned++
        val sender = c.getString(addrIdx)
        // Messages from people (phone numbers) are skipped for privacy.
        if (sender == null || OfferFilter.isPhoneNumber(sender)) continue
        val body = c.getString(bodyIdx) ?: continue
        if (!OfferFilter.looksLikeOffer(body)) continue
        out.add(
          mapOf(
            "id" to "sms:${c.getLong(idIdx)}",
            "source" to "sms",
            "sender" to sender,
            "title" to null,
            "text" to body.take(2000),
            "timestamp" to c.getLong(dateIdx).toDouble()
          )
        )
      }
    }
    return out
  }

  private fun openUrl(url: String, packageName: String?): Boolean {
    val activity: Activity? = appContext.currentActivity
    val starter: Context = activity ?: context
    val newTask = if (activity == null) Intent.FLAG_ACTIVITY_NEW_TASK else 0
    val uri = Uri.parse(url)

    if (packageName != null) {
      try {
        starter.startActivity(Intent(Intent.ACTION_VIEW, uri).setPackage(packageName).addFlags(newTask))
        return true
      } catch (_: ActivityNotFoundException) {
        // The app doesn't handle this link; fall back to opening it on its home screen.
      }
      context.packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
        starter.startActivity(launch.addFlags(newTask))
        return true
      }
    }
    return try {
      starter.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(newTask))
      true
    } catch (_: ActivityNotFoundException) {
      false
    }
  }
}
