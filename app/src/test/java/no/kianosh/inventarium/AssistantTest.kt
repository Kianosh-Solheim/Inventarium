package no.kianosh.inventarium

import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.Socket
import java.time.LocalDate

/** The assistant access through the app's own web server, with a made-up inventory. */
class AssistantTest {
  @get:Rule val tmp = TemporaryFolder()

  private val dir = "Inventarium/Inventarium - alle eiendeler"
  private val vault = linkedMapOf(
    "$dir/Lampe/Lampe.md" to "---\nPlassering:\n  - Stua\nPhoto: \"[[Lampe.jpg]]\"\nVerdi (kr): 1341.88\nAnskaffelse: 2025-10-17\nGaranti til: 2026-02-01\nKvittering/Bankutskrift: \"[[kvittering.pdf]]\"\nFarge: rød\ntags:\n  - Inventarium\n---\nFin lampe\n",
    "$dir/Lampe/Lampe.jpg" to "\u00ff\u00d8\u00ffbilde",
    "$dir/Lampe/kvittering.pdf" to "%PDF-1.4",
    "$dir/Maleri.md" to "---\nVerdi (kr): 5000\nKategori: Kunst og samleobjekter\ntags: [Inventarium]\n---\n",
    "$dir/Maleri/Ramme.md" to "---\nVerdi (kr): 700\nAnskaffet som: Gave\nSamling: \"[[Maleri]]\"\ntags:\n  - Inventarium\n---\n",
    "Inventarium/Bøker/Momo/Momo.md" to "---\nForfatter: Michael Ende\nISBN: 9783522202107\nLest: true\ntags:\n  - Bok\n---\n",
    "Dagbok.md" to "---\ntags:\n  - dagbok\n---\nHemmelig lampe [[hemmelig.pdf]]\n",
    "hemmelig.pdf" to "%PDF-hemmelig",
  )
  private lateinit var box: Suggestions
  private lateinit var server: MiniHttpServer
  private var clock = 1_000_000L

  @Before fun start() {
    box = Suggestions(File(tmp.root, "assistant")) { clock }
    val files = object : Assistant.Files {
      override fun list() = vault.entries.map { Assistant.Entry(it.key, it.value.hashCode().toString()) }
      override fun read(path: String) = vault[path]?.toByteArray(if (path.endsWith(".md")) Charsets.UTF_8 else Charsets.ISO_8859_1)
    }
    val a = Assistant(files, box, "1.0", today = { LocalDate.of(2026, 1, 1) })
    server = MiniHttpServer { req -> a.handle(req, if (req.header("authorization") == "Bearer good") "Claude" else null) }
    server.start(listOf(0), "127.0.0.1")
  }
  @After fun stop() = server.stop()

  private class Answer(val status: Int, val text: String) { val json by lazy { JSONObject(text) } }
  /** A request written by hand, so that headers such as Host and Origin can be anything. */
  private fun send(method: String, path: String, body: String? = null, headers: Map<String, String> = emptyMap(), key: String? = "good"): Answer = Socket("127.0.0.1", server.port).use { s ->
    val bytes = body?.toByteArray(Charsets.ISO_8859_1.takeIf { body.startsWith("\u00ff") } ?: Charsets.UTF_8) ?: ByteArray(0)
    val h = linkedMapOf("Host" to "phone:8080", "Connection" to "close", "Content-Length" to bytes.size.toString())
    if (key != null) h["Authorization"] = "Bearer $key"
    h.putAll(headers)
    s.getOutputStream().apply { write(("$method $path HTTP/1.1\r\n" + h.entries.joinToString("") { "${it.key}: ${it.value}\r\n" } + "\r\n").toByteArray()); write(bytes); flush() }
    val all = s.getInputStream().readBytes().toString(Charsets.UTF_8)
    Answer(all.split(' ')[1].toInt(), all.substringAfter("\r\n\r\n"))
  }
  private fun tool(name: String, args: String = "{}") = send("POST", "/ai/$name", args)
  private fun names(a: Answer) = a.json.getJSONArray("results").let { r -> (0 until r.length()).map { r.getJSONObject(it).getString("name") } }

  @Test fun needsAKey() {
    for (p in listOf("/mcp", "/ai/get_overview", "/ai/upload")) {
      assertEquals(401, send("POST", p, "{}", key = null).status)
      assertEquals(401, send("POST", p, "{}", key = "bad").status)
    }
    // the guide is open, and says nothing about what is owned
    val guide = send("GET", "/ai", key = null)
    assertEquals(200, guide.status)
    assertTrue("http://phone:8080/ai/upload" in guide.text)
    assertFalse("Lampe" in guide.text)
    assertEquals(200, send("GET", "/ai/openapi.json", key = null).status)
  }

  @Test fun otherWebSitesAreRefused() {
    assertEquals(403, send("GET", "/ai/get_overview", headers = mapOf("Origin" to "http://evil.example")).status)
    assertEquals(403, send("GET", "/ai/get_overview", headers = mapOf("Origin" to "null")).status)
    assertEquals(200, send("GET", "/ai/get_overview", headers = mapOf("Origin" to "http://phone:8080")).status)
  }

  @Test fun readsTheInventory() {
    val o = send("GET", "/ai/get_overview").json
    assertEquals(3, o.getInt("items")); assertEquals(1, o.getInt("books"))
    assertEquals(6341.88, o.getDouble("total_value"), 0.001)   // the frame is covered by the painting's price
    assertEquals(1, o.getInt("warranties_ending_within_60_days"))
    assertEquals(listOf("Lampe"), names(send("GET", "/ai/search_inventory?query=fin%20LAMPE")))
    assertEquals(listOf("Lampe"), names(tool("search_inventory", """{"warranty_within_days": 60}""")))
    assertEquals(listOf("Lampe", "Ramme"), names(tool("search_inventory", """{"missing": "category"}""")))
    assertEquals(listOf("Ramme"), names(tool("search_inventory", """{"collection": "$dir/Maleri.md"}""")))
    val page = tool("search_inventory", """{"limit": 1, "offset": 1}""").json
    assertEquals(4, page.getInt("total")); assertEquals(2, page.getInt("next_offset"))
    val l = tool("get_item", """{"id": "$dir/Lampe/Lampe.md"}""").json
    assertEquals("2025-10-17", l.getString("acquired")); assertEquals("Fin lampe", l.getString("note_text"))
    assertEquals("$dir/Lampe/Lampe.jpg", l.getJSONArray("photos").getString(0))
    assertEquals("$dir/Lampe/kvittering.pdf", l.getJSONArray("receipts").getString(0))
    assertEquals("rød", l.getJSONObject("other_properties").getString("Farge"))
    assertEquals(400, tool("search_inventory", """{"plac": "Stua"}""").status)
  }

  @Test fun restOfTheVaultIsHidden() {
    assertFalse("Dagbok" in tool("search_inventory", """{"query": "lampe"}""").text)
    for (p in listOf("Dagbok.md", "hemmelig.pdf", "../x", "$dir/Lampe/Lampe.md", "finnes-ikke.pdf")) assertEquals(p, 400, tool("get_file", JSONObject().put("path", p).toString()).status)
    assertEquals(400, tool("get_item", """{"id": "Dagbok.md"}""").status)
    assertEquals("%PDF-1.4", tool("get_file", """{"path": "$dir/Lampe/kvittering.pdf"}""").text)
  }

  @Test fun suggestionsWaitAndTheVaultIsUntouched() {
    val before = vault.toMap()
    val r = tool("suggest_changes", """{"changes": [{"id": "$dir/Lampe/Lampe.md", "fields": {"category": "Belysning", "value": "1 400,50", "seller": null}, "reason": "Navnet"}]}""")
    assertEquals(200, r.status)
    val s = box.pending().single()
    assertEquals("Claude", s.getString("by")); assertEquals("change", s.getString("action"))
    assertEquals(1400.5, s.getJSONObject("fields").getDouble("value"), 0.0)
    assertTrue(s.getJSONObject("fields").isNull("seller"))
    assertEquals(before, vault.toMap())
    val id = r.json.getJSONArray("suggestions").getJSONObject(0).getString("suggestion_id")
    assertTrue(box.decide(id, "approved", "ny.md"))
    assertFalse(box.decide(id, "rejected"))
    assertEquals("approved", tool("list_suggestions").json.getJSONArray("suggestions").getJSONObject(0).getString("status"))
    assertEquals(400, tool("withdraw_suggestion", """{"suggestion_id": "$id"}""").status)
  }

  @Test fun wrongSuggestionsAreExplainedAndNoneIsKept() {
    fun change(fields: String) = tool("suggest_changes", """{"changes": [{"id": "$dir/Lampe/Lampe.md", "fields": {"category": "Belysning"}}, {"id": "$dir/Lampe/Lampe.md", "fields": $fields}]}""")
    for (f in listOf("""{"acquired": "17.10.2025"}""", """{"value": "mye"}""", """{"how": "stolen"}""", """{"authors": ["A"]}""", """{"name": null}""", "{}",
      """{"seller": "Ola"}""", """{"lent_due": "2026-02-01"}""", """{"collection": "$dir/Lampe/Lampe.md"}""", """{"collection": "$dir/Maleri/Ramme.md"}""")) {
      val r = change(f)
      assertEquals(f, 400, r.status); assertTrue(r.text, "Entry 2 of 2" in r.text)
    }
    assertEquals(400, tool("suggest_new", """{"items": [{"fields": {"value": 3}}]}""").status)
    assertEquals(400, tool("suggest_changes", """{"changes": [{"id": "Dagbok.md", "fields": {"value": 3}}]}""").status)
    assertEquals(405, send("GET", "/ai/suggest_new").status)
    assertEquals(0, box.all().size)
  }

  @Test fun uploadsFollowTheirSuggestion() {
    assertEquals(400, send("POST", "/ai/upload", "<html>").status)
    val id = send("POST", "/ai/upload", "\u00ff\u00d8\u00ffbilde").json.getString("upload_id")
    assertTrue(id.endsWith(".jpg"))
    assertEquals(200, tool("suggest_new", """{"items": [{"kind": "book", "fields": {"name": "Den uendelige historie", "authors": "Michael Ende"}, "photos": ["$id"]}]}""").status)
    val s = box.pending().single()
    assertEquals("Michael Ende", s.getJSONObject("fields").getJSONArray("authors").getString(0))
    assertTrue(box.file(id) != null)
    box.decide(s.getString("id"), "rejected")
    assertNull(box.file(id))
    assertNull(box.file("../suggestions/x.json"))
  }

  @Test fun othersFollowWhenAThingMoves() {
    tool("suggest_changes", """{"changes": [{"id": "$dir/Maleri.md", "fields": {"name": "Akvarell"}}, {"id": "$dir/Maleri.md", "fields": {"value": 1}}, {"id": "$dir/Lampe/Lampe.md", "fields": {"collection": "$dir/Maleri.md"}}]}""")
    box.decide(box.pending()[0].getString("id"), "approved", "$dir/Akvarell/Akvarell.md")
    val (a, b) = box.pending()
    assertEquals("$dir/Akvarell/Akvarell.md", a.getString("path"))
    assertEquals("$dir/Lampe/Lampe.md", b.getString("path"))
    assertEquals("$dir/Akvarell/Akvarell.md", b.getJSONObject("fields").getString("collection"))
  }

  @Test fun booksInACollectionHaveNoValueOfTheirOwn() {
    val c = """"name": "Jim Knapp", "collection": "$dir/Maleri.md""""
    assertEquals(400, tool("suggest_new", """{"items": [{"kind": "book", "fields": {$c, "value": 100}}]}""").status)
    assertEquals(400, tool("suggest_new", """{"items": [{"kind": "book", "fields": {"name": "X", "authors": ["Ende, Michael"]}}]}""").status)
    assertEquals(200, tool("suggest_new", """{"items": [{"kind": "book", "fields": {$c}}]}""").status)
  }

  private val meta = """"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}"""
  private fun modern(method: String, params: String = "", vararg more: Pair<String, String>) = send("POST", "/mcp", """{"jsonrpc": "2.0", "id": 1, "method": "$method", "params": {$params$meta}}""",
    mapOf("MCP-Protocol-Version" to "2026-07-28", "Mcp-Method" to method) + more)

  @Test fun speaksTheNewMcp() {
    val d = modern("server/discover").json.getJSONObject("result")
    assertEquals("2026-07-28", d.getJSONArray("supportedVersions").getString(0)); assertEquals("complete", d.getString("resultType"))
    val l = modern("tools/list").json.getJSONObject("result")
    assertTrue(l.has("ttlMs")); assertEquals(8, l.getJSONArray("tools").length())
    val r = modern("tools/call", """"name": "get_file", "arguments": {"path": "$dir/Lampe/Lampe.jpg"}, """, "Mcp-Name" to "get_file").json.getJSONObject("result")
    assertEquals("image", r.getJSONArray("content").getJSONObject(0).getString("type"))
    val bad = modern("tools/call", """"name": "get_item", "arguments": {"id": "x"}, """, "Mcp-Name" to "get_item")
    assertEquals(200, bad.status); assertTrue(bad.json.getJSONObject("result").getBoolean("isError"))
    assertEquals(-32020, modern("tools/call", """"name": "get_item", """, "Mcp-Name" to "get_file").json.getJSONObject("error").getInt("code"))
    assertEquals(404, modern("resources/list").status)
    val old = send("POST", "/mcp", """{"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {"_meta": {"io.modelcontextprotocol/protocolVersion": "2030-01-01"}}}""", mapOf("MCP-Protocol-Version" to "2030-01-01", "Mcp-Method" to "tools/list"))
    assertEquals(400, old.status); assertEquals(-32022, old.json.getJSONObject("error").getInt("code"))
  }

  @Test fun speaksTheEarlierMcp() {
    val i = send("POST", "/mcp", """{"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}}}""").json.getJSONObject("result")
    assertEquals("2025-06-18", i.getString("protocolVersion"))
    assertEquals(202, send("POST", "/mcp", """{"jsonrpc": "2.0", "method": "notifications/initialized"}""").status)
    val r = send("POST", "/mcp", """{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "search_inventory", "arguments": {"kind": "book"}}}""", mapOf("MCP-Protocol-Version" to "2025-06-18")).json.getJSONObject("result")
    assertEquals("Momo", JSONObject(r.getJSONArray("content").getJSONObject(0).getString("text")).getJSONArray("results").getJSONObject(0).getString("name"))
    assertEquals(405, send("GET", "/mcp").status)
    assertEquals(400, send("POST", "/mcp", JSONArray().toString()).status)
  }

  @Test fun readsFrontMatterLikeThePage() {
    val n = Notes.parse("a/B.md", "---\r\nPlassering: [Stua, \"Boden\"]\r\nLapp: \"God jul!\\nKlem\"\r\nIMEI:\r\n  - 1\r\n  - '2'\r\nTom:\r\ntags: \"#inventarium\"\r\n---\r\nTekst ![[B.jpg|200]] og [[C#del]]")!!
    assertEquals(listOf("Stua", "Boden"), n.props["Plassering"]); assertEquals("God jul!\nKlem", n.props["Lapp"])
    assertEquals(listOf(1L, "2"), n.props["IMEI"]); assertNull(n.props["Tom"])
    assertEquals(listOf("B.jpg", "C"), n.links)
    assertNull(Notes.parse("x.md", "tags: Inventarium"))
  }

  // ------------------------------------------------------------------ what comes up (Tools.kt, Widget.kt)

  private fun thing(name: String, vararg lines: String) = Notes.parse("$name.md", "---\n" + lines.joinToString("\n") + "\ntags:\n  - Inventarium\n---\n")!!
  private val day = java.time.LocalDate.of(2026, 12, 27)

  @Test fun readsMaintenanceLikeThePage() {
    assertEquals("2026-02-28", Care.parse("Avkalke, hver måned, sist 2026-01-31")!!.next().toString())
    assertEquals("2028-05-05", Care.parse("Service hvert 3. år, sist 2025-05-05")!!.next().toString())
    assertEquals("A, og B", Care.parse("A, og B, hver 2. uke")!!.what)
    assertNull(Care.parse("Av og til")); assertNull(Care.parse("X hver 0. uke")); assertNull(Care.parse("X, hver uke, sist 2026-13-40"))
  }

  @Test fun findsWhatComesUp() {
    val list = listOf(thing("Melk", "Best før: 2026-12-28"), thing("Vin", "Drikkes til: 2026"), thing("PC", "Garanti til: 2027-01-10"),
      thing("Maskin", "Vedlikehold:", "  - Avkalke, hver 3. måned, sist 2026-09-20"), thing("Batterier", "Antall: 2", "Minst: 2"), thing("Drill", "Utlånt til: Ola", "Tilbake innen: 2026-12-27"), thing("Ris", "Best før: 2028-01-01"))
    assertEquals(listOf("Maskin: avkalke på overtid", "Drill: skal tilbake fra Ola", "Batterier: snart tomt", "Melk: best før i morgen", "Vin: bør drikkes nå", "PC: garantien går ut om 14 dager"), Widget.lines(list, 14, 60, day, 9))
    assertEquals(3, Widget.lines(list, 14, 60, day).size)
    assertTrue(thing("A", "Brukt opp: 2026-01-01").gone); assertTrue(thing("B", "Avhendet: Solgt").gone); assertFalse(thing("C", "Antall: 1").gone)
  }

  @Test fun soldThingsAndMaintenanceCanBeSuggested() {
    fun ask(fields: String) = tool("suggest_changes", """{"changes": [{"id": "$dir/Lampe/Lampe.md", "fields": $fields}]}""").status
    assertEquals(200, ask("""{"gone": "Solgt", "gone_date": "2026-12-01", "got_back": 100}"""))
    assertEquals(400, ask("""{"gone_to": "Kari"}""")); assertEquals(400, ask("""{"gone": "Borte vekk"}"""))
    assertEquals(200, ask("""{"maintenance": ["Støvsuge, hver uke, sist 2026-12-01"]}""")); assertEquals(400, ask("""{"maintenance": ["Støvsuge av og til"]}"""))
  }
}
