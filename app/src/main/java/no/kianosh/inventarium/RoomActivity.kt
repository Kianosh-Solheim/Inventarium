package no.kianosh.inventarium

import android.annotation.SuppressLint
import android.app.Application
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.ByteArrayInputStream
import java.io.File

/**
 * Shows the hallway or one of the 3D rooms (Rooms.kt), over the whole screen.
 *
 * The rooms need a lot of memory, so this runs in a process of its own (see the manifest): when a room is closed or
 * runs out of memory, the rest of the app is not touched. The page has an address of its own and no bridge, so it cannot
 * reach the vault. Nothing is fetched from the internet: three.js and the fonts come from the app, other addresses are refused.
 */
class RoomActivity : ComponentActivity() {
  companion object {
    const val EXTRA_PAGE = "page"
    private const val HOST = "rom.invalid"
    private const val BASE = "https://$HOST/"
    /** Put first in every page of the package: the app's fonts, and web/rom/start.js. */
    private const val HEAD = "<link rel=\"stylesheet\" href=\"/_app/rom/fonts.css\"><script src=\"/_app/rom/start.js\"></script>"
    private const val CSP = "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://fonts.googleapis.com"
    private val headTag = Regex("<head[^>]*>", RegexOption.IGNORE_CASE)
    private val doctype = Regex("^\\s*<!doctype[^>]*>", RegexOption.IGNORE_CASE)

    fun withHead(html: String): String {
      val at = headTag.find(html) ?: doctype.find(html) ?: return HEAD + html
      return html.substring(0, at.range.last + 1) + HEAD + html.substring(at.range.last + 1)
    }
  }

  private lateinit var web: WebView
  private val rooms by lazy { Rooms(File(filesDir, "rom")) }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // A second process with a WebView needs a data folder of its own; it can only be named before the first WebView.
    if (Build.VERSION.SDK_INT >= 28 && Application.getProcessName() != packageName) runCatching { WebView.setDataDirectorySuffix("rom") }
    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = false; isAppearanceLightNavigationBars = false }

    val frame = FrameLayout(this)
    frame.setBackgroundColor(Color.rgb(18, 10, 6))
    web = WebView(this)
    web.setBackgroundColor(Color.rgb(18, 10, 6))
    frame.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    setContentView(frame)
    ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
      val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
      v.setPadding(b.left, b.top, b.right, b.bottom)
      WindowInsetsCompat.CONSUMED
    }

    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      setSupportZoom(false)
    }
    web.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse = serve(request.url)

      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (request.url.host == HOST) return false
        if (!request.isForMainFrame) return true
        // A link to a room that is here goes to it; other links open in the browser.
        val here = rooms.local(request.url.toString())
        if (here != null) view.loadUrl(BASE + here)
        else if (request.hasGesture()) runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
        return true
      }

      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        Toast.makeText(this@RoomActivity, "Rommet brukte mer minne enn telefonen har ledig. Lukk andre apper og prøv igjen.", Toast.LENGTH_LONG).show()
        finish()
        return true
      }
    }
    web.isFocusableInTouchMode = true
    web.requestFocus()

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        // Inside a place opened from the hallway, back leads out into the hallway first.
        web.evaluateJavascript("(window.__tilbake && __tilbake()) ? 'yes' : 'no'") { if (it?.contains("yes") != true) finish() }
      }
    })
    web.loadUrl(BASE + (Rooms.cleanPath(intent.getStringExtra(EXTRA_PAGE).orEmpty())?.let { p -> p.split('/').joinToString("/") { Uri.encode(it) } } ?: "index.html"))
  }

  override fun onPause() { super.onPause(); web.onPause() }
  override fun onResume() { super.onResume(); web.onResume() }
  override fun onDestroy() {
    (web.parent as? ViewGroup)?.removeView(web)
    web.destroy()
    super.onDestroy()
  }

  private fun answer(mime: String, body: java.io.InputStream): WebResourceResponse {
    val text = mime.startsWith("text/") || mime == "application/json"
    return WebResourceResponse(mime, if (text) "utf-8" else null, 200, "OK",
      mapOf("Cache-Control" to "no-store", "Content-Security-Policy" to CSP), body)
  }
  private fun none(code: Int, why: String) = WebResourceResponse("text/plain", "utf-8", code, why, emptyMap(), ByteArrayInputStream(ByteArray(0)))
  private fun mime(path: String) = when (path.substringAfterLast('.').lowercase()) {
    "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "woff2" -> "font/woff2"
    else -> Vault.mimeOf(path)
  }
  private fun asset(path: String): WebResourceResponse =
    runCatching { answer(mime(path), assets.open("web/$path")) }.getOrElse { none(404, "Not found") }

  private fun serve(url: Uri): WebResourceResponse {
    if (url.host == "cdnjs.cloudflare.com" && url.path == "/ajax/libs/three.js/r128/three.min.js") return asset("lib/three/three.min.js")
    if (url.host == "fonts.googleapis.com") return answer("text/css", ByteArrayInputStream(ByteArray(0)))   // the fonts are in web/rom/fonts.css
    if (url.host != HOST) return none(403, "Blocked")
    val path = Rooms.cleanPath(url.path.orEmpty()) ?: return none(404, "Not found")
    if (path == "_app/lagret.json") return answer("application/json", ByteArrayInputStream(rooms.saved().toByteArray()))
    if (path.startsWith("_app/")) return asset(path.removePrefix("_app/"))
    val body = runCatching { rooms.open(path) }.getOrNull() ?: return none(404, "Not found")
    if (!path.endsWith(".html")) return answer(mime(path), body)
    return answer("text/html", ByteArrayInputStream(withHead(body.use { it.readBytes().toString(Charsets.UTF_8) }).toByteArray()))
  }
}
