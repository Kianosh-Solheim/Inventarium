package no.kianosh.inventarium

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.provider.MediaStore
import android.util.Base64
import android.view.KeyEvent
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * One full-screen WebView. The page (assets/web) is the whole app; this class gives it the vault folder,
 * the file picker and camera, saving of exports and the backup.
 *
 * The page is served from https://appassets.androidplatform.net/assets/web/, and the vault's files from
 * https://appassets.androidplatform.net/vault/<path>, so images and PDFs load like any web file.
 */
class MainActivity : ComponentActivity() {
  companion object {
    /** A page address (#/i/…) to open, from a notification. */
    const val EXTRA_ROUTE = "route"
  }

  private lateinit var web: WebView
  private var vault: Vault? = null
  private val io = Executors.newSingleThreadExecutor()

  private var fileCallback: ValueCallback<Array<Uri>>? = null
  private var cameraUri: Uri? = null
  private var pendingSave: ByteArray? = null

  private val prefs by lazy { getSharedPreferences("inventarium", MODE_PRIVATE) }

  private val pickVault = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val uri = treeResult(r) ?: return@registerForActivityResult emit("vault", JSONObject().put("ok", false))
    prefs.edit().putString("vault", uri.toString()).apply()
    vault = Vault(this, uri)
    io.execute { emit("vault", JSONObject().put("ok", true).put("name", vault?.name())) }
  }

  private val pickBackupTarget = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val uri = treeResult(r) ?: return@registerForActivityResult emit("backupTarget", JSONObject().put("ok", false))
    io.execute {
      val name = Vault(this, uri).name()
      Backup.setTarget(this, uri, name)
      emit("backupTarget", JSONObject().put("ok", true).put("name", name))
    }
  }

  private val pickRestore = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val uri = r.data?.data
    val v = vault
    if (r.resultCode != RESULT_OK || uri == null || v == null) return@registerForActivityResult emit("restore", JSONObject().put("ok", false))
    io.execute {
      val res = runCatching { Backup.restore(this, v, uri) }.getOrElse { JSONObject().put("ok", false).put("error", it.message ?: "Feil") }
      emit("restore", res)
    }
  }

  private val saveDocument = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val uri = r.data?.data
    val bytes = pendingSave
    pendingSave = null
    if (r.resultCode != RESULT_OK || uri == null || bytes == null) return@registerForActivityResult emit("saved", JSONObject().put("ok", false))
    io.execute {
      val ok = runCatching { contentResolver.openOutputStream(uri, "wt")?.use { it.write(bytes) } != null }.getOrDefault(false)
      emit("saved", JSONObject().put("ok", ok))
    }
  }

  private val rooms by lazy { Rooms(File(filesDir, "rom")) }
  private val pickRooms = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val clip = r.data?.clipData
    val uris = if (clip != null) (0 until clip.itemCount).map { clip.getItemAt(it).uri } else listOfNotNull(r.data?.data)
    if (r.resultCode == RESULT_OK && uris.isNotEmpty()) io.execute { takeRooms(uris.map { u -> nameOf(u) to { contentResolver.openInputStream(u) } }) }
  }

  /** Takes in the zips of a room package one by one. The page hears how it goes through "rooms" events. */
  private fun takeRooms(zips: List<Pair<String, () -> java.io.InputStream?>>) {
    val errors = JSONArray()
    for ((n, zip) in zips.withIndex()) {
      fun say(bytes: Long) = emit("rooms", JSONObject().put("state", "reading").put("name", zip.first).put("at", n + 1).put("of", zips.size).put("bytes", bytes))
      say(0)
      runCatching { rooms.add(zip.second() ?: throw IllegalStateException("Fikk ikke åpnet filen"), ::say) }
        .onFailure { errors.put("${zip.first}: ${it.message ?: it.javaClass.simpleName}") }
    }
    emit("rooms", JSONObject().put("state", "done").put("errors", errors))
  }

  /** Keeps the print view alive until the print dialog has its pages. */
  private var printing: WebView? = null
  private val askNotificationsOnly = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }
  private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { Share.start(this) }

  private val chooseFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> deliverFiles(r) }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WindowCompat.setDecorFitsSystemWindows(window, false)
    prefs.getString("vault", null)?.let { s ->
      val uri = Uri.parse(s)
      // The permission may have been taken back (folder deleted, app data cleared on another device).
      if (contentResolver.persistedUriPermissions.any { it.uri == uri && it.isWritePermission }) vault = Vault(this, uri)
    }

    val frame = FrameLayout(this)
    frame.setBackgroundColor(getColor(R.color.ground))
    web = WebView(this)
    frame.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    setContentView(frame)
    ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
      val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
      v.setPadding(b.left, b.top, b.right, b.bottom)
      WindowInsetsCompat.CONSUMED
    }

    val loader = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
      .addPathHandler("/vault/") { path -> serveVaultFile(path) }
      .addPathHandler("/incoming/") { name -> // zips shared to the app, for the import page
        File(incoming, name).takeIf { it.parentFile == incoming && it.isFile }?.let { WebResourceResponse("application/zip", null, 200, "OK", mapOf("Cache-Control" to "no-store"), it.inputStream()) }
          ?: WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
      }
      .addPathHandler("/assistant/") { name -> // pictures and receipts that came with an assistant's suggestion
        AssistantAccess.suggestions(this).file(name)?.let { WebResourceResponse(Vault.mimeOf(it.name), null, 200, "OK", mapOf("Cache-Control" to "no-store"), it.inputStream()) }
          ?: WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
      }
      .addPathHandler("/rom/") { path -> // the pictures of the 3D rooms, for their page in the menu
        val mime = Vault.mimeOf(path)
        (if (mime.startsWith("image/")) runCatching { rooms.open(path) }.getOrNull() else null)
          ?.let { WebResourceResponse(mime, null, 200, "OK", mapOf("Cache-Control" to "no-store"), it) }
          ?: WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
      }
      .build()

    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      setSupportZoom(false)
      mediaPlaybackRequiresUserGesture = true
    }
    web.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        loader.shouldInterceptRequest(request.url)

      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (request.url.host == "appassets.androidplatform.net") return false
        // Links out of the app open in the browser.
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
        return true
      }
    }
    web.webChromeClient = object : WebChromeClient() {
      override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean =
        showFileChooser(callback, params)
    }
    web.addJavascriptInterface(Bridge(), "InvNative")
    // Keys from a D-pad or a controller go to the page (js/dpad.js moves the focus with them).
    web.isFocusable = true
    web.isFocusableInTouchMode = true
    web.requestFocus()

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        web.evaluateJavascript("(window.inv && inv.back && inv.back()) ? 'yes' : 'no'") { handled ->
          if (handled?.contains("yes") != true) finish()
        }
      }
    })

    Updater.listener = { emit("update", it) }
    Share.listener = { emit("share", JSONObject(Share.stateJson(this))) }
    Updater.schedule(this)

    Warranty.schedule(this)

    takeSharedImage(intent)
    if (savedInstanceState != null) web.restoreState(savedInstanceState)
    else web.loadUrl("https://appassets.androidplatform.net/assets/web/index.html" + routeOf(intent))
  }

  private fun routeOf(i: Intent?): String = i?.getStringExtra(EXTRA_ROUTE)?.takeIf { it.startsWith("#/") }.orEmpty()

  /**
   * Files shared to the app: a picture (from Google Images in the browser, the gallery …) or receipts as PDF or
   * pictures (from mail, the browser, the files app), one or several, or zips to import. Kept until the page takes them.
   */
  @Volatile private var sharedImage: JSONObject? = null
  private fun takeSharedImage(i: Intent?): Boolean {
    if (i == null || (i.action != Intent.ACTION_SEND && i.action != Intent.ACTION_SEND_MULTIPLE)) return false
    @Suppress("DEPRECATION")
    val uris: List<Uri> = if (i.action == Intent.ACTION_SEND) {
      listOfNotNull(if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri)
    } else {
      (if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)).orEmpty()
    }
    val zips = uris.filter { isZip(it, i.type) }.take(10)
    if (zips.isNotEmpty()) { io.execute { keepZips(zips) }; return true }
    val files = JSONArray()
    var total = 0L
    for (uri in uris.take(50)) {
      val mime = contentResolver.getType(uri) ?: i.type ?: continue
      if (!mime.startsWith("image/") && mime != "application/pdf") continue
      val bytes = runCatching { contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() ?: continue
      if (bytes.size > 25 * 1024 * 1024 || total + bytes.size > 80L * 1024 * 1024) continue
      total += bytes.size
      val name = nameOf(uri)
      files.put(JSONObject().put("mime", mime).put("name", name).put("data", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)))
    }
    if (files.length() == 0) return false
    val first = files.getJSONObject(0)
    sharedImage = JSONObject().put("ok", true).put("mime", first.getString("mime")).put("data", first.getString("data")).put("files", files)
    return true
  }

  private fun nameOf(uri: Uri): String = runCatching {
    contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
  }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: ""

  private fun isZip(uri: Uri, type: String?): Boolean {
    val mime = contentResolver.getType(uri) ?: type ?: ""
    return mime == "application/zip" || mime == "application/x-zip-compressed" || nameOf(uri).endsWith(".zip", ignoreCase = true)
  }

  /** Zips can be large, so they are copied to the cache and read by the page from /incoming/, not passed as text. */
  private val incoming by lazy { File(cacheDir, "incoming") }
  private fun keepZips(uris: List<Uri>) {
    val zips = JSONArray()
    runCatching {
      incoming.deleteRecursively()
      incoming.mkdirs()
      for ((n, uri) in uris.withIndex()) {
        val file = File(incoming, "$n-${System.currentTimeMillis()}.zip")
        val ok = runCatching { contentResolver.openInputStream(uri)?.use { from -> file.outputStream().use { from.copyTo(it) } } != null }.getOrDefault(false)
        if (ok) zips.put(JSONObject().put("name", nameOf(uri).ifEmpty { "delt.zip" }).put("url", "https://appassets.androidplatform.net/incoming/${file.name}"))
      }
    }
    // A room package goes to the rooms, not to the vault.
    val packs = (0 until zips.length()).map { zips.getJSONObject(it) }.filter { z ->
      runCatching { java.util.zip.ZipFile(File(incoming, z.getString("url").substringAfterLast('/'))).use { it.getEntry(Rooms.MANIFEST) != null } }.getOrDefault(false)
    }
    if (packs.isNotEmpty()) {
      sharedImage = JSONObject().put("ok", true).put("rooms", true)
      emit("shared", JSONObject().put("ok", true))
      takeRooms(packs.map { z -> z.getString("name") to { File(incoming, z.getString("url").substringAfterLast('/')).inputStream() } })
      incoming.deleteRecursively()
      return
    }
    if (zips.length() == 0) return
    sharedImage = JSONObject().put("ok", true).put("zips", zips)
    emit("shared", JSONObject().put("ok", true))   // a page that is still loading asks by itself when it is ready
  }

  /**
   * A D-pad's middle button and a controller's A button press what has focus, like Enter; B goes back.
   * The arrows reach the page as they are.
   */
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val to = when (event.keyCode) {
      KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_BUTTON_SELECT -> KeyEvent.KEYCODE_ENTER
      KeyEvent.KEYCODE_BUTTON_B -> KeyEvent.KEYCODE_BACK
      else -> null
    }
    if (to != null) {
      if (to == KeyEvent.KEYCODE_BACK) {
        if (event.action == KeyEvent.ACTION_UP) onBackPressedDispatcher.onBackPressed()
        return true
      }
      if (!web.hasFocus()) web.requestFocus()
      return web.dispatchKeyEvent(KeyEvent(event.downTime, event.eventTime, event.action, to, event.repeatCount, event.metaState))
    }
    if (event.keyCode in KeyEvent.KEYCODE_DPAD_UP..KeyEvent.KEYCODE_DPAD_RIGHT && !web.hasFocus()) web.requestFocus()
    return super.dispatchKeyEvent(event)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (takeSharedImage(intent)) { if (sharedImage != null) emit("shared", JSONObject().put("ok", true)); return }
    val r = routeOf(intent)
    if (r.isNotEmpty()) web.evaluateJavascript("location.hash = ${JSONObject.quote(r)}", null)
  }

  override fun onResume() { super.onResume(); Updater.foreground = true }
  override fun onPause() { super.onPause(); Updater.foreground = false }
  override fun onStop() { super.onStop(); Widget.look(this) }

  override fun onDestroy() {
    Updater.listener = null
    Share.listener = null
    super.onDestroy()
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    web.saveState(outState)
  }

  private fun serveVaultFile(rawPath: String): WebResourceResponse? {
    val v = vault ?: return null
    // The loader hands over the URL's path already decoded.
    val path = rawPath
    val stream = runCatching { v.open(path) }.getOrNull() ?: return WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
    val mime = Vault.mimeOf(path)
    return WebResourceResponse(mime, if (mime.startsWith("text/")) "utf-8" else null, 200, "OK", mapOf("Cache-Control" to "no-store"), stream)
  }

  private fun treeResult(r: ActivityResult): Uri? {
    val uri = r.data?.data ?: return null
    if (r.resultCode != RESULT_OK) return null
    contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    return uri
  }

  private fun openTree(launcher: androidx.activity.result.ActivityResultLauncher<Intent>) {
    val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
      Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
    )
    launcher.launch(i)
  }

  /** Sends an event to the page: window.invNative.emit(name, data). */
  private fun emit(event: String, data: JSONObject) {
    val js = "window.invNative && window.invNative.emit(${JSONObject.quote(event)}, $data)"
    web.post { web.evaluateJavascript(js, null) }
  }

  // ------------------------------------------------------------------ file picker and camera

  private fun showFileChooser(callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean {
    fileCallback?.onReceiveValue(null)
    fileCallback = callback
    cameraUri = null
    val accept = params.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }
    val wantsImages = accept.isEmpty() || accept.any { it.startsWith("image") }

    val camera = if (wantsImages) cameraIntent() else null
    if (params.isCaptureEnabled && camera != null) {
      return launchChooser(camera)
    }
    val pick = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
      if (accept.isNotEmpty()) putExtra(Intent.EXTRA_MIME_TYPES, accept.map { if (it.startsWith(".")) "application/octet-stream" else it }.toTypedArray())
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
    }
    return launchChooser(pick)
  }

  private fun launchChooser(intent: Intent): Boolean = try {
    chooseFiles.launch(intent); true
  } catch (_: ActivityNotFoundException) {
    fileCallback?.onReceiveValue(null); fileCallback = null; false
  }

  private fun cameraIntent(): Intent? {
    val dir = File(cacheDir, "camera").apply { mkdirs() }
    dir.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 86_400_000) it.delete() }
    val file = File(dir, "bilde-${System.currentTimeMillis()}.jpg")
    val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
    cameraUri = uri
    return Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, uri)
      .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
  }

  private fun deliverFiles(r: ActivityResult) {
    val cb = fileCallback ?: return
    fileCallback = null
    val uris = ArrayList<Uri>()
    if (r.resultCode == RESULT_OK) {
      val data = r.data
      val clip = data?.clipData
      if (clip != null) for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
      else data?.data?.let { uris.add(it) }
      if (uris.isEmpty()) cameraUri?.let { uris.add(it) }
    }
    cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
  }

  // ------------------------------------------------------------------ the page's bridge

  inner class Bridge {
    private fun err(e: Throwable) = JSONObject().put("ok", false).put("error", e.message ?: e.javaClass.simpleName).toString()
    private fun ok() = JSONObject().put("ok", true).toString()

    /** What was shared to the app, once: {ok, mime, data, files}, {ok, zips: [{name, url}]} or {ok: false}. */
    @JavascriptInterface
    fun takeShared(): String { val s = sharedImage; sharedImage = null; return (s ?: JSONObject().put("ok", false)).toString() }

    @JavascriptInterface
    fun info(): String = JSONObject()
      .put("platform", "android")
      .put("version", BuildConfig.VERSION_NAME)
      .put("vault", vault?.let { runCatching { it.name() }.getOrNull() } ?: JSONObject.NULL)
      .toString()

    @JavascriptInterface
    fun pickVault() { runOnUiThread { openTree(pickVault) } }

    @JavascriptInterface
    fun list(): String = try {
      val v = vault ?: throw IllegalStateException("Ingen mappe valgt")
      JSONObject().put("ok", true).put("files", org.json.JSONArray(v.listJson(setOf(".trash", ".git", ".obsidian")))).toString()
    } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun writeText(path: String, text: String): String = try {
      (vault ?: throw IllegalStateException("Ingen mappe valgt")).writeBytes(path, text.toByteArray(Charsets.UTF_8)); ok()
    } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun writeBase64(path: String, b64: String): String = try {
      (vault ?: throw IllegalStateException("Ingen mappe valgt")).writeBytes(path, Base64.decode(b64, Base64.DEFAULT)); ok()
    } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun exists(path: String): Boolean = vault?.exists(path) ?: false

    @JavascriptInterface
    fun trash(path: String): String = try {
      JSONObject().put("ok", true).put("path", (vault ?: throw IllegalStateException("Ingen mappe valgt")).trash(path)).toString()
    } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun move(path: String, target: String): String = try {
      JSONObject().put("ok", true).put("path", (vault ?: throw IllegalStateException("Ingen mappe valgt")).move(path, target)).toString()
    } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun prune(dir: String): Boolean = runCatching { vault?.prune(dir) ?: false }.getOrDefault(false)

    @JavascriptInterface
    fun rename(path: String, newName: String): String = try {
      JSONObject().put("ok", true).put("path", (vault ?: throw IllegalStateException("Ingen mappe valgt")).rename(path, newName)).toString()
    } catch (e: Exception) { err(e) }

    /** Asks where to save a file (an export), then writes it there. Answers with the "saved" event. */
    @JavascriptInterface
    fun saveFile(name: String, mime: String, b64: String) {
      pendingSave = Base64.decode(b64, Base64.DEFAULT)
      val i = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name)
      runOnUiThread { saveDocument.launch(i) }
    }

    /** Opens a file of the vault (a receipt) in another app, such as a PDF reader. */
    @JavascriptInterface
    fun openExternally(path: String) {
      val v = vault ?: return
      io.execute {
        try {
          val bytes = v.readBytes(path) ?: return@execute
          val dir = File(cacheDir, "camera").apply { mkdirs() }
          val f = File(dir, path.substringAfterLast('/'))
          f.writeBytes(bytes)
          val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", f)
          val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, Vault.mimeOf(path)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          runOnUiThread { runCatching { startActivity(Intent.createChooser(i, null)) } }
        } catch (_: Exception) { }
      }
    }

    @JavascriptInterface
    fun backupConfig(): String = Backup.configJson(this@MainActivity)

    @JavascriptInterface
    fun setBackupConfig(json: String): String = try { Backup.setConfig(this@MainActivity, json); ok() } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun pickBackupTarget() { runOnUiThread { openTree(pickBackupTarget) } }

    @JavascriptInterface
    fun backupNow() {
      val v = vault ?: return emit("backup", JSONObject().put("ok", false).put("error", "Ingen mappe valgt"))
      io.execute {
        val r = runCatching { Backup.run(this@MainActivity, v) }.getOrElse { JSONObject().put("ok", false).put("error", it.message ?: "Feil") }
        emit("backup", r)
      }
    }

    /** Opens Google's barcode scanner. Answers with the "barcode" event: {ok, value} or {ok: false}. */
    @JavascriptInterface
    fun scanBarcode() {
      runOnUiThread {
        try {
          com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(this@MainActivity).startScan()
            .addOnSuccessListener { b -> emit("barcode", JSONObject().put("ok", true).put("value", b.rawValue ?: "").put("format", b.format)) }
            .addOnCanceledListener { emit("barcode", JSONObject().put("ok", false)) }
            .addOnFailureListener { e -> emit("barcode", JSONObject().put("ok", false).put("error", e.message ?: "Skanneren kunne ikke startes")) }
        } catch (e: Exception) {
          emit("barcode", JSONObject().put("ok", false).put("error", e.message ?: "Skanneren finnes ikke på denne telefonen"))
        }
      }
    }

    /** Looks a barcode up online. Answers with the "lookup" event. */
    @JavascriptInterface
    fun lookupBarcode(code: String) {
      io.execute { emit("lookup", runCatching { BarcodeLookup.lookup(code) }.getOrElse { JSONObject().put("ok", false).put("error", netError(it)) }) }
    }

    /** Reads the text in a picture of a receipt, on the phone. Answers with the "ocr" event. */
    @JavascriptInterface
    fun ocr(base64: String) {
      io.execute { emit("ocr", runCatching { Ocr.read(this@MainActivity, android.util.Base64.decode(base64, android.util.Base64.DEFAULT)) }.getOrElse { JSONObject().put("ok", false).put("error", it.message ?: "Feil") }) }
    }

    /** Norges Bank's exchange rates around a date. Answers with the "rates" event. */
    @JavascriptInterface
    fun exchangeRates(currency: String, date: String) {
      io.execute { emit("rates", runCatching { ExchangeRates.csv(currency, date) }.getOrElse { JSONObject().put("ok", false).put("error", netError(it)) }) }
    }

    /** Looks an ISBN up online. Answers with the "book" event. */
    @JavascriptInterface
    fun lookupBook(isbn: String) {
      io.execute { emit("book", runCatching { BookLookup.lookup(isbn) }.getOrElse { JSONObject().put("ok", false).put("error", netError(it)) }) }
    }

    /** Prints a page (the insurance report, QR labels) through Android's print dialog, where "Lagre som PDF" is one choice. */
    @JavascriptInterface
    fun printHtml(html: String, title: String) {
      runOnUiThread {
        val pw = WebView(this@MainActivity)
        pw.settings.javaScriptEnabled = false
        pw.webViewClient = object : WebViewClient() {
          override fun onPageFinished(view: WebView, url: String?) {
            val pm = getSystemService(android.print.PrintManager::class.java)
            val attrs = android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build()
            pm.print(title, view.createPrintDocumentAdapter(title), attrs)
          }
        }
        printing = pw
        pw.loadDataWithBaseURL("https://appassets.androidplatform.net/assets/web/", html, "text/html", "utf-8", null)
      }
    }

    /** Asks (once, on Android 13+) to show notifications: for warranties that run out. */
    @JavascriptInterface
    fun ensureNotifications() {
      runOnUiThread {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
          !prefs.getBoolean("asked_notifications", false)) {
          prefs.edit().putBoolean("asked_notifications", true).apply()
          askNotificationsOnly.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        }
      }
    }

    /** The 3D rooms on this phone (Rooms.kt). */
    @JavascriptInterface
    fun roomsState(): String = try { rooms.state().toString() } catch (e: Exception) { err(e) }

    /** Asks for the zips of a room package. Answers with "rooms" events. */
    @JavascriptInterface
    fun roomsPick() {
      val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream"))
      runOnUiThread { runCatching { pickRooms.launch(i) } }
    }

    @JavascriptInterface
    fun roomsOpen(page: String) { runOnUiThread { startActivity(Intent(this@MainActivity, RoomActivity::class.java).putExtra(RoomActivity.EXTRA_PAGE, page)) } }

    @JavascriptInterface
    fun roomsClear(): String = try { rooms.clear(); ok() } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun shareState(): String = Share.stateJson(this@MainActivity)

    /** Starts the web server. Answers with "share" events as its state changes. */
    @JavascriptInterface
    fun shareStart() {
      runOnUiThread {
        // The notification carries the address, the PIN and "Slå av"; Android 13+ asks before showing it.
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
          askNotifications.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        } else Share.start(this@MainActivity)
      }
    }

    @JavascriptInterface
    fun shareStop() { Share.stop(this@MainActivity) }

    /** Signs out every browser that was remembered. */
    @JavascriptInterface
    fun shareForget(): String { Sessions.clear(this@MainActivity); return Share.stateJson(this@MainActivity) }

    /** The assistants' keys and the suggestions that wait. */
    @JavascriptInterface
    fun assistantState(): String = try { AssistantAccess.stateJson(this@MainActivity) } catch (e: Exception) { err(e) }

    /** Makes an access key for an assistant. This is the only time the key itself is known. */
    @JavascriptInterface
    fun assistantAddKey(name: String): String = try { AssistantKeys.create(this@MainActivity, name).toString() } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun assistantForget(name: String): String = try { AssistantKeys.remove(this@MainActivity, name); ok() } catch (e: Exception) { err(e) }

    /** Notes that a suggestion was approved (the page has then saved it, at [path]) or rejected. */
    @JavascriptInterface
    fun assistantDecide(id: String, status: String, path: String): String = try { AssistantAccess.decide(this@MainActivity, id, status, path) } catch (e: Exception) { err(e) }

    @JavascriptInterface
    fun updateConfig(): String = Updater.configJson(this@MainActivity)

    @JavascriptInterface
    fun setUpdateConfig(json: String): String = try { Updater.setConfig(this@MainActivity, json); ok() } catch (e: Exception) { err(e) }

    /** Looks for a newer release. Answers with the "updateCheck" event. */
    @JavascriptInterface
    fun checkUpdate() {
      io.execute {
        emit("updateCheck", runCatching { Updater.check(this@MainActivity) }.getOrElse { JSONObject().put("ok", false).put("error", netError(it)) })
      }
    }

    /** Downloads and installs the newer release. Progress comes as "update" events. */
    @JavascriptInterface
    fun installUpdate() {
      if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
        // Android asks once whether this app may install apps; the page tries again when the user is back.
        emit("update", JSONObject().put("state", "allow"))
        runOnUiThread { runCatching { startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))) } }
        return
      }
      io.execute {
        runCatching { Updater.downloadAndInstall(this@MainActivity) }
          .onFailure { emit("update", JSONObject().put("state", "error").put("error", netError(it))) }
      }
    }

    private fun netError(e: Throwable): String = when (e) {
      is java.net.UnknownHostException, is java.net.ConnectException, is java.net.SocketTimeoutException -> "Ingen nettforbindelse"
      else -> e.message ?: e.javaClass.simpleName
    }

    @JavascriptInterface
    fun restore() {
      val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip")
        .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream"))
      runOnUiThread { pickRestore.launch(i) }
    }
  }
}
