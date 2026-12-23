package no.kianosh.inventarium

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileNotFoundException
import java.io.InputStream
import java.io.OutputStream

/**
 * A folder the user picked through the Storage Access Framework, read and written by path
 * ("Inventarium/Filer/Sony.jpeg"). Used for the vault itself and for the backup target.
 *
 * Paths are kept in a map to document ids, filled by [list] and kept up to date by the writes.
 */
class Vault(private val context: Context, val tree: Uri) {
  private val resolver get() = context.contentResolver
  private val rootId: String = DocumentsContract.getTreeDocumentId(tree)
  @Volatile private var ids = java.util.concurrent.ConcurrentHashMap<String, String>()
  @Volatile private var dirs: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
  @Volatile private var indexed = false

  class Entry(val path: String, val size: Long, val modified: Long)

  /** The folder's own name, as the file manager shows it. */
  fun name(): String = runCatching {
    resolver.query(DocumentsContract.buildDocumentUriUsingTree(tree, rootId), arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)
      ?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
  }.getOrNull() ?: "Hvelv"

  /** Every file under the folder, skipping the folders in [skip] at the top level. */
  @Synchronized
  fun list(skip: Set<String> = emptySet()): List<Entry> {
    val newIds = java.util.concurrent.ConcurrentHashMap<String, String>()
    val newDirs: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
    newIds[""] = rootId; newDirs.add("")
    val out = ArrayList<Entry>()
    walk(rootId, "", skip, out, newIds, newDirs)
    ids = newIds; dirs = newDirs
    indexed = true
    return out
  }

  private fun walk(dirId: String, prefix: String, skip: Set<String>, out: MutableList<Entry>, ids: MutableMap<String, String>, dirs: MutableSet<String>) {
    val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dirId)
    val cols = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)
    val subdirs = ArrayList<Pair<String, String>>()
    resolver.query(uri, cols, null, null, null)?.use { c ->
      while (c.moveToNext()) {
        val id = c.getString(0) ?: continue
        val name = c.getString(1) ?: continue
        val path = if (prefix.isEmpty()) name else "$prefix/$name"
        ids[path] = id
        if (c.getString(2) == Document.MIME_TYPE_DIR) {
          dirs.add(path)
          if (!(prefix.isEmpty() && name in skip)) subdirs.add(id to path)
        } else {
          out.add(Entry(path, if (c.isNull(3)) 0 else c.getLong(3), if (c.isNull(4)) 0 else c.getLong(4)))
        }
      }
    }
    for ((id, path) in subdirs) walk(id, path, skip, out, ids, dirs)
  }

  fun listJson(skip: Set<String>): String {
    val a = JSONArray()
    for (e in list(skip)) a.put(JSONObject().put("p", e.path).put("s", e.size).put("m", e.modified))
    return a.toString()
  }

  private fun ensureIndex() { if (!indexed) list() }

  private fun uriOf(path: String): Uri? {
    ensureIndex()
    val id = ids[clean(path)] ?: return null
    return DocumentsContract.buildDocumentUriUsingTree(tree, id)
  }

  fun exists(path: String): Boolean { ensureIndex(); return ids.containsKey(clean(path)) }

  fun open(path: String): InputStream? {
    val uri = uriOf(path) ?: return null
    return try { resolver.openInputStream(uri) } catch (_: FileNotFoundException) { null }
  }

  fun readBytes(path: String): ByteArray? = open(path)?.use { it.readBytes() }

  /** The id of the folder at [path], made (with its parents) when it is missing. */
  private fun ensureDir(path: String): String {
    ensureIndex()
    if (path.isEmpty()) return rootId
    ids[path]?.let { if (path in dirs) return it }
    val parent = path.substringBeforeLast('/', "")
    val name = path.substringAfterLast('/')
    val parentId = ensureDir(parent)
    val made = DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, parentId), Document.MIME_TYPE_DIR, name)
      ?: throw IllegalStateException("Kunne ikke lage mappen $path")
    val id = DocumentsContract.getDocumentId(made)
    ids[path] = id; dirs.add(path)
    return id
  }

  /** Writes a file, replacing it when it exists. */
  @Synchronized
  fun write(path: String, body: (OutputStream) -> Unit) {
    val p = clean(path)
    require(p.isNotEmpty() && !p.split('/').any { it == ".." || it.isEmpty() }) { "Ugyldig sti: $path" }
    var uri = uriOf(p)
    if (uri == null) {
      val parentId = ensureDir(p.substringBeforeLast('/', ""))
      // octet-stream keeps the name exactly as given: no extension is added or changed.
      val made = DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, parentId), "application/octet-stream", p.substringAfterLast('/'))
        ?: throw IllegalStateException("Kunne ikke lage $p")
      ids[p] = DocumentsContract.getDocumentId(made)
      uri = made
    }
    val out = resolver.openOutputStream(uri, "wt") ?: throw IllegalStateException("Kunne ikke skrive $p")
    out.use(body)
  }

  fun writeBytes(path: String, bytes: ByteArray) = write(path) { it.write(bytes) }

  @Synchronized
  fun delete(path: String): Boolean {
    val p = clean(path)
    val uri = uriOf(p) ?: return false
    val ok = DocumentsContract.deleteDocument(resolver, uri)
    if (ok) { ids.remove(p); dirs.remove(p) }
    return ok
  }

  /** Moves a file to the vault's .trash folder, as Obsidian does. Returns the new path. */
  fun trash(path: String): String {
    val p = clean(path)
    val bytes = readBytes(p) ?: throw FileNotFoundException(p)
    val name = p.substringAfterLast('/')
    var target = ".trash/$name"
    var n = 1
    while (exists(target)) { n++; target = ".trash/${name.substringBeforeLast('.')} $n.${name.substringAfterLast('.', "md")}" }
    writeBytes(target, bytes)
    delete(p)
    return target
  }

  /** Gives a file a new name in the same folder. Returns the new path. */
  @Synchronized
  fun rename(path: String, newName: String): String {
    val p = clean(path)
    val dir = p.substringBeforeLast('/', "")
    val target = if (dir.isEmpty()) newName else "$dir/$newName"
    if (target == p) return p
    require(!exists(target)) { "Det finnes allerede en fil som heter $newName" }
    val uri = uriOf(p) ?: throw FileNotFoundException(p)
    val renamed = DocumentsContract.renameDocument(resolver, uri, newName) ?: throw IllegalStateException("Kunne ikke gi nytt navn")
    ids.remove(p)
    ids[target] = DocumentsContract.getDocumentId(renamed)
    return target
  }

  /** Moves a file to [target], a full path in this folder, making the folders on the way. */
  @Synchronized
  fun move(path: String, target: String): String {
    val p = clean(path)
    val t = clean(target)
    if (p == t) return p
    require(t.isNotEmpty() && !t.split('/').any { it == ".." || it.isEmpty() }) { "Ugyldig sti: $target" }
    require(!exists(t)) { "Det finnes allerede en fil som heter $t" }
    val uri = uriOf(p) ?: throw FileNotFoundException(p)
    val toDir = ensureDir(t.substringBeforeLast('/', ""))
    val fromDir = ids[p.substringBeforeLast('/', "")]
    if (fromDir != null && p.substringAfterLast('/') == t.substringAfterLast('/')) {
      val moved = runCatching {
        DocumentsContract.moveDocument(resolver, uri, DocumentsContract.buildDocumentUriUsingTree(tree, fromDir), DocumentsContract.buildDocumentUriUsingTree(tree, toDir))
      }.getOrNull()
      if (moved != null) {
        ids.remove(p)
        ids[t] = DocumentsContract.getDocumentId(moved)
        return t
      }
    }
    // Not every storage can move: copy, check that all of it arrived, and only then delete the old file.
    var sent = 0L
    write(t) { out -> (open(p) ?: throw FileNotFoundException(p)).use { sent = it.copyTo(out) } }
    val got = open(t)?.use { s -> val buf = ByteArray(64 * 1024); var n = 0L; while (true) { val r = s.read(buf); if (r < 0) break; n += r }; n } ?: -1L
    check(got == sent) { "Kunne ikke flytte $p" }
    check(delete(p)) { "Kunne ikke fjerne $p etter flytting" }
    return t
  }

  /** Removes the folder at [dir] when there is nothing at all in it. */
  @Synchronized
  fun prune(dir: String): Boolean {
    val d = clean(dir)
    ensureIndex()
    val id = ids[d] ?: return false
    if (d.isEmpty() || d !in dirs) return false
    val left = resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), arrayOf(Document.COLUMN_DOCUMENT_ID), null, null, null)?.use { it.count } ?: return false
    return left == 0 && delete(d)
  }

  /** Files directly in the folder at [dir] (names only). */
  fun children(dir: String): List<String> {
    ensureIndex()
    val prefix = if (dir.isEmpty()) "" else "$dir/"
    return ids.keys.filter { it.startsWith(prefix) && it.length > prefix.length && !it.substring(prefix.length).contains('/') && it !in dirs }
      .map { it.substring(prefix.length) }
  }

  private fun clean(path: String) = path.trim().trim('/')

  companion object {
    fun mimeOf(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
      "md" -> "text/markdown"
      "base", "txt" -> "text/plain"
      "json" -> "application/json"
      "png" -> "image/png"
      "jpg", "jpeg" -> "image/jpeg"
      "webp" -> "image/webp"
      "gif" -> "image/gif"
      "avif" -> "image/avif"
      "heic" -> "image/heic"
      "svg" -> "image/svg+xml"
      "pdf" -> "application/pdf"
      "zip" -> "application/zip"
      else -> "application/octet-stream"
    }
  }
}
