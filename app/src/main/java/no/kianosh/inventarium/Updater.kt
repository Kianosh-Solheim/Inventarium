package no.kianosh.inventarium

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Updates the app from the GitHub releases of its own repository.
 *
 * The check reads the latest release, compares its version with this one, downloads the APK, makes sure it
 * is signed with the same key as the installed app, and hands it to Android's PackageInstaller. From
 * Android 12 on, once the app has installed itself one time, later updates go through without a prompt.
 *
 * This is the only thing in the app that uses the network, and it can be turned off in the settings.
 */
object Updater {
  private const val PREFS = "inventarium"
  private const val API = "https://api.github.com/repos/" + BuildConfig.UPDATE_REPO + "/releases/latest"
  private const val WORK = "auto-update"

  /** True while the app is on screen: a silent install then would close it under the user's hands. */
  @Volatile var foreground = false

  /** Called with each status change (for the page): state, version, error. */
  @Volatile var listener: ((JSONObject) -> Unit)? = null

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun configJson(c: Context): String {
    val p = prefs(c)
    return JSONObject()
      .put("current", BuildConfig.VERSION_NAME)
      .put("auto", p.getBoolean("update_auto", true))
      .put("install", p.getBoolean("update_install", true))
      .put("last", p.getLong("update_last", 0))
      .put("available", p.getString("update_available", null) ?: JSONObject.NULL)
      .put("updatedFrom", p.getString("update_from", null) ?: JSONObject.NULL)
      .put("canInstall", Build.VERSION.SDK_INT < 26 || c.packageManager.canRequestPackageInstalls())
      .toString()
  }

  fun setConfig(c: Context, json: String) {
    val o = JSONObject(json)
    val e = prefs(c).edit()
    if (o.has("auto")) e.putBoolean("update_auto", o.getBoolean("auto"))
    if (o.has("install")) e.putBoolean("update_install", o.getBoolean("install"))
    if (o.optBoolean("seenUpdated")) e.remove("update_from")
    e.apply()
    schedule(c)
  }

  fun schedule(c: Context) {
    val wm = WorkManager.getInstance(c)
    if (!prefs(c).getBoolean("update_auto", true)) { wm.cancelUniqueWork(WORK); return }
    val req = PeriodicWorkRequestBuilder<UpdateWorker>(1, TimeUnit.DAYS)
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      .build()
    wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, req)
  }

  data class Release(val version: String, val apkUrl: String, val notes: String)

  /** Reads the latest release. Null when there is none with an APK. */
  fun latest(): Release? {
    val con = URL(API).openConnection() as HttpURLConnection
    con.connectTimeout = 15000; con.readTimeout = 20000
    con.setRequestProperty("Accept", "application/vnd.github+json")
    con.setRequestProperty("User-Agent", "Inventarium-app")
    try {
      if (con.responseCode == 404) return null
      if (con.responseCode != 200) throw IllegalStateException("GitHub svarte ${con.responseCode}")
      val o = JSONObject(con.inputStream.bufferedReader().readText())
      val assets = o.optJSONArray("assets") ?: return null
      var url: String? = null
      for (i in 0 until assets.length()) {
        val a = assets.getJSONObject(i)
        if (a.optString("name").endsWith(".apk")) { url = a.optString("browser_download_url"); break }
      }
      val version = o.optString("tag_name").removePrefix("v")
      return if (url.isNullOrEmpty() || version.isEmpty()) null else Release(version, url, o.optString("body"))
    } finally { con.disconnect() }
  }

  /** Compares versions such as 1.0.12 and 1.0.9 part by part. */
  fun newer(a: String, b: String): Boolean {
    val x = a.split('.', '-').map { it.toIntOrNull() ?: 0 }
    val y = b.split('.', '-').map { it.toIntOrNull() ?: 0 }
    for (i in 0 until maxOf(x.size, y.size)) {
      val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
      if (d != 0) return d > 0
    }
    return false
  }

  /** Checks for a newer version and remembers it. Answers {state: "none"|"available", version, notes}. */
  fun check(c: Context): JSONObject {
    val r = latest()
    prefs(c).edit().putLong("update_last", System.currentTimeMillis()).apply()
    if (r == null || !newer(r.version, BuildConfig.VERSION_NAME)) {
      prefs(c).edit().remove("update_available").apply()
      return JSONObject().put("ok", true).put("state", "none").put("version", BuildConfig.VERSION_NAME)
    }
    prefs(c).edit().putString("update_available", r.version).apply()
    return JSONObject().put("ok", true).put("state", "available").put("version", r.version).put("notes", r.notes)
  }

  private fun tell(o: JSONObject) { listener?.invoke(o) }

  /** Downloads the latest release, checks its signature and starts the install. */
  fun downloadAndInstall(c: Context): JSONObject {
    val r = latest() ?: throw IllegalStateException("Fant ingen utgivelse med APK")
    if (!newer(r.version, BuildConfig.VERSION_NAME)) return JSONObject().put("ok", true).put("state", "none")
    tell(JSONObject().put("state", "downloading").put("version", r.version))
    val dir = File(c.cacheDir, "update").apply { mkdirs() }
    dir.listFiles()?.forEach { it.delete() }
    val apk = File(dir, "Inventarium-${r.version}.apk")
    download(r.apkUrl, apk)
    verify(c, apk)
    tell(JSONObject().put("state", "installing").put("version", r.version))
    prefs(c).edit().putString("update_from", BuildConfig.VERSION_NAME).apply()
    install(c, apk)
    return JSONObject().put("ok", true).put("state", "installing").put("version", r.version)
  }

  private fun download(url: String, to: File) {
    var u = URL(url)
    // GitHub sends the file from another host; follow the redirects by hand to be sure.
    repeat(5) {
      val con = u.openConnection() as HttpURLConnection
      con.instanceFollowRedirects = false
      con.connectTimeout = 15000; con.readTimeout = 60000
      con.setRequestProperty("User-Agent", "Inventarium-app")
      try {
        when (con.responseCode) {
          in 300..399 -> { u = URL(u, con.getHeaderField("Location")); return@repeat }
          200 -> { con.inputStream.use { i -> to.outputStream().use { o -> i.copyTo(o) } }; return }
          else -> throw IllegalStateException("Nedlastingen feilet (${con.responseCode})")
        }
      } finally { con.disconnect() }
    }
    throw IllegalStateException("For mange omdirigeringer")
  }

  @Suppress("DEPRECATION")
  private fun signers(pm: PackageManager, archive: String?): Set<String> {
    val sha = { b: ByteArray -> MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) } }
    return if (Build.VERSION.SDK_INT >= 28) {
      val info = if (archive != null) pm.getPackageArchiveInfo(archive, PackageManager.GET_SIGNING_CERTIFICATES)
      else pm.getPackageInfo(BuildConfig.APPLICATION_ID, PackageManager.GET_SIGNING_CERTIFICATES)
      val si = info?.signingInfo ?: return emptySet()
      (if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory).map { sha(it.toByteArray()) }.toSet()
    } else {
      val info = if (archive != null) pm.getPackageArchiveInfo(archive, PackageManager.GET_SIGNATURES)
      else pm.getPackageInfo(BuildConfig.APPLICATION_ID, PackageManager.GET_SIGNATURES)
      info?.signatures?.map { sha(it.toByteArray()) }?.toSet() ?: emptySet()
    }
  }

  /** The new APK must be this app, signed with the same key. */
  private fun verify(c: Context, apk: File) {
    val pm = c.packageManager
    val info = pm.getPackageArchiveInfo(apk.path, 0) ?: throw IllegalStateException("Nedlastet fil er ikke en gyldig APK")
    if (info.packageName != BuildConfig.APPLICATION_ID) throw IllegalStateException("APK-en er en annen app")
    val mine = signers(pm, null)
    val theirs = signers(pm, apk.path)
    if (theirs.isEmpty() || mine.intersect(theirs).isEmpty()) {
      apk.delete()
      throw IllegalStateException("Den nye versjonen er signert med en annen nøkkel enn denne. Installer den én gang for hånd fra GitHub.")
    }
  }

  private fun install(c: Context, apk: File) {
    val pi = c.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(BuildConfig.APPLICATION_ID)
      setSize(apk.length())
      if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      if (Build.VERSION.SDK_INT >= 33) setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE)
    }
    val id = pi.createSession(params)
    pi.openSession(id).use { s ->
      s.openWrite("base.apk", 0, apk.length()).use { out ->
        apk.inputStream().use { it.copyTo(out) }
        s.fsync(out)
      }
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      val pending = PendingIntent.getBroadcast(c, id, Intent(c, UpdateReceiver::class.java).setPackage(c.packageName), flags)
      s.commit(pending.intentSender)
    }
  }

  internal fun onStatus(c: Context, intent: Intent) {
    when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        @Suppress("DEPRECATION")
        val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)
        if (confirm != null && foreground) {
          tell(JSONObject().put("state", "confirm"))
          c.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } else {
          // In the background Android wants the user's yes: it is asked the next time the app opens.
          prefs(c).edit().remove("update_from").apply()
        }
      }
      PackageInstaller.STATUS_SUCCESS -> Unit // The app is replaced and restarted by the system.
      else -> {
        prefs(c).edit().remove("update_from").apply()
        val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
        tell(JSONObject().put("state", "error").put("error", if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "Installasjonen ble avbrutt" else msg ?: "Installasjonen feilet"))
      }
    }
  }
}

class UpdateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Updater.onStatus(context, intent)
}

/** Daily check when online. Installs on its own only while the app is closed, and only if that is turned on. */
class UpdateWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val c = applicationContext
    val p = c.getSharedPreferences("inventarium", Context.MODE_PRIVATE)
    if (!p.getBoolean("update_auto", true)) return Result.success()
    return try {
      val r = Updater.check(c)
      if (r.getString("state") == "available" && p.getBoolean("update_install", true) && !Updater.foreground) Updater.downloadAndInstall(c)
      Result.success()
    } catch (_: Exception) { Result.retry() }
  }
}
