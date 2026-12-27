package no.kianosh.inventarium

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * A product's name from its barcode, when the phone is online and the lookup is turned on in the settings.
 * Only the code is sent. UPCitemdb's free trial (no account, 100 lookups a day) first, then Open Products Facts
 * and, for food and drink, Open Food Facts.
 */
object BarcodeLookup {
  fun lookup(code: String): JSONObject {
    val clean = code.filter { it.isLetterOrDigit() }.take(32)
    if (clean.isEmpty()) return JSONObject().put("ok", false).put("error", "Tom kode")
    var lastError: String? = null
    runCatching { upcItemDb(clean) }.onSuccess { if (it != null) return it }.onFailure { lastError = it.message }
    for ((host, source) in listOf("openproductsfacts" to "Open Products Facts", "openfoodfacts" to "Open Food Facts"))
      runCatching { openFacts(host, source, clean) }.onSuccess { if (it != null) return it }.onFailure { lastError = lastError ?: it.message }
    return if (lastError != null) JSONObject().put("ok", false).put("error", lastError)
    else JSONObject().put("ok", true).put("found", false)
  }

  private fun get(url: String): Pair<Int, String> {
    val con = URL(url).openConnection() as HttpURLConnection
    con.connectTimeout = 8000; con.readTimeout = 10000
    con.setRequestProperty("Accept", "application/json")
    con.setRequestProperty("User-Agent", "Inventarium-app/${BuildConfig.VERSION_NAME}")
    return try {
      val code = con.responseCode
      code to (if (code in 200..299) con.inputStream else con.errorStream)?.bufferedReader()?.readText().orEmpty()
    } finally { con.disconnect() }
  }

  private fun upcItemDb(code: String): JSONObject? {
    val (status, body) = get("https://api.upcitemdb.com/prod/trial/lookup?upc=" + URLEncoder.encode(code, "UTF-8"))
    if (status == 429) throw IllegalStateException("Dagens grense for oppslag er nådd. Prøv igjen i morgen.")
    if (status !in 200..299) return null
    val items = JSONObject(body).optJSONArray("items") ?: return null
    if (items.length() == 0) return null
    val it = items.getJSONObject(0)
    val title = it.optString("title").trim()
    if (title.isEmpty()) return null
    return JSONObject().put("ok", true).put("found", true).put("name", title).put("brand", it.optString("brand"))
      .put("category", it.optString("category")).put("source", "UPCitemdb")
  }

  private fun openFacts(host: String, source: String, code: String): JSONObject? {
    val (status, body) = get("https://world.$host.org/api/v2/product/" + URLEncoder.encode(code, "UTF-8") + ".json?fields=product_name,brands")
    if (status !in 200..299) return null
    val o = JSONObject(body)
    if (o.optInt("status") != 1) return null
    val p = o.optJSONObject("product") ?: return null
    val name = p.optString("product_name").trim()
    if (name.isEmpty()) return null
    val brand = p.optString("brands").split(',').firstOrNull()?.trim().orEmpty()
    return JSONObject().put("ok", true).put("found", true).put("name", if (brand.isNotEmpty() && !name.contains(brand, true)) "$brand $name" else name)
      .put("brand", brand).put("source", "Open Products Facts")
  }
}

/**
 * A book's title, authors, year and cover from its ISBN: Open Library first, then Google Books (both free, no account).
 * The cover comes back as a data URL, so the page can save it into the vault like a photo.
 */
object BookLookup {
  private fun getJson(url: String): JSONObject? {
    val con = URL(url).openConnection() as HttpURLConnection
    con.connectTimeout = 8000; con.readTimeout = 12000
    con.setRequestProperty("Accept", "application/json")
    con.setRequestProperty("User-Agent", "Inventarium-app/${BuildConfig.VERSION_NAME}")
    return try {
      if (con.responseCode !in 200..299) null else JSONObject(con.inputStream.bufferedReader().readText())
    } finally { con.disconnect() }
  }

  private fun cover(url: String?): String? {
    if (url.isNullOrBlank()) return null
    var u = URL(url.replace("http://", "https://"))
    repeat(4) {
      val con = u.openConnection() as HttpURLConnection
      con.instanceFollowRedirects = false
      con.connectTimeout = 8000; con.readTimeout = 15000
      con.setRequestProperty("User-Agent", "Inventarium-app/${BuildConfig.VERSION_NAME}")
      try {
        when (con.responseCode) {
          in 300..399 -> { u = URL(u, con.getHeaderField("Location") ?: return null); return@repeat }
          200 -> {
            val type = con.contentType ?: "image/jpeg"
            if (!type.startsWith("image/")) return null
            val bytes = con.inputStream.use { it.readBytes() }
            if (bytes.size < 1500 || bytes.size > 3 * 1024 * 1024) return null
            return "data:" + type.substringBefore(';') + ";base64," + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
          }
          else -> return null
        }
      } finally { con.disconnect() }
    }
    return null
  }

  fun lookup(isbn: String): JSONObject {
    val code = isbn.filter { it.isDigit() || it == 'X' || it == 'x' }
    if (code.length != 10 && code.length != 13) return JSONObject().put("ok", false).put("error", "Ikke et ISBN-nummer")
    var reached = false
    runCatching {
      val o = getJson("https://openlibrary.org/api/books?bibkeys=ISBN:$code&format=json&jscmd=data")
      if (o != null) reached = true
      val b = o?.optJSONObject("ISBN:$code")
      if (b != null && b.optString("title").isNotBlank()) {
        val authors = org.json.JSONArray()
        b.optJSONArray("authors")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.optString("name")?.takeIf { it.isNotBlank() }?.let { authors.put(it) } }
        val year = Regex("\\d{4}").find(b.optString("publish_date"))?.value.orEmpty()
        val c = b.optJSONObject("cover")?.let { it.optString("large").ifBlank { it.optString("medium") } }
        return JSONObject().put("ok", true).put("found", true).put("title", b.optString("title")).put("subtitle", b.optString("subtitle"))
          .put("authors", authors).put("year", year).put("cover", runCatching { cover(c) }.getOrNull() ?: JSONObject.NULL).put("source", "Open Library")
      }
    }
    runCatching {
      val o = getJson("https://www.googleapis.com/books/v1/volumes?q=isbn:$code")
      if (o != null) reached = true
      val v = o?.optJSONArray("items")?.optJSONObject(0)?.optJSONObject("volumeInfo")
      if (v != null && v.optString("title").isNotBlank()) {
        val year = Regex("\\d{4}").find(v.optString("publishedDate"))?.value.orEmpty()
        val c = v.optJSONObject("imageLinks")?.let { it.optString("thumbnail").ifBlank { it.optString("smallThumbnail") } }?.replace("&edge=curl", "")
        return JSONObject().put("ok", true).put("found", true).put("title", v.optString("title")).put("subtitle", v.optString("subtitle"))
          .put("authors", v.optJSONArray("authors") ?: org.json.JSONArray()).put("year", year)
          .put("cover", runCatching { cover(c) }.getOrNull() ?: JSONObject.NULL).put("source", "Google Books")
      }
    }
    return if (reached) JSONObject().put("ok", true).put("found", false) else JSONObject().put("ok", false).put("error", "Ingen nettforbindelse")
  }
}

/** One line of maintenance, "Avkalke, hver 3. måned, sist 2026-10-01", read as in js/plan.js. */
class Care(val what: String, private val every: Long, private val unit: String, private val last: LocalDate?) {
  /** When it is due next, or null when it was never done. */
  fun next(): LocalDate? = when (unit) { "dag" -> last?.plusDays(every); "uke" -> last?.plusWeeks(every); "måned" -> last?.plusMonths(every); else -> last?.plusYears(every) }

  companion object {
    private val LINE = Regex("^(.+?),?\\s+hver(?:t)?\\s+(?:(\\d{1,3})\\.?\\s+)?(dag|uke|måned|år)\\s*(?:,?\\s*sist\\s+(\\d{4}-\\d{2}-\\d{2}))?$", RegexOption.IGNORE_CASE)
    fun parse(line: String): Care? {
      val g = LINE.find(line.trim())?.groupValues ?: return null
      val every = if (g[2].isEmpty()) 1L else g[2].toLong()
      if (every < 1) return null
      return Care(g[1].trim(), every, g[3].lowercase(), if (g[4].isEmpty()) null else runCatching { LocalDate.parse(g[4]) }.getOrNull() ?: return null)
    }
  }
}

/**
 * Daily look through the vault for warranties ("Garanti til") that run out soon, with a notification for each:
 * once when it comes within the warning period from the settings (60 days by default), and again a week before.
 */
object Warranty {
  private const val WORK = "warranty-check"
  private const val CHANNEL = "warranty"

  fun schedule(c: Context) {
    WorkManager.getInstance(c).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP,
      PeriodicWorkRequestBuilder<WarrantyWorker>(1, TimeUnit.DAYS).build())
  }

  data class Soon(val path: String, val name: String, val date: LocalDate, val days: Long)

  /** The things in the vault that are still owned; books are left out. Everything below looks through this list. */
  fun things(v: Vault): List<Notes.Note> = v.list(setOf(".trash", ".git", ".obsidian")).mapNotNull { e ->
    if (!e.path.endsWith(".md", true) || e.size > 512 * 1024) null
    else runCatching { v.readBytes(e.path)?.toString(Charsets.UTF_8)?.let { Notes.parse(e.path, it) } }.getOrNull()?.takeIf { !it.book && !it.gone }
  }
  private fun day(n: Notes.Note, key: String) = Notes.date(n.props[key])?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

  /** The items whose warranty runs out within [warnDays] days. */
  fun soon(things: List<Notes.Note>, warnDays: Int, today: LocalDate = LocalDate.now()): List<Soon> = things.mapNotNull { n ->
    val date = day(n, "Garanti til") ?: return@mapNotNull null
    val days = ChronoUnit.DAYS.between(today, date)
    if (days in 0..warnDays.toLong()) Soon(n.path, n.name, date, days) else null
  }

  data class Loan(val path: String, val name: String, val who: String, val due: LocalDate)

  /** Things lent out ("Utlånt til") whose "Tilbake innen" is today or has passed. */
  fun loansDue(things: List<Notes.Note>, today: LocalDate = LocalDate.now()): List<Loan> = things.mapNotNull { n ->
    val who = Notes.text(n.props["Utlånt til"]).ifEmpty { return@mapNotNull null }
    val due = day(n, "Tilbake innen") ?: return@mapNotNull null
    if (due.isAfter(today)) null else Loan(n.path, n.name, who, due)
  }

  /** Maintenance ("Vedlikehold") due within [days] days, or overdue. */
  data class Job(val path: String, val name: String, val what: String, val date: LocalDate)

  fun careDue(things: List<Notes.Note>, days: Long = 0, today: LocalDate = LocalDate.now()): List<Job> = things.flatMap { n ->
    Notes.list(n.props["Vedlikehold"]).mapNotNull { line ->
      val c = Care.parse(line) ?: return@mapNotNull null
      val next = c.next() ?: return@mapNotNull null
      if (ChronoUnit.DAYS.between(today, next) > days) null else Job(n.path, n.name, c.what, next)
    }
  }

  fun notifyCare(c: Context, j: Job) = post(c, j.path, ("care" + j.path + j.what).hashCode(), j.name, "På tide med vedlikehold: ${j.what}.")

  /** Something to use soon: best before within the days given, or a bottle in or past its last year ([date] is then its last day). */
  data class Use(val path: String, val name: String, val date: LocalDate, val wine: Boolean)

  fun useSoon(things: List<Notes.Note>, days: Int, today: LocalDate = LocalDate.now()): List<Use> = things.mapNotNull { n ->
    val best = day(n, "Best før")
    val last = Notes.number(n.props["Drikkes til"])?.toInt()
    if (best != null && ChronoUnit.DAYS.between(today, best) <= days) Use(n.path, n.name, best, false)
    else if (last != null && last in 1000..today.year) Use(n.path, n.name, LocalDate.of(last, 12, 31), true)
    else null
  }

  fun bestDays(v: Vault): Int = runCatching {
    JSONObject(v.readBytes(".inventarium/innstillinger.json")!!.toString(Charsets.UTF_8)).optInt("bestDays", 14)
  }.getOrDefault(14)

  /** Said once when the time comes near, and for food once more when two days are left. */
  private fun useStage(u: Use, today: LocalDate = LocalDate.now()) =
    "${u.path}|${u.date}|" + if (!u.wine && ChronoUnit.DAYS.between(today, u.date) <= 2) "last" else "early"

  fun notifyUse(c: Context, u: Use) {
    val days = ChronoUnit.DAYS.between(LocalDate.now(), u.date)
    val date = u.date.format(DateTimeFormatter.ofPattern("d. MMMM yyyy", Locale.forLanguageTag("nb")))
    val text = when {
      u.wine -> if (days >= 0) "Bør drikkes i år." else "Burde vært drukket innen ${u.date.year}."
      days < 0 -> "Gikk ut på dato $date."
      days == 0L -> "Går ut på dato i dag."
      days == 1L -> "Går ut på dato i morgen."
      else -> "Går ut på dato om $days dager, $date."
    }
    post(c, u.path, ("use" + u.path).hashCode(), u.name, text)
  }

  fun warnDays(v: Vault): Int = runCatching {
    JSONObject(v.readBytes(".inventarium/innstillinger.json")!!.toString(Charsets.UTF_8)).optInt("warnDays", 60)
  }.getOrDefault(60)

  fun notify(c: Context, s: Soon) {
    val date = s.date.format(DateTimeFormatter.ofPattern("d. MMMM yyyy", Locale.forLanguageTag("nb")))
    val text = when (s.days) { 0L -> "Garantien går ut i dag ($date)."; 1L -> "Garantien går ut i morgen ($date)."; else -> "Garantien går ut om ${s.days} dager, $date." }
    post(c, s.path, s.path.hashCode(), s.name, text)
  }

  fun notifyLoan(c: Context, l: Loan) {
    val date = l.due.format(DateTimeFormatter.ofPattern("d. MMMM", Locale.forLanguageTag("nb")))
    post(c, l.path, ("loan" + l.path).hashCode(), l.name, "Utlånt til ${l.who}, skulle vært tilbake $date.")
  }

  private fun post(c: Context, path: String, id: Int, title: String, text: String) {
    if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    val nm = c.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Garantier", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Varsel når garantien på en eiendel snart går ut, noe du har lånt ut skal tilbake, mat og vin bør brukes, eller noe trenger vedlikehold"
      })
    }
    val route = "#/i/" + path.split('/').joinToString("/") { Uri.encode(it) }
    val open = Intent(c, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, route).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    nm.notify(id, NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(title).setContentText(text)
      .setContentIntent(pi).setAutoCancel(true).build())
  }

  fun run(c: Context) {
    val v = Backup.vaultFromPrefs(c) ?: return
    val prefs = c.getSharedPreferences("inventarium", Context.MODE_PRIVATE)
    val done = prefs.getStringSet("warranty_notified", emptySet()).orEmpty().toMutableSet()
    // Lent things that should be back: once, on the due date (or the first day after it the check runs).
    val loans = prefs.getStringSet("loan_notified", emptySet()).orEmpty().toMutableSet()
    val things = things(v)
    val due = loansDue(things)
    for (l in due) { val key = "${l.path}|${l.due}"; if (key !in loans) { notifyLoan(c, l); loans.add(key) } }
    prefs.edit().putStringSet("loan_notified", loans.filter { k -> due.any { "${it.path}|${it.due}" == k } }.toSet()).apply()
    val said = prefs.getStringSet("use_notified", emptySet()).orEmpty()
    val stages = useSoon(things, bestDays(v)).associateBy { useStage(it) }
    for ((key, u) in stages) if (key !in said) notifyUse(c, u)
    prefs.edit().putStringSet("use_notified", stages.keys.toSet()).apply()
    // Maintenance: once when it is due; doing it moves the date, so the next time is a new one.
    val jobs = careDue(things).associateBy { "${it.path}|${it.what}|${it.date}" }
    val told = prefs.getStringSet("care_notified", emptySet()).orEmpty()
    for ((key, j) in jobs) if (key !in told) notifyCare(c, j)
    prefs.edit().putStringSet("care_notified", jobs.keys.toSet()).apply()
    Widget.refresh(c, Widget.lines(things, bestDays(v), warnDays(v)))
    val warn = warnDays(v)
    if (warn <= 0) return
    val now = soon(things, warn)
    for (s in now) {
      val stage = if (s.days <= 7) "week" else "early"
      val key = "${s.path}|${s.date}|$stage"
      if (key in done) continue
      notify(c, s)
      done.add(key)
    }
    // Forget warranties that have passed, so the list stays small.
    val keep = done.filter { k -> runCatching { !LocalDate.parse(k.split('|')[1]).isBefore(LocalDate.now()) }.getOrDefault(false) }.toSet()
    prefs.edit().putStringSet("warranty_notified", keep).apply()
  }
}

class WarrantyWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result = try { Warranty.run(applicationContext); Result.success() } catch (_: Exception) { Result.retry() }
}

/**
 * Norges Bank's daily exchange rates for a foreign receipt: the rates of the ten days up to the purchase date,
 * as Norges Bank's CSV (the web page picks the day). Only the currency and the dates are sent.
 */
object ExchangeRates {
  fun csv(currency: String, date: String): JSONObject {
    val cur = currency.uppercase(Locale.ROOT)
    if (!Regex("[A-Z]{3}").matches(cur) || cur == "NOK") return JSONObject().put("ok", false).put("error", "Ukjent valuta")
    val end = runCatching { LocalDate.parse(date) }.getOrNull() ?: LocalDate.now()
    val start = end.minusDays(10)
    val url = "https://data.norges-bank.no/api/data/EXR/B.$cur.NOK.SP?format=csv&locale=en&startPeriod=$start&endPeriod=$end"
    val con = URL(url).openConnection() as HttpURLConnection
    con.connectTimeout = 8000; con.readTimeout = 10000
    con.setRequestProperty("User-Agent", "Inventarium-app/${BuildConfig.VERSION_NAME}")
    return try {
      when (val code = con.responseCode) {
        200 -> JSONObject().put("ok", true).put("text", con.inputStream.bufferedReader().readText())
        404 -> JSONObject().put("ok", true).put("text", "")
        else -> JSONObject().put("ok", false).put("error", "Norges Bank svarte $code")
      }
    } finally { con.disconnect() }
  }
}
