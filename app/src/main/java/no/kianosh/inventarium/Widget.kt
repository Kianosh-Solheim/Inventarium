package no.kianosh.inventarium

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.concurrent.Executors

/**
 * The widget on the home screen: scan, something new, and the three things that come up first (best before, a warranty,
 * a loan, maintenance, something running low). What it shows is kept from the last look through the vault: by the daily
 * check, and each time the app is left.
 */
class Widget : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) { for (id in ids) m.updateAppWidget(id, view(c)) }
  override fun onEnabled(c: Context) = look(c)

  companion object {
    private const val KEY = "widget_lines"
    private val io = Executors.newSingleThreadExecutor()

    /** The first [max] things to know about, soonest first. */
    fun lines(things: List<Notes.Note>, bestDays: Int, warnDays: Int, today: LocalDate = LocalDate.now(), max: Int = 3): List<String> {
      val out = ArrayList<Pair<LocalDate, String>>()
      fun left(d: LocalDate) = when (val n = ChronoUnit.DAYS.between(today, d)) { 0L -> "i dag"; 1L -> "i morgen"; else -> if (n < 0) "på overtid" else "om $n dager" }
      for (u in Warranty.useSoon(things, bestDays, today)) out.add(u.date to if (u.wine) "${u.name}: bør drikkes nå" else if (u.date.isBefore(today)) "${u.name}: gått ut på dato" else "${u.name}: best før ${left(u.date)}")
      for (l in Warranty.loansDue(things, today)) out.add(l.due to "${l.name}: skal tilbake fra ${l.who}")
      for (j in Warranty.careDue(things, 7, today)) out.add(j.date to "${j.name}: ${j.what.lowercase()} ${left(j.date)}")
      if (warnDays > 0) for (s in Warranty.soon(things, warnDays, today)) out.add(s.date to "${s.name}: garantien går ut ${left(s.date)}")
      for (n in things) {
        val min = Notes.number(n.props["Minst"]) ?: continue
        val count = Notes.number(n.props["Antall"]) ?: continue
        if (count <= min) out.add(today to "${n.name}: snart tomt")
      }
      return out.sortedBy { it.first }.map { it.second }.take(max)
    }

    private fun ids(c: Context) = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, Widget::class.java))

    /** Shows [lines] from now on. */
    fun refresh(c: Context, lines: List<String>) {
      c.getSharedPreferences("inventarium", Context.MODE_PRIVATE).edit().putString(KEY, lines.joinToString("\n")).apply()
      val ids = ids(c)
      if (ids.isNotEmpty()) AppWidgetManager.getInstance(c).updateAppWidget(ids, view(c))
    }

    /** Looks through the vault again, off the main thread, when there is a widget to show it in. */
    fun look(context: Context) {
      val c = context.applicationContext
      if (ids(c).isEmpty()) return
      io.execute { runCatching { Backup.vaultFromPrefs(c)?.let { v -> refresh(c, lines(Warranty.things(v), Warranty.bestDays(v), Warranty.warnDays(v))) } } }
    }

    private fun open(c: Context, route: String): PendingIntent = PendingIntent.getActivity(c, ("widget$route").hashCode(),
      Intent(c, MainActivity::class.java).putExtra(MainActivity.EXTRA_ROUTE, route).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun view(c: Context): RemoteViews {
      val text = c.getSharedPreferences("inventarium", Context.MODE_PRIVATE).getString(KEY, "").orEmpty()
      return RemoteViews(c.packageName, R.layout.widget).apply {
        setTextViewText(R.id.widget_lines, text.ifEmpty { c.getString(R.string.widget_nothing) })
        setOnClickPendingIntent(R.id.widget_root, open(c, "#/"))
        setOnClickPendingIntent(R.id.widget_scan, open(c, "#/skann"))
        setOnClickPendingIntent(R.id.widget_new, open(c, "#/ny"))
        setOnClickPendingIntent(R.id.widget_list, open(c, "#/handleliste"))
      }
    }
  }
}
