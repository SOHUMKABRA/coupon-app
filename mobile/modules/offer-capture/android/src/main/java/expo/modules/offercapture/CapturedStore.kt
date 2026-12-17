package expo.modules.offercapture

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Small on-device queue between the notification listener (which runs even when the
 * React Native app is closed) and the JS side (which drains it when the app opens).
 * Bounded so it can never grow without limit.
 */
object CapturedStore {
  private const val PREFS = "offer_capture"
  private const val KEY = "queue"
  private const val MAX_ITEMS = 300
  private const val MAX_TEXT = 2000
  private val lock = Any()

  fun append(context: Context, id: String, source: String, sender: String?, title: String?, text: String, timestamp: Long) {
    synchronized(lock) {
      val queue = load(context)
      for (i in 0 until queue.length()) {
        if (queue.optJSONObject(i)?.optString("id") == id) return
      }
      queue.put(
        JSONObject()
          .put("id", id)
          .put("source", source)
          .put("sender", sender ?: JSONObject.NULL)
          .put("title", title ?: JSONObject.NULL)
          .put("text", text.take(MAX_TEXT))
          .put("timestamp", timestamp)
      )
      while (queue.length() > MAX_ITEMS) queue.remove(0)
      prefs(context).edit().putString(KEY, queue.toString()).commit()
    }
  }

  fun drain(context: Context): List<Map<String, Any?>> {
    synchronized(lock) {
      val queue = load(context)
      prefs(context).edit().remove(KEY).commit()
      return toMaps(queue)
    }
  }

  fun size(context: Context): Int = synchronized(lock) { load(context).length() }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun load(context: Context): JSONArray {
    val raw = prefs(context).getString(KEY, null) ?: return JSONArray()
    return try {
      JSONArray(raw)
    } catch (_: Exception) {
      JSONArray()
    }
  }

  private fun toMaps(queue: JSONArray): List<Map<String, Any?>> {
    val out = ArrayList<Map<String, Any?>>(queue.length())
    for (i in 0 until queue.length()) {
      val o = queue.optJSONObject(i) ?: continue
      out.add(
        mapOf(
          "id" to o.optString("id"),
          "source" to o.optString("source"),
          "sender" to (if (o.isNull("sender")) null else o.optString("sender")),
          "title" to (if (o.isNull("title")) null else o.optString("title")),
          "text" to o.optString("text"),
          "timestamp" to o.optLong("timestamp").toDouble()
        )
      )
    }
    return out
  }
}
