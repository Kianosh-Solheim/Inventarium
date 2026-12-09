package no.kianosh.inventarium

import android.content.Context
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Text in a picture of a receipt, read on the phone with ML Kit's bundled Latin model: nothing leaves the phone.
 * Answers {ok, pieces: [{str, x, y, w, h}]}, one piece per recognised line, for the page to put together.
 */
object Ocr {
  private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

  fun read(c: Context, bytes: ByteArray): JSONObject {
    if (bytes.isEmpty()) return JSONObject().put("ok", false).put("error", "Bildet er tomt")
    // Through a file, so ML Kit turns the picture the way the camera's EXIF says.
    val f = File.createTempFile("kvittering", ".img", c.cacheDir)
    try {
      f.writeBytes(bytes)
      val image = InputImage.fromFilePath(c, Uri.fromFile(f))
      val text = Tasks.await(recognizer.process(image), 60, TimeUnit.SECONDS)
      val pieces = JSONArray()
      for (block in text.textBlocks) for (line in block.lines) {
        val b = line.boundingBox ?: continue
        pieces.put(JSONObject().put("str", line.text).put("x", b.left).put("y", b.top).put("w", b.width()).put("h", b.height()))
      }
      return JSONObject().put("ok", true).put("pieces", pieces)
    } catch (e: Exception) {
      return JSONObject().put("ok", false).put("error", "Tekstgjenkjenningen feilet: " + (e.cause?.message ?: e.message ?: e.javaClass.simpleName))
    } finally {
      f.delete()
    }
  }
}
