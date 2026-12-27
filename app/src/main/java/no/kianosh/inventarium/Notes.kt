package no.kianosh.inventarium

import java.util.Locale

/**
 * Reads the inventory's notes for the assistant access (Assistant.kt): the same small part of YAML, the same tags and
 * the same way of finding [[links]] as js/frontmatter.js and js/model.js. Only reading; the page does all the writing.
 */
object Notes {
  private val TOP = Regex("^([^\\s#][^:]*?):(?:\\s+(.*)|\\s*)$")
  private val ITEM = Regex("^\\s*-\\s?(.*)$")
  private val NUMBER = Regex("^-?\\d+(\\.\\d+)?$")
  private val LINK = Regex("\\[\\[([^\\]\\n]+)\\]\\]")

  class Note(val path: String, val props: Map<String, Any?>, val body: String, val book: Boolean, val links: List<String>) {
    val name get() = stem(path)
    /** Used up, sold, given away or lost (isGone in js/model.js): still in the vault, but no longer owned. */
    val gone get() = date(props["Brukt opp"]) != null || text(props["Avhendet"]).isNotEmpty() || date(props["Avhendet dato"]) != null
  }

  /** The note at [path], or null when it is neither an item (tag Inventarium) nor a book (tag Bok). */
  fun parse(path: String, text: String): Note? {
    val t = text.removePrefix("\uFEFF").replace("\r\n", "\n")
    if (!t.startsWith("---\n")) return null
    val end = Regex("\n---[ \\t]*(?:\n|$)").find(t, 3) ?: return null
    val props = props(if (end.range.first < 4) "" else t.substring(4, end.range.first))
    val tags = list(props["tags"]).map { it.removePrefix("#").lowercase(Locale.ROOT) }
    val item = "inventarium" in tags
    if (!item && "bok" !in tags) return null
    return Note(path, props, t.substring(end.range.last + 1), !item, LINK.findAll(t).map { target(it.value) }.filter { it.isNotEmpty() }.toList())
  }

  private fun props(front: String): Map<String, Any?> {
    val out = LinkedHashMap<String, Any?>()
    var key: String? = null
    var rest = ""
    val items = ArrayList<Any?>()
    fun close() {
      val k = key ?: return
      out[k] = when {
        rest.startsWith("[") && rest.endsWith("]") && !rest.startsWith("[[") ->
          rest.substring(1, rest.length - 1).split(',').map { it.trim() }.filter { it.isNotEmpty() }.map { scalar(it) }
        rest.isNotEmpty() && rest != "|" && rest != ">" -> scalar(rest)
        items.isNotEmpty() -> items.toList()
        else -> null
      }
    }
    for (line in front.split('\n')) {
      val m = if (line.startsWith("-")) null else TOP.find(line)
      if (m != null) {
        close()
        key = m.groupValues[1].trim(); rest = m.groupValues[2].trim(); items.clear()
      } else ITEM.find(line)?.let { items.add(scalar(it.groupValues[1])) }
    }
    close()
    return out
  }

  private fun scalar(raw: String): Any? {
    val s = raw.trim()
    return when {
      s.isEmpty() || s == "~" || s == "null" -> null
      s.length >= 2 && s.startsWith("\"") && s.endsWith("\"") ->
        runCatching { org.json.JSONArray("[$s]").getString(0) }.getOrDefault(s.substring(1, s.length - 1))
      s.length >= 2 && s.startsWith("'") && s.endsWith("'") -> s.substring(1, s.length - 1).replace("''", "'")
      s == "true" -> true
      s == "false" -> false
      NUMBER.matches(s) -> if ('.' in s) s.toDouble() else s.toLongOrNull() ?: s
      else -> s
    }
  }

  fun list(v: Any?): List<String> = (v as? List<*> ?: listOf(v)).mapNotNull { it?.toString()?.trim() }.filter { it.isNotEmpty() }
  fun text(v: Any?): String = list(v).joinToString(", ")
  fun number(v: Any?): Double? = (v as? Number)?.toDouble() ?: text(v).replace(Regex("\\s"), "").replace(',', '.').toDoubleOrNull()
  fun date(v: Any?): String? = Regex("^\\d{4}-\\d{2}-\\d{2}").find(text(v))?.value
  fun truthy(v: Any?): Boolean = v == true || Regex("^(true|ja|yes|x|1)$", RegexOption.IGNORE_CASE).matches(text(v))

  fun baseName(p: String) = p.substringAfterLast('/')
  fun stem(p: String) = baseName(p).replace(Regex("\\.[^.]+$"), "")
  /** "[[Sony.jpeg|200]]" → "Sony.jpeg". */
  fun target(v: String): String = v.trim().removePrefix("!").removePrefix("[[").removeSuffix("]]").substringBefore('|').substringBefore('#').trim()

  /** Finds linked files the way Obsidian does: by path, else by name anywhere in the vault, nearest first. */
  class Index(paths: Collection<String>) {
    private val all = paths.toHashSet()
    private val byName = paths.groupBy { baseName(it).lowercase() }

    fun resolve(link: String, from: String): String? {
      val t = target(link)
      if (t.isEmpty()) return null
      if (t in all) return t
      val names = if (Regex("\\.[^./]+$").containsMatchIn(t)) listOf(t) else listOf("$t.md", t)
      for (n in names) {
        val hits = byName[baseName(n).lowercase()].orEmpty()
        if ('/' in n) hits.firstOrNull { ("/$it").endsWith("/$n", ignoreCase = true) }?.let { return it }
        if (hits.isNotEmpty()) return hits.firstOrNull { it.substringBeforeLast('/', "") == from.substringBeforeLast('/', "") } ?: hits[0]
      }
      return null
    }
  }
}
