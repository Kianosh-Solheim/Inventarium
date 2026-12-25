package no.kianosh.inventarium

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom

/** The access keys of the assistants, by name. Only a hash of each key is kept; the key itself is shown once. */
internal object AssistantKeys {
  private const val PREF = "assistant_keys"
  private fun prefs(c: Context) = c.getSharedPreferences(Share.PREFS, Context.MODE_PRIVATE)
  private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
  private fun load(c: Context): List<JSONObject> = runCatching { JSONArray(prefs(c).getString(PREF, "[]")).let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }.getOrDefault(emptyList())
  private fun save(c: Context, l: List<JSONObject>) = prefs(c).edit().putString(PREF, JSONArray(l).toString()).apply()

  /** Makes a key called [name] ("Claude", "Claude 2" when it is taken) and returns { name, key }. */
  @Synchronized
  fun create(c: Context, name: String): JSONObject {
    val l = load(c)
    require(l.size < 20) { "Det er allerede 20 nøkler. Fjern en først." }
    val wanted = name.replace(Regex("[\\p{Cc}\\s]+"), " ").trim().take(40).ifEmpty { "KI-assistent" }
    val names = l.map { it.getString("name") }
    val free = generateSequence(1) { it + 1 }.map { if (it == 1) wanted else "$wanted $it" }.first { it !in names }
    val key = "inv_" + ByteArray(24).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    save(c, l + JSONObject().put("name", free).put("hash", sha(key)).put("created", System.currentTimeMillis()).put("used", 0L))
    return JSONObject().put("ok", true).put("name", free).put("key", key)
  }

  @Synchronized
  fun remove(c: Context, name: String) = save(c, load(c).filter { it.getString("name") != name })

  /** The name of the key sent with a request, or null when it is not one of ours. */
  @Synchronized
  fun nameOf(c: Context, req: HttpRequest): String? {
    val given = req.header("authorization").let { if (it.startsWith("Bearer ", true)) it.substring(7).trim() else "" }.ifEmpty { req.header("x-api-key") }
    if (given.length < 40) return null
    val h = sha(given).toByteArray()
    val l = load(c)
    val k = l.firstOrNull { MessageDigest.isEqual(it.getString("hash").toByteArray(), h) } ?: return null
    val now = System.currentTimeMillis()
    if (now - k.optLong("used") > 60_000) { k.put("used", now); save(c, l) }
    return k.getString("name")
  }

  fun list(c: Context) = JSONArray(load(c).map { JSONObject().put("name", it.getString("name")).put("created", it.optLong("created")).put("used", it.optLong("used")) })
}

/** The assistant access on the phone: what the web server and the page need to know about it. */
internal object AssistantAccess {
  private const val CHANNEL = "assistant"
  private const val NOTIFICATION_ID = 4713
  @Volatile private var box: Suggestions? = null
  @Volatile private var made: Pair<Vault, Assistant>? = null

  fun suggestions(c: Context): Suggestions = box ?: synchronized(this) { box ?: Suggestions(File(c.applicationContext.filesDir, "assistant")).also { box = it } }

  private fun assistant(c: Context, v: Vault): Assistant = made?.takeIf { it.first === v }?.second ?: Assistant(object : Assistant.Files {
    override fun list() = v.list(setOf(".trash", ".git", ".obsidian")).map { Assistant.Entry(it.path, "${it.modified}/${it.size}") }
    override fun read(path: String) = v.readBytes(path)
  }, suggestions(c), BuildConfig.VERSION_NAME, ::shrink).also { made = v to it }

  /** Answers a request to one of the assistant's addresses. [who]: the name of its key, or null without a good one. */
  fun handle(c: Context, req: HttpRequest, who: String?, vault: Vault?): HttpResponse {
    val v = vault ?: return HttpResponse.error(if (who == null) 401 else 409, if (who == null) "A valid access key is needed." else "No vault folder is chosen in the app on the phone.")
    val before = if (who != null) suggestions(c).pending().size else 0
    val r = assistant(c, v).handle(req, who)
    if (who != null) {
      val now = suggestions(c).pending().size
      if (now != before) { if (now > before) notify(c, who, now); Share.listener?.invoke() }
    }
    return r
  }

  /** For the page: the keys, and every suggestion that waits. */
  fun stateJson(c: Context): String = JSONObject().put("ok", true).put("keys", AssistantKeys.list(c)).put("suggestions", JSONArray(suggestions(c).pending())).toString()

  fun decide(c: Context, id: String, status: String, path: String): String {
    val ok = suggestions(c).decide(id, status, path)
    if (suggestions(c).pending().isEmpty()) c.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
    return JSONObject().put("ok", ok).also { if (!ok) it.put("error", "Forslaget er allerede besvart.") }.toString()
  }

  /** At most 1568 pixels on the longest side, which is as much as models look at. */
  private fun shrink(bytes: ByteArray): ByteArray? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    val long = maxOf(size.outWidth, size.outHeight)
    if (long <= 0) return null
    var sample = 1
    while (long / (sample * 2) >= 1568) sample *= 2
    val b = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
    val scale = 1568f / maxOf(b.width, b.height)
    val s = if (scale < 1f) Bitmap.createScaledBitmap(b, maxOf(1, (b.width * scale).toInt()), maxOf(1, (b.height * scale).toInt()), true) else b
    return ByteArrayOutputStream().also { s.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
  }

  private fun notify(c: Context, who: String, waiting: Int) {
    if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    val nm = c.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Forslag fra KI-assistenter", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Når en KI-assistent foreslår endringer du må godkjenne"
      })
    }
    val open = Intent(c, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, "#/forslag").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val pi = PendingIntent.getActivity(c, NOTIFICATION_ID, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    nm.notify(NOTIFICATION_ID, NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(if (waiting == 1) "1 forslag venter på deg" else "$waiting forslag venter på deg")
      .setContentText("Siste er fra $who. Ingenting endres før du godkjenner.")
      .setContentIntent(pi).setAutoCancel(true).setOnlyAlertOnce(true).build())
  }
}
