package no.kianosh.inventarium

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Room packages, with a made-up hallway and one place. */
class RoomsTest {
  @get:Rule val tmp = TemporaryFolder()
  private val dir get() = File(tmp.root, "rom")
  private val rooms by lazy { Rooms(dir) }

  private val list = """{"format":1,"rom":[{"id":"gang","navn":"Gangen","side":"index.html","bilde":"gang.webp"},{"id":"stue","navn":"Stuen","side":"stue/index.html","bilde":"gang.webp"}],
    "filer":{"index.html":4,"gang.webp":2,"stue/index.html":5,"stue/rom.json":6,"lagret.json":13},"deler":{"stue/rom.json":2},"lagret":"lagret.json","lenker":{"https://a.no/stue":"stue/index.html"}}"""

  private fun zip(vararg files: Pair<String, String>) = ByteArrayInputStream(ByteArrayOutputStream().also { b ->
    ZipOutputStream(b).use { z -> for ((n, t) in files) { z.putNextEntry(ZipEntry(n)); z.write(t.toByteArray()); z.closeEntry() } }
  }.toByteArray())
  private fun text(path: String) = rooms.open(path)?.use { it.readBytes().toString(Charsets.UTF_8) }
  private fun missing() = rooms.state().getJSONArray("rooms").let { a -> (0 until a.length()).map { a.getJSONObject(it).getInt("missing") } }

  @Test fun partsInAnyOrder() {
    rooms.add(zip("rompakke.json" to list, "stue/rom.json.del2" to "456", "stue/index.html" to "stue!"))
    assertEquals(listOf(3, 1), missing())
    assertNull(rooms.open("stue/rom.json"))
    rooms.add(zip("index.html" to "gang", "gang.webp" to "xx", "lagret.json" to "{\"k\":{\"t\":1}}", "stue/rom.json.del1" to "123", "rompakke.json" to list))
    assertEquals(listOf(0, 0), missing())
    assertEquals("123456", text("stue/rom.json"))
    assertEquals("gang", text("index.html"))
    assertEquals(1, JSONObject(rooms.saved()).getJSONObject("k").getInt("t"))
    assertEquals("stue/index.html", rooms.local("https://a.no/stue?x=1#y"))
    assertNull(rooms.local("https://a.no/annet"))
  }

  @Test fun otherZipsLeaveTheRoomsAlone() {
    rooms.add(zip("rompakke.json" to list, "index.html" to "gang", "gang.webp" to "xx"))
    assertThrows(IllegalArgumentException::class.java) { rooms.add(zip("index.html" to "noe annet")) }
    assertThrows(IllegalArgumentException::class.java) { rooms.add(zip("rompakke.json" to list, "../ute.txt" to "ute")) }
    assertEquals("gang", text("index.html"))
    assertFalse(File(tmp.root, "ute.txt").exists())
    assertFalse(File(tmp.root, "rom.ny").exists())
  }

  @Test fun onlyListedFilesAreKeptAndOpened() {
    rooms.add(zip("rompakke.json" to list, "index.html" to "gang", "skjult.txt" to "x"))
    assertFalse(File(dir, "skjult.txt").exists())
    assertNull(rooms.open("rompakke.json"))
    assertNull(rooms.open("../rom/index.html"))
    rooms.add(zip("rompakke.json" to """{"format":1,"rom":[],"filer":{"ny.html":2}}""", "ny.html" to "ny"))
    assertFalse(File(dir, "index.html").exists())
    assertEquals("ny", text("ny.html"))
    rooms.clear()
    assertEquals(0, rooms.state().getJSONArray("rooms").length())
  }

  /** Through the app's own web server: a split file arrives whole, and the connection lives on. */
  @Test fun joinedFilesOverHttp() {
    rooms.add(zip("rompakke.json" to list, "stue/rom.json.del1" to "123", "stue/rom.json.del2" to "456"))
    val server = MiniHttpServer { r -> rooms.files(r.path.trimStart('/'))?.let { HttpResponse.Joined(it, "text/plain") } ?: HttpResponse.error(404, "nei") }
    server.start(listOf(0), "127.0.0.1")
    try {
      java.net.Socket("127.0.0.1", server.port).use { s ->
        s.soTimeout = 5000
        s.getOutputStream().write("GET /stue/rom.json HTTP/1.1\r\nHost: a\r\n\r\nGET /index.html HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n".toByteArray())
        val all = s.getInputStream().readBytes().toString(Charsets.UTF_8)
        assertTrue(all, all.contains("Content-Length: 6\r\n") && all.contains("\r\n\r\n123456HTTP/1.1 404"))
      }
    } finally { server.stop() }
  }

  @Test fun headGoesFirst() {
    assertTrue(Rooms.Page.html("<!doctype html>\n<html><head><title>a</title>", "/").startsWith("<!doctype html>\n<html><head><link"))
    assertTrue(Rooms.Page.html("<!doctype html>\n<title>a</title>", "/").startsWith("<!doctype html><link"))
    val page = Rooms.Page.html("<head><link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=A\"><script src=\"https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js\"></script>", "/rom/")
    assertFalse(page.contains("https://"))
    assertTrue(page.contains("\"/rom/_app/lib/three/three.min.js\"") && page.contains("\"/rom/_app/rom/start.js\""))
  }
}
