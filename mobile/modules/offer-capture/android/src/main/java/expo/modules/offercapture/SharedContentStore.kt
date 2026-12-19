package expo.modules.offercapture

import android.content.Context
import java.io.File

/**
 * Holds the latest thing shared to the app via Android's Share menu until JS picks it up.
 * Written by [ShareActivity], consumed once by `OfferCaptureModule.consumeSharedContent`.
 */
object SharedContentStore {
  private const val PREFS = "offer_capture_shared"

  fun save(context: Context, text: String?, title: String?, imagePath: String?) {
    // The previous share's image (if never consumed) would leak into this one; drop it.
    consume(context)
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString("text", text)
      .putString("title", title)
      .putString("imagePath", imagePath)
      .putLong("timestamp", System.currentTimeMillis())
      .commit() // ShareActivity finishes right after; make sure this hits disk.
  }

  fun consume(context: Context): Map<String, Any?>? {
    val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (!p.contains("timestamp")) return null
    val imagePath = p.getString("imagePath", null)
    val out = mapOf(
      "text" to p.getString("text", null),
      "title" to p.getString("title", null),
      "imageUri" to imagePath?.let { "file://$it" },
      "timestamp" to p.getLong("timestamp", 0).toDouble(),
    )
    p.edit().clear().apply()
    return out
  }

  /** Shared screenshots older than a day are leftovers (consumed or abandoned); delete them. */
  fun cleanOldImages(context: Context) {
    val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000
    context.cacheDir.listFiles { f: File -> f.name.startsWith("shared-") && f.lastModified() < cutoff }
      ?.forEach { it.delete() }
  }
}
