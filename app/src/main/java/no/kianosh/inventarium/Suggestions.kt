package no.kianosh.inventarium

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom

/** Something the assistant got wrong in a call. The message goes back to it, so it can try again. */
class BadRequest(message: String) : IllegalArgumentException(message)

/**
 * What assistants have suggested and not yet changed anything: one JSON file per suggestion, and the pictures and
 * receipts that came with them, in the app's own storage at [dir]. They stay out of the vault until they are approved,
 * and then it is the page that writes the note, the same way as when the form is saved.
 */
class Suggestions(private val dir: File, private val now: () -> Long = System::currentTimeMillis) {
  companion object {
    const val MAX_PENDING = 500
    const val MAX_FILE = 25L * 1024 * 1024
    const val MAX_FILES = 300L * 1024 * 1024
    private const val DAY = 24 * 60 * 60 * 1000L
    /** An upload no suggestion took is dropped after this long. */
    const val UPLOAD_DAYS = 1
    /** How long an answered suggestion is remembered, so the assistant can see how it went. */
    const val KEEP_DAYS = 30
    private val ID = Regex("^[a-z0-9]{12}$")
    private const val LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789"

    /** What a file is, from its first bytes; null when it is neither a picture nor a PDF. */
    fun kindOf(b: ByteArray): String? {
      fun at(i: Int, s: String) = b.size >= i + s.length && s.indices.all { b[i + it].toInt() and 0xff == s[it].code }
      return when {
        at(0, "\u00ff\u00d8\u00ff") -> "jpg"
        at(0, "\u0089PNG") -> "png"
        at(0, "GIF8") -> "gif"
        at(0, "RIFF") && at(8, "WEBP") -> "webp"
        at(4, "ftypavif") -> "avif"
        at(4, "ftyphei") || at(4, "ftypmif1") -> "heic"
        at(0, "%PDF") -> "pdf"
        else -> null
      }
    }
  }

  private val notes = File(dir, "suggestions")
  private val files = File(dir, "files")
  private val random = SecureRandom()
  private fun newId() = (1..12).map { LETTERS[random.nextInt(LETTERS.length)] }.joinToString("")

  @Synchronized
  fun all(): List<JSONObject> = notes.listFiles().orEmpty().filter { it.name.endsWith(".json") }
    .mapNotNull { f -> runCatching { JSONObject(f.readText()) }.getOrNull() }
    .sortedBy { it.optLong("created") }

  fun pending() = all().filter { it.optString("status") == "pending" }

  /** Saves the suggestions, all or none, and returns them with their ids. */
  @Synchronized
  fun add(list: List<JSONObject>): List<JSONObject> {
    tidy()
    if (pending().size + list.size > MAX_PENDING) throw BadRequest("There are already ${pending().size} suggestions waiting. The user has to go through them before more can be added.")
    notes.mkdirs()
    return list.mapIndexed { i, s ->
      s.put("id", newId()).put("created", now() + i).put("status", "pending")
      write(s)
      s
    }
  }

  private fun write(s: JSONObject) {
    val f = File(notes, s.getString("id") + ".json")
    val tmp = File(notes, f.name + ".tmp")
    tmp.writeText(s.toString())
    if (!tmp.renameTo(f)) { f.writeText(s.toString()); tmp.delete() }
  }

  fun get(id: String): JSONObject? = if (!ID.matches(id)) null else File(notes, "$id.json").takeIf { it.isFile }?.let { runCatching { JSONObject(it.readText()) }.getOrNull() }

  /** Notes the answer to a waiting suggestion ("approved", "rejected", "withdrawn"). Its files are no longer needed. */
  @Synchronized
  fun decide(id: String, status: String, path: String = ""): Boolean {
    require(status in setOf("approved", "rejected", "withdrawn")) { "Ukjent svar" }
    val s = get(id) ?: return false
    if (s.optString("status") != "pending") return false
    s.put("status", status).put("decided", now())
    val old = s.optString("path")
    if (path.isNotEmpty()) s.put("path", path)
    write(s)
    // It got a new name or folder: the other suggestions about it follow.
    if (old.isNotEmpty() && path.isNotEmpty() && old != path) for (o in pending()) {
      val fields = o.optJSONObject("fields")
      val part = fields?.optString("collection") == old
      if (o.optString("path") == old) o.put("path", path)
      if (part) fields?.put("collection", path)
      if (part || o.optString("path") == path) write(o)
    }
    val used = used()
    for (f in filesOf(s)) if (f !in used) file(f)?.delete()
    return true
  }

  private fun filesOf(s: JSONObject): List<String> = listOf("photos", "receipts").flatMap { k ->
    val a = s.optJSONArray(k) ?: JSONArray()
    (0 until a.length()).map { a.getString(it) }
  }
  private fun used() = pending().flatMap { filesOf(it) }.toSet()

  /** Keeps an uploaded picture or PDF until a suggestion uses it. Returns its id, "k3j…9a.jpg". */
  @Synchronized
  fun upload(bytes: ByteArray): String {
    val ext = kindOf(bytes) ?: throw BadRequest("Only pictures (JPEG, PNG, WebP, GIF, HEIC, AVIF) and PDF files can be uploaded.")
    if (bytes.size > MAX_FILE) throw BadRequest("The file is larger than ${MAX_FILE / 1024 / 1024} MB.")
    tidy()
    if (files.listFiles().orEmpty().sumOf { it.length() } + bytes.size > MAX_FILES) throw BadRequest("Too many files are waiting for the user's approval already.")
    files.mkdirs()
    val name = newId() + "." + ext
    File(files, name).writeBytes(bytes)
    return name
  }

  fun file(name: String): File? {
    if (!Regex("^[a-z0-9]{12}\\.[a-z]{3,4}$").matches(name)) return null
    return File(files, name).takeIf { it.isFile }
  }

  private fun tidy() {
    val used = used()
    for (f in files.listFiles().orEmpty()) if (f.name !in used && now() - f.lastModified() > UPLOAD_DAYS * DAY) f.delete()
    for (s in all()) if (s.optString("status") != "pending" && now() - s.optLong("decided") > KEEP_DAYS * DAY) File(notes, s.getString("id") + ".json").delete()
  }
}
