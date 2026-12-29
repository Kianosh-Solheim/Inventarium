package no.kianosh.inventarium

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap

/**
 * "Inventarium i nettleseren": a small web server on the phone, so a browser on the same Wi-Fi
 * (a computer, another phone) can open the inventory at http://inventarium.local:8080.
 *
 * It is switched on in the settings, runs as a foreground service with a notification, and asks for a
 * six-digit PIN shown on the phone. A browser that signed in is remembered for 30 days. It switches
 * itself off after an hour without use. Nothing leaves the local network.
 */
object Share {
  const val PREFS = "inventarium"
  private val ports = listOf(8080, 8088, 8181, 8888, 9090, 0)
  private const val COOKIE = "inv_session"
  private const val IDLE_MS = 60 * 60 * 1000L

  @Volatile var running = false; private set
  @Volatile var pin = ""; private set
  @Volatile var error = ""
  @Volatile var hostName = "inventarium"
  @Volatile private var http: MiniHttpServer? = null
  @Volatile private var mdns: MdnsResponder? = null
  @Volatile var lastActivity = 0L
  /** Called when the state changes (for the page). */
  @Volatile var listener: (() -> Unit)? = null

  private val failures = ConcurrentHashMap<String, Pair<Int, Long>>()
  @Volatile private var vaultCache: Vault? = null

  /** The vault folder chosen in the app, kept between requests so its file index is reused. */
  private fun vault(c: Context): Vault? {
    val uri = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("vault", null) ?: return null
    vaultCache?.takeIf { it.tree.toString() == uri }?.let { return it }
    return Backup.vaultFromPrefs(c)?.also { vaultCache = it }
  }
  private val lock = Any()

  fun start(c: Context) {
    val i = Intent(c, ShareService::class.java).setAction(ShareService.ACTION_START)
    c.startForegroundService(i)
  }

  fun stop(c: Context) { c.startService(Intent(c, ShareService::class.java).setAction(ShareService.ACTION_STOP)) }

  fun port(): Int? = http?.port

  /** Every address the phone answers on right now, the short name first. */
  fun addresses(): List<String> {
    val port = http?.port ?: return emptyList()
    val suffix = if (port == 80) "" else ":$port"
    val ips = runCatching { NetworkInterface.getNetworkInterfaces().toList() }.getOrDefault(emptyList())
      .filter { runCatching { it.isUp && !it.isLoopback }.getOrDefault(false) }
      .filter { n -> listOf("rmnet", "tun", "dummy", "p2p", "lo").none { n.name.startsWith(it) } }
      .sortedBy { if (it.name.startsWith("wlan")) 0 else 1 }
      .flatMap { n -> n.inetAddresses.toList().filterIsInstance<Inet4Address>().mapNotNull { it.hostAddress } }
      .filter { !it.startsWith("169.254") }
      .distinct()
      .map { "http://$it$suffix" }
    return if (ips.isNotEmpty() && mdns != null) listOf("http://$hostName.local$suffix") + ips else ips
  }

  fun stateJson(c: Context): String = JSONObject()
    .put("running", running)
    .put("pin", if (running) pin else "")
    .put("addresses", JSONArray(addresses()))
    .put("error", error)
    .put("browsers", Sessions.count(c))
    .toString()

  internal fun startServer(c: Context) {
    stopServer()
    val ctx = c.applicationContext
    vaultCache = null
    pin = (SecureRandom().nextInt(900_000) + 100_000).toString()
    val server = MiniHttpServer { req -> handle(ctx, req) }
    server.start(ports)
    http = server
    mdns = runCatching { MdnsResponder(ctx, hostName).also { it.start() } }.getOrNull()
    error = if (addresses().isEmpty()) "Telefonen ser ikke ut til å være på et Wi-Fi-nett." else ""
    lastActivity = System.currentTimeMillis()
    running = true
    listener?.invoke()
  }

  internal fun stopServer() {
    runCatching { mdns?.stop() }; mdns = null
    runCatching { http?.stop() }; http = null
    running = false
    pin = ""
    listener?.invoke()
  }

  // ------------------------------------------------------------------ requests

  private fun handle(c: Context, req: HttpRequest): HttpResponse {
    val p = req.path
    // AI assistants have addresses and keys of their own, and never get further than these (AssistantAccess.kt).
    if (Assistant.owns(p)) {
      val who = AssistantKeys.nameOf(c, req)
      if (who != null) lastActivity = System.currentTimeMillis()
      return AssistantAccess.handle(c, req, who, vault(c))
    }
    if (p.startsWith("/api/")) {
      val api = p.removePrefix("/api/")
      when (api) {
        "session" -> return HttpResponse.json(JSONObject().put("inventarium", true).put("authed", authed(c, req))
          .put("version", BuildConfig.VERSION_NAME).put("vault", if (authed(c, req)) vault(c)?.let { runCatching { it.name() }.getOrNull() } ?: JSONObject.NULL else JSONObject.NULL).toString())
        "login" -> return login(c, req)
        "logout" -> { Sessions.remove(c, req.cookie(COOKIE)); return HttpResponse.json("{\"ok\":true}").header("Set-Cookie", "$COOKIE=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict") }
      }
      if (!authed(c, req)) return HttpResponse.error(401, "Logg inn med PIN-koden som vises på telefonen.")
      lastActivity = System.currentTimeMillis()
      val v = vault(c) ?: return HttpResponse.error(409, "Ingen mappe er valgt i appen på telefonen.")
      return try {
        when {
          api == "ocr" && req.method == "POST" -> {
            if (req.contentLength > 30L * 1024 * 1024) return HttpResponse.error(413, "Bildet er for stort")
            HttpResponse.json(Ocr.read(c, req.body.readBytes()).toString())
          }
          api == "book" -> HttpResponse.json(BookLookup.lookup(req.query["isbn"].orEmpty()).toString())
          api == "rates" -> HttpResponse.json(ExchangeRates.csv(req.query["cur"].orEmpty(), req.query["date"].orEmpty()).toString())
          api == "lookup" -> HttpResponse.json(BarcodeLookup.lookup(req.query["code"].orEmpty()).toString())
          api == "list" && req.method == "GET" -> HttpResponse.json(JSONObject().put("ok", true).put("files", JSONArray(v.listJson(setOf(".trash", ".git", ".obsidian")))).toString())
          api == "rooms" && req.method == "GET" -> HttpResponse.json(rooms(c).state().toString())
          api == "exists" -> { v.list(); HttpResponse.json(JSONObject().put("exists", v.exists(req.query["path"].orEmpty())).toString()) }
          api == "file" && req.method == "PUT" -> {
            val path = safePath(req.query["path"])
            if (req.contentLength > 200L * 1024 * 1024) return HttpResponse.error(413, "Filen er for stor")
            val bytes = req.body.readBytes()
            synchronized(lock) { v.list(); v.writeBytes(path, bytes) }
            HttpResponse.json("{\"ok\":true}")
          }
          api == "trash" && req.method == "POST" -> {
            val path = safePath(JSONObject(req.bodyText()).optString("path"))
            val to = synchronized(lock) { v.list(); v.trash(path) }
            HttpResponse.json(JSONObject().put("ok", true).put("path", to).toString())
          }
          api == "rename" && req.method == "POST" -> {
            val b = JSONObject(req.bodyText())
            val to = synchronized(lock) { v.list(); v.rename(safePath(b.optString("path")), b.optString("name").replace("/", "")) }
            HttpResponse.json(JSONObject().put("ok", true).put("path", to).toString())
          }
          api == "move" && req.method == "POST" -> {
            val b = JSONObject(req.bodyText())
            val to = synchronized(lock) { v.move(safePath(b.optString("path")), safePath(b.optString("to"))) }
            HttpResponse.json(JSONObject().put("ok", true).put("path", to).toString())
          }
          api == "prune" && req.method == "POST" -> {
            val gone = synchronized(lock) { v.prune(safePath(JSONObject(req.bodyText()).optString("path"))) }
            HttpResponse.json(JSONObject().put("ok", true).put("gone", gone).toString())
          }
          api == "assistant" && req.method == "GET" -> HttpResponse.json(AssistantAccess.stateJson(c))
          api == "assistant/file" && req.method == "GET" -> AssistantAccess.suggestions(c).file(req.query["name"].orEmpty())
            ?.let { HttpResponse.Bytes(200, Vault.mimeOf(it.name), it.readBytes()) } ?: HttpResponse.error(404, "Fant ikke filen")
          api == "assistant/key" && req.method == "POST" -> HttpResponse.json(AssistantKeys.create(c, JSONObject(req.bodyText(4096)).optString("name")).toString()).also { listener?.invoke() }
          api == "assistant/forget" && req.method == "POST" -> {
            AssistantKeys.remove(c, JSONObject(req.bodyText(4096)).optString("name")); listener?.invoke()
            HttpResponse.json("{\"ok\":true}")
          }
          api == "assistant/decide" && req.method == "POST" -> {
            val b = JSONObject(req.bodyText(16 * 1024))
            HttpResponse.json(AssistantAccess.decide(c, b.optString("id"), b.optString("status"), b.optString("path"))).also { listener?.invoke() }
          }
          else -> HttpResponse.error(404, "Ukjent adresse")
        }
      } catch (e: Exception) { HttpResponse.error(500, e.message ?: e.javaClass.simpleName) }
    }
    if (p.startsWith("/vault/")) {
      if (!authed(c, req)) return HttpResponse.error(401, "Ikke innlogget")
      val v = vault(c) ?: return HttpResponse.error(409, "Ingen mappe")
      val path = runCatching { safePath(p.removePrefix("/vault/")) }.getOrNull() ?: return HttpResponse.error(400, "Ugyldig sti")
      lastActivity = System.currentTimeMillis()
      // A file made in the app since the last listing is not in the index yet: list once more then.
      val bytes = runCatching { v.readBytes(path) }.getOrNull()
        ?: runCatching { v.list(); v.readBytes(path) }.getOrNull()
        ?: return HttpResponse.error(404, "Fant ikke filen")
      return HttpResponse.Bytes(200, Vault.mimeOf(path), bytes)
    }
    if (p == "/rom" || p.startsWith("/rom/")) {
      if (!authed(c, req)) return HttpResponse.error(401, "Ikke innlogget")
      lastActivity = System.currentTimeMillis()
      return room(c, req, p.removePrefix("/rom").trimStart('/').ifEmpty { "index.html" })
    }
    // The page itself (the same files as in the app). It asks for the PIN when not signed in.
    val file = p.trimStart('/').ifEmpty { "index.html" }
    if (file.contains("..")) return HttpResponse.error(400, "Ugyldig adresse")
    val bytes = runCatching { c.assets.open("web/$file").use { it.readBytes() } }.getOrNull() ?: return HttpResponse.error(404, "Fant ikke $file")
    return HttpResponse.Bytes(200, MiniHttpServer.mimeFor(file), bytes)
      .header("Cache-Control", if (file == "index.html") "no-store" else "private, max-age=300")
  }

  private fun safePath(raw: String?): String {
    val path = raw.orEmpty().trim('/')
    require(path.isNotEmpty() && path.split('/').none { it == ".." || it == "." || it.isEmpty() }) { "Ugyldig sti" }
    return path
  }

  private fun rooms(c: Context) = Rooms(java.io.File(c.filesDir, "rom"))

  /**
   * The 3D rooms, for a browser that is signed in. Their scripts may fetch from the rooms' own addresses only, not from the
   * vault or the api beside them.
   */
  private fun room(c: Context, req: HttpRequest, path: String): HttpResponse {
    val rooms = rooms(c)
    if (path == "_app/lagret.json") return HttpResponse.json(rooms.saved())
    if (path.startsWith("_app/")) {
      val file = Rooms.cleanPath(path.removePrefix("_app/")) ?: return HttpResponse.error(400, "Ugyldig adresse")
      val bytes = runCatching { c.assets.open("web/$file").use { it.readBytes() } }.getOrNull() ?: return HttpResponse.error(404, "Fant ikke $file")
      return HttpResponse.Bytes(200, MiniHttpServer.mimeFor(file), bytes).header("Cache-Control", "private, max-age=300")
    }
    val files = rooms.files(path) ?: return HttpResponse.error(404, "Fant ikke filen")
    val mime = MiniHttpServer.mimeFor(path)
    if (path.endsWith(".html")) {
      val host = req.header("host").takeIf { Regex("[A-Za-z0-9.:\\[\\]-]+").matches(it) } ?: return HttpResponse.error(400, "Ugyldig adresse")
      val page = Rooms.Page.html(rooms.open(path)!!.use { it.readBytes().toString(Charsets.UTF_8) }, "/rom/")
      return HttpResponse.Bytes(200, mime, page.toByteArray()).header("Content-Security-Policy",
        "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src http://$host/rom/ data: blob:; frame-src http://$host/rom/; form-action 'none'")
    }
    // The large files are fetched once, and again only after a new package.
    val tag = "\"${rooms.version()}\""
    if (req.header("if-none-match") == tag) return HttpResponse.Bytes(304, mime, ByteArray(0)).header("ETag", tag).header("Cache-Control", "private, no-cache")
    val body = if (files.size == 1) HttpResponse.FileBody(files[0], mime) else HttpResponse.Joined(files, mime)
    return body.header("ETag", tag).header("Cache-Control", "private, no-cache")
  }

  private fun authed(c: Context, req: HttpRequest) = Sessions.valid(c, req.cookie(COOKIE))

  private fun login(c: Context, req: HttpRequest): HttpResponse {
    val now = System.currentTimeMillis()
    val (count, until) = failures[req.remote] ?: (0 to 0L)
    if (until > now) return HttpResponse.error(429, "For mange feil. Prøv igjen om ${((until - now) / 1000) + 1} sekunder.")
    val given = runCatching { JSONObject(req.bodyText(4096)).optString("pin") }.getOrDefault("").filter { it.isDigit() }
    if (given.isEmpty() || pin.isEmpty() || !MessageDigest.isEqual(given.toByteArray(), pin.toByteArray())) {
      val n = count + 1
      failures[req.remote] = if (n >= 5) 0 to now + 60_000 else n to 0L
      return HttpResponse.error(401, if (n >= 5) "Feil PIN-kode. Låst i ett minutt." else "Feil PIN-kode.")
    }
    failures.remove(req.remote)
    lastActivity = now
    val token = Sessions.create(c)
    listener?.invoke()
    return HttpResponse.json("{\"ok\":true}").header("Set-Cookie", "$COOKIE=$token; Path=/; Max-Age=${30 * 24 * 3600}; HttpOnly; SameSite=Strict")
  }

  internal fun idleTooLong() = System.currentTimeMillis() - lastActivity > IDLE_MS
}

/** Browsers that signed in, remembered for 30 days. Only a hash of each token is kept. */
internal object Sessions {
  private const val KEY = "share_sessions"
  private const val DAYS_30 = 30L * 24 * 60 * 60 * 1000

  private fun prefs(c: Context) = c.getSharedPreferences(Share.PREFS, Context.MODE_PRIVATE)
  private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
  private fun live(c: Context, now: Long) = prefs(c).getStringSet(KEY, emptySet()).orEmpty().filter { (it.substringAfter('|').toLongOrNull() ?: 0L) > now }

  fun create(c: Context): String {
    val token = ByteArray(24).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    val now = System.currentTimeMillis()
    prefs(c).edit().putStringSet(KEY, (live(c, now) + "${sha(token)}|${now + DAYS_30}").toSet()).apply()
    return token
  }

  fun valid(c: Context, token: String): Boolean {
    if (token.length < 32) return false
    val h = sha(token)
    return live(c, System.currentTimeMillis()).any { MessageDigest.isEqual(it.substringBefore('|').toByteArray(), h.toByteArray()) }
  }

  fun remove(c: Context, token: String) {
    if (token.isEmpty()) return
    val h = sha(token)
    prefs(c).edit().putStringSet(KEY, live(c, System.currentTimeMillis()).filter { it.substringBefore('|') != h }.toSet()).apply()
  }

  fun count(c: Context) = live(c, System.currentTimeMillis()).size

  fun clear(c: Context) { prefs(c).edit().remove(KEY).apply() }
}

class ShareService : Service() {
  companion object {
    const val ACTION_START = "no.kianosh.inventarium.SHARE_START"
    const val ACTION_STOP = "no.kianosh.inventarium.SHARE_STOP"
    private const val CHANNEL = "share"
    private const val NOTIFICATION_ID = 4712
  }

  private var wifiLock: WifiManager.WifiLock? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var watchdog: Thread? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) { shutdown(); return START_NOT_STICKY }
    goForeground("Starter …")
    try {
      Share.startServer(this)
      goForeground(Share.addresses().firstOrNull() ?: "Ikke på Wi-Fi")
      acquireLocks()
      startWatchdog()
    } catch (e: Exception) {
      Share.error = "Kunne ikke starte: ${e.message}"
      shutdown()
    }
    return START_NOT_STICKY
  }

  private fun goForeground(address: String) {
    val nm = getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Inventarium i nettleseren", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Vises mens inventaret kan åpnes fra en nettleser på samme Wi-Fi"
        setShowBadge(false)
      })
    }
    val im = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val stop = PendingIntent.getService(this, 1, Intent(this, ShareService::class.java).setAction(ACTION_STOP), im)
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let { PendingIntent.getActivity(this, 2, it, im) }
    val pinText = Share.pin.takeIf { it.isNotBlank() }?.let { "  ·  PIN ${it.chunked(3).joinToString(" ")}" }.orEmpty()
    val n: Notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_sys_upload_done)
      .setContentTitle("Inventarium er åpent i nettleseren")
      .setContentText("$address$pinText")
      .setStyle(NotificationCompat.BigTextStyle().bigText("Åpne $address i en nettleser på samme Wi-Fi.$pinText"))
      .setOngoing(true).setOnlyAlertOnce(true).setPriority(NotificationCompat.PRIORITY_LOW)
      .apply { open?.let { setContentIntent(it) } }
      .addAction(0, "Slå av", stop)
      .build()
    if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(NOTIFICATION_ID, n)
  }

  @Suppress("DEPRECATION")
  private fun acquireLocks() {
    runCatching {
      val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
      wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Inventarium:share").apply { setReferenceCounted(false); acquire() }
    }
    runCatching {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      // Held until the server is switched off (it also switches off by itself after an hour unused).
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Inventarium:share").apply { setReferenceCounted(false); acquire(2 * 60 * 60 * 1000L) }
    }
  }

  private fun startWatchdog() {
    watchdog?.interrupt()
    watchdog = Thread {
      try {
        while (!Thread.currentThread().isInterrupted && Share.running) {
          Thread.sleep(30_000)
          runCatching { if (wakeLock?.isHeld == true) wakeLock?.acquire(2 * 60 * 60 * 1000L) }
          if (Share.idleTooLong()) { Share.error = "Slått av etter en time uten bruk."; shutdown(); break }
        }
      } catch (_: InterruptedException) { }
    }.apply { isDaemon = true; start() }
  }

  private fun shutdown() {
    watchdog?.interrupt(); watchdog = null
    Share.stopServer()
    runCatching { wifiLock?.release() }; wifiLock = null
    runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }; wakeLock = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    if (Share.running) Share.stopServer()
    runCatching { wifiLock?.release() }
    runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
    super.onDestroy()
  }
}
