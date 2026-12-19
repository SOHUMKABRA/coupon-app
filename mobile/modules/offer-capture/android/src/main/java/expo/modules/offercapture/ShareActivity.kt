package expo.modules.offercapture

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import java.io.File

/**
 * Invisible entry point for "Share → CouponVault" from any other app.
 * Stores the shared text or image on-device, opens the main app and closes itself.
 * Nothing is uploaded; parsing happens later in JS.
 */
class ShareActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      handleShare()
    } catch (_: Exception) {
      // A failed share must never crash; the app simply opens with nothing to add.
    }
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }
    finish()
  }

  private fun handleShare() {
    if (intent?.action != Intent.ACTION_SEND) return
    SharedContentStore.cleanOldImages(this)
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(4000)
    val title = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.take(500)
    val imagePath = if (intent.type?.startsWith("image/") == true) streamUri()?.let { copyToCache(it) } else null
    if (text.isNullOrBlank() && imagePath == null) return
    SharedContentStore.save(this, text, title, imagePath)
  }

  private fun streamUri(): Uri? =
    if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }

  /** The sender's permission to read its content URI ends with this activity, so copy the image. */
  private fun copyToCache(uri: Uri): String? {
    return try {
      val file = File(cacheDir, "shared-${System.currentTimeMillis()}.img")
      val copied = contentResolver.openInputStream(uri)?.use { input -> file.outputStream().use { out -> input.copyTo(out) } }
      if (copied == null) null else file.absolutePath
    } catch (_: Exception) {
      null
    }
  }
}
