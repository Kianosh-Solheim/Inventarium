package no.kianosh.inventarium

import android.content.Context
import android.net.Uri
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Backup of the whole vault folder to a folder the user picked: a dated zip file (the last N are kept)
 * or a mirrored copy of the folder. Settings live in the app's preferences, not in the vault.
 */
object Backup {
  private const val PREFS = "inventarium"
  private const val PREFIX = "Inventarium-backup-"
  private const val MIRROR = "Inventarium-backup"
  /** Folders that never go into a backup. */
  private val SKIP = setOf(".trash", ".git")

  data class Config(val target: String?, val targetName: String?, val format: String, val interval: String, val keep: Int)

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun config(c: Context): Config {
    val p = prefs(c)
    return Config(
      p.getString("backup_target", null), p.getString("backup_target_name", null),
      p.getString("backup_format", "zip") ?: "zip", p.getString("backup_interval", "none") ?: "none",
      p.getInt("backup_keep", 10),
    )
  }

  fun configJson(c: Context): String {
    val k = config(c); val p = prefs(c)
    return JSONObject()
      .put("target", k.targetName ?: JSONObject.NULL)
      .put("format", k.format).put("interval", k.interval).put("keep", k.keep)
      .put("last", p.getLong("backup_last", 0)).put("lastName", p.getString("backup_last_name", "") ?: "")
      .toString()
  }

  fun setConfig(c: Context, json: String) {
    val o = JSONObject(json)
    val e = prefs(c).edit()
    if (o.has("format")) e.putString("backup_format", if (o.getString("format") == "folder") "folder" else "zip")
    if (o.has("interval")) e.putString("backup_interval", o.getString("interval").takeIf { it in setOf("none", "daily", "weekly") } ?: "none")
    if (o.has("keep")) e.putInt("backup_keep", o.getInt("keep").coerceIn(1, 100))
    e.apply()
    schedule(c)
  }

  fun setTarget(c: Context, uri: Uri, name: String) {
    prefs(c).edit().putString("backup_target", uri.toString()).putString("backup_target_name", name).apply()
    schedule(c)
  }

  /** Starts or stops the automatic backup to match the settings. */
  fun schedule(c: Context) {
    val k = config(c)
    val wm = WorkManager.getInstance(c)
    if (k.target == null || k.interval == "none") { wm.cancelUniqueWork("auto-backup"); return }
    val days = if (k.interval == "daily") 1L else 7L
    val req = PeriodicWorkRequestBuilder<AutoBackupWorker>(days, TimeUnit.DAYS).build()
    wm.enqueueUniquePeriodicWork("auto-backup", ExistingPeriodicWorkPolicy.UPDATE, req)
  }

  private fun signature(files: List<Vault.Entry>): String =
    "${files.size}:${files.sumOf { it.size }}:${files.maxOfOrNull { it.modified } ?: 0}"

  /** Runs a backup now. [onlyIfChanged] skips it when nothing in the vault changed since the last one. */
  fun run(c: Context, vault: Vault, onlyIfChanged: Boolean = false, label: String = ""): JSONObject {
    val k = config(c)
    val targetUri = k.target?.let(Uri::parse) ?: return JSONObject().put("ok", false).put("error", "Velg først hvor backupen skal lagres.")
    val files = vault.list(SKIP)
    val sig = signature(files)
    val p = prefs(c)
    if (onlyIfChanged && sig == p.getString("backup_sig", null)) return JSONObject().put("ok", true).put("skipped", true)
    val target = Vault(c, targetUri)
    val stamp = SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.ROOT).format(Date())
    val name: String
    if (k.format == "folder") {
      name = "$MIRROR/${vault.name()}"
      for (f in files) {
        val bytes = vault.readBytes(f.path) ?: continue
        target.writeBytes("$name/${f.path}", bytes)
      }
    } else {
      name = PREFIX + stamp + (if (label.isNotEmpty()) "-$label" else "") + ".zip"
      target.list()
      target.write(name) { out ->
        ZipOutputStream(out).use { zip ->
          for (f in files) {
            val input = vault.open(f.path) ?: continue
            val entry = ZipEntry(f.path)
            if (f.modified > 0) entry.time = f.modified
            zip.putNextEntry(entry)
            input.use { it.copyTo(zip) }
            zip.closeEntry()
          }
        }
      }
      // Keep the newest N dated backups; the names sort by date.
      val old = target.children("").filter { it.startsWith(PREFIX) && it.endsWith(".zip") }.sortedDescending().drop(k.keep)
      for (o in old) runCatching { target.delete(o) }
    }
    p.edit().putString("backup_sig", sig).putLong("backup_last", System.currentTimeMillis()).putString("backup_last_name", name).apply()
    return JSONObject().put("ok", true).put("name", name).put("files", files.size)
  }

  /**
   * Writes the files of a backup zip into the vault. When a backup folder is set, the vault as it is now
   * is saved there first.
   */
  fun restore(c: Context, vault: Vault, zipUri: Uri): JSONObject {
    var safety: String? = null
    if (config(c).target != null) {
      val r = run(c, vault, label = "for-gjenoppretting")
      if (!r.optBoolean("ok")) return r
      safety = r.optString("name")
    }
    vault.list()
    var count = 0
    c.contentResolver.openInputStream(zipUri)?.use { raw ->
      ZipInputStream(raw).use { zip ->
        while (true) {
          val e = zip.nextEntry ?: break
          val path = e.name.replace('\\', '/').trim('/')
          if (e.isDirectory || path.isEmpty() || path.split('/').any { it == ".." || it.isEmpty() }) continue
          vault.write(path) { out -> zip.copyTo(out) }
          count++
        }
      }
    } ?: return JSONObject().put("ok", false).put("error", "Kunne ikke åpne filen.")
    return JSONObject().put("ok", true).put("files", count).put("safety", safety ?: JSONObject.NULL)
  }

  fun vaultFromPrefs(c: Context): Vault? =
    c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("vault", null)?.let { Vault(c, Uri.parse(it)) }
}

class AutoBackupWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val vault = Backup.vaultFromPrefs(applicationContext) ?: return Result.success()
    return try {
      Backup.run(applicationContext, vault, onlyIfChanged = true)
      Result.success()
    } catch (_: Exception) {
      Result.retry()
    }
  }
}
