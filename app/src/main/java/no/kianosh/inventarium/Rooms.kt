package no.kianosh.inventarium

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.SequenceInputStream
import java.util.Collections
import java.util.zip.ZipInputStream

/**
 * The 3D rooms: finished three.js pages of real homes, brought in as zips ("rompakke") and kept in the app's own
 * storage. They are never part of this app or its repository, and are not in the vault. Share.kt shows them to browsers that are
 * signed in with the PIN.
 *
 * Every zip of a package holds rompakke.json, which lists the rooms and every file with its size:
 * { "format": 1, "rom": [{ "id", "navn", "tekst", "side", "bilde" }], "filer": { path: size }, "deler": { path: count },
 *   "lagret": "lagret.json", "lenker": { "https://…": "path/index.html" } }
 * A package can be spread over several zips, taken in any order. A large file can be split too: it then arrives as
 * path.del1, path.del2 …, and is put together while it is read.
 */
class Rooms(private val dir: File) {
  companion object {
    const val MANIFEST = "rompakke.json"
    /** The most a package may unpack to; more than this is a mistake, or would fill the phone. */
    const val LIMIT = 2L * 1024 * 1024 * 1024

    /** "a\\b//c.js" → "a/b/c.js"; null for a path that would leave the folder. */
    fun cleanPath(name: String): String? {
      val parts = name.replace('\\', '/').split('/').filter { it.isNotEmpty() && it != "." }
      return if (parts.isEmpty() || ".." in parts || parts.any { it.contains('\u0000') || it.contains(':') }) null else parts.joinToString("/")
    }
  }

  /** The rooms' pages as the app shows them, in RoomActivity and in a browser (Share.kt), where they lie under [root]. */
  object Page {
    private val headTag = Regex("<head[^>]*>", RegexOption.IGNORE_CASE)
    private val doctype = Regex("^\\s*<!doctype[^>]*>", RegexOption.IGNORE_CASE)
    private val webFonts = Regex("<link[^>]*https://fonts\\.googleapis\\.com[^>]*>", RegexOption.IGNORE_CASE)
    private const val THREE = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"

    /** three.js and the fonts come from the app's own files under _app/, and web/rom/start.js runs first. */
    fun html(html: String, root: String): String {
      val head = "<link rel=\"stylesheet\" href=\"${root}_app/rom/fonts.css\"><script src=\"${root}_app/rom/start.js\"></script>"
      val page = html.replace(webFonts, "").replace(THREE, "${root}_app/lib/three/three.min.js")
      val at = headTag.find(page) ?: doctype.find(page) ?: return head + page
      return page.substring(0, at.range.last + 1) + head + page.substring(at.range.last + 1)
    }
  }

  private val fresh = File(dir.parentFile, dir.name + ".ny")

  fun manifest(): JSONObject? = runCatching { JSONObject(File(dir, MANIFEST).readText()) }.getOrNull()?.takeIf { it.optInt("format") == 1 }

  /** The pieces a file is kept in: itself, or its parts in order. */
  private fun pieces(m: JSONObject?, path: String): List<File> {
    val n = m?.optJSONObject("deler")?.optInt(path) ?: 0
    return if (n > 0) (1..n).map { File(dir, "$path.del$it") } else listOf(File(dir, path))
  }

  private fun whole(m: JSONObject, path: String): Boolean {
    val f = pieces(m, path)
    return f.all { it.isFile } && f.sumOf { it.length() } == m.getJSONObject("filer").optLong(path, -1)
  }

  /** The pieces of a file of the package, in order, or null when it is not one, or not all here. */
  fun files(rawPath: String): List<File>? {
    val path = cleanPath(rawPath) ?: return null
    val m = manifest() ?: return null
    if (!m.getJSONObject("filer").has(path) || !whole(m, path)) return null
    return pieces(m, path)
  }

  fun open(rawPath: String): InputStream? = files(rawPath)?.let { f ->
    if (f.size == 1) f[0].inputStream() else SequenceInputStream(Collections.enumeration(f.map { it.inputStream() }))
  }

  /** Changes whenever a zip is taken in, so a browser knows when to fetch the files again. */
  fun version(): String = File(dir, MANIFEST).lastModified().toString(36)

  /** Where a web address leads inside the package (a room's page elsewhere), or null. */
  fun local(url: String): String? = manifest()?.optJSONObject("lenker")?.optString(url.substringBefore('#').substringBefore('?'))?.takeIf { it.isNotEmpty() }

  /**
   * What the page shows: {ok, size, rooms: [{id, name, text, page, picture, missing}]}. A room needs the files in its page's own
   * folder; the hallway, which lies outermost, needs only the files beside it, so it opens before all the places are in.
   */
  fun state(): JSONObject {
    val m = manifest() ?: return JSONObject().put("ok", true).put("size", 0).put("rooms", JSONArray())
    val files = m.getJSONObject("filer")
    val lacking = files.keys().asSequence().filter { !whole(m, it) }.toList()
    val rooms = JSONArray()
    val list = m.optJSONArray("rom") ?: JSONArray()
    for (i in 0 until list.length()) {
      val r = list.getJSONObject(i)
      val page = r.optString("side")
      val folder = page.substringBeforeLast('/', "")
      val missing = lacking.count { if (folder.isEmpty()) '/' !in it else it.startsWith("$folder/") }
      val picture = r.optString("bilde")
      rooms.put(JSONObject().put("id", r.optString("id")).put("name", r.optString("navn")).put("text", r.optString("tekst"))
        .put("page", page).put("picture", if (picture.isNotEmpty() && picture !in lacking && files.has(picture)) picture else "")
        .put("missing", if (files.has(page)) missing else missing + 1))
    }
    return JSONObject().put("ok", true).put("size", dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }).put("missing", lacking.size).put("rooms", rooms)
  }

  /**
   * Takes in one zip of a package. Everything is unpacked beside the rooms first, so a zip that is something else, or
   * breaks off, leaves them as they were. [say] is told how many bytes are unpacked.
   */
  @Synchronized
  fun add(zip: InputStream, say: (Long) -> Unit = {}) {
    fresh.deleteRecursively()
    try {
      var total = 0L
      var told = 0L
      val names = ArrayList<String>()
      ZipInputStream(zip.buffered(1 shl 16)).use { z ->
        val buf = ByteArray(1 shl 16)
        while (true) {
          val e = z.nextEntry ?: break
          if (e.isDirectory) continue
          val path = cleanPath(e.name) ?: throw IllegalArgumentException("Zip-filen har en ugyldig sti: ${e.name}")
          val to = File(fresh, path)
          to.parentFile?.mkdirs()
          to.outputStream().use { out ->
            while (true) {
              val n = z.read(buf)
              if (n < 0) break
              total += n
              if (total > LIMIT) throw IllegalArgumentException("Zip-filen er for stor å pakke ut (over 2 GB).")
              out.write(buf, 0, n)
              if (total - told > 2_000_000) { told = total; say(total) }
            }
          }
          names.add(path)
        }
      }
      val m = runCatching { JSONObject(File(fresh, MANIFEST).readText()) }.getOrNull()
        ?: throw IllegalArgumentException("Dette er ikke en rompakke: $MANIFEST mangler i zip-filen.")
      if (m.optInt("format") != 1) throw IllegalArgumentException("Rompakken er laget for en nyere versjon av appen.")
      val files = m.optJSONObject("filer") ?: throw IllegalArgumentException("Rompakken mangler listen over filer.")
      val parts = m.optJSONObject("deler") ?: JSONObject()
      val known = HashSet<String>().apply { add(MANIFEST) }
      for (p in files.keys()) { val n = parts.optInt(p); if (n > 0) (1..n).forEach { known.add("$p.del$it") } else known.add(p) }
      for (p in names) if (p in known) {
        val to = File(dir, p)
        to.parentFile?.mkdirs()
        to.delete()
        if (p != MANIFEST && !File(fresh, p).renameTo(to)) throw IllegalStateException("Kunne ikke lagre $p")
      }
      // The list goes last, and what a newer package no longer has goes away.
      File(fresh, MANIFEST).copyTo(File(dir, MANIFEST), overwrite = true)
      dir.walkBottomUp().forEach { f ->
        if (f.isFile && f.relativeTo(dir).invariantSeparatorsPath !in known) f.delete()
        else if (f.isDirectory && f != dir && f.list().isNullOrEmpty()) f.delete()
      }
    } finally { fresh.deleteRecursively() }
  }

  @Synchronized
  fun clear() { dir.deleteRecursively(); fresh.deleteRecursively() }

  /** What was saved in the rooms before they came here (books on the shelves), by the key the room keeps it under. */
  fun saved(): String = manifest()?.optString("lagret")?.takeIf { it.isNotEmpty() }?.let { p -> open(p)?.use { it.readBytes().toString(Charsets.UTF_8) } } ?: "{}"
}
