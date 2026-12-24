package app.hivo.wa

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom

/** Microphone / camera access of one account: ask each time, always allow, always refuse. */
enum class Access(val key: String) {
    ASK("ask"), ALLOW("allow"), BLOCK("block");

    companion object {
        fun of(s: String?, default: Access = ALLOW) = entries.firstOrNull { it.key == s } ?: default
    }
}

/** How a WhatsApp page may get files: only from the system picker, or not at all. */
enum class FilesMode(val key: String) {
    PICKER("picker"), OFF("off");

    companion object {
        fun of(s: String?) = entries.firstOrNull { it.key == s } ?: PICKER
    }
}

class Account(
    val id: String,
    var name: String,
    var color: String,
    var keepAwake: Boolean = false,
    /** «Только личные сообщения»: the counter and notifications count private chats only (hivowa/src/personal.js). */
    var personalOnly: Boolean = false,
    var mic: Access = Access.ALLOW,
    var camera: Access = Access.ALLOW,
    /** Last known unread counter, kept while the account sleeps. */
    var unread: Int = 0,
    var lastUsed: Long = 0,
    /** Its own phone number, digits only, as its page told (hivowa/src/own.js); empty: not known yet. */
    var phone: String = "",
    /** The name in its WhatsApp profile, as other people see it; [name] is the user's own caption and never goes to WhatsApp. */
    var whatsappName: String = "",
) {
    /** The WebView profile (cookies, storage, cache) of this account. */
    val profile get() = "acc_$id"

    fun toJson() = JSONObject()
        .put("id", id).put("name", name).put("color", color).put("keep_awake", keepAwake).put("personal_only", personalOnly)
        .put("media", JSONObject().put("mic", mic.key).put("camera", camera.key))
        .put("unread", unread).put("last_used", lastUsed).put("phone", phone).put("whatsapp_name", whatsappName)

    companion object {
        /** The profile name from a report of the page; empty: not a name. */
        fun profileName(s: String) = s.trim().takeIf { n -> n.codePointCount(0, n.length) <= 64 && n.none(Char::isISOControl) }.orEmpty()

        fun isPhone(s: String) = s.length in 8..15 && s.all { it in '0'..'9' }

        fun fromJson(o: JSONObject): Account? {
            val id = o.optString("id")
            if (!Store.validId(id)) return null
            val media = o.optJSONObject("media")
            return Account(
                id = id,
                name = o.optString("name").ifBlank { "Аккаунт" }.take(40),
                color = o.optString("color").takeIf { Store.validColor(it) } ?: Store.COLORS[0],
                keepAwake = o.optBoolean("keep_awake"),
                personalOnly = o.optBoolean("personal_only"),
                mic = Access.of(media?.optString("mic")),
                camera = Access.of(media?.optString("camera")),
                unread = o.optInt("unread").coerceAtLeast(0),
                lastUsed = o.optLong("last_used"),
                phone = o.optString("phone").takeIf(::isPhone).orEmpty(),
                whatsappName = profileName(o.optString("whatsapp_name")),
            )
        }
    }
}

class Settings(
    var sleep: Boolean = true,
    var keepRecent: Int = 2,
    var sleepAfterMin: Int = 10,
    var checkEveryMin: Int = 15,
    var files: FilesMode = FilesMode.PICKER,
    var notifications: Boolean = true,
    /** «Тихие часы»: no notifications of new messages from [quietFrom] till [quietTo] by the phone's clock. */
    var quiet: Boolean = false,
    var quietFrom: String = "22:00",
    var quietTo: String = "08:00",
    var background: Boolean = true,
    var textZoom: Int = 100,
    var hideBarOnKeyboard: Boolean = true,
) {
    fun toJson() = JSONObject()
        .put("sleep", sleep).put("keep_recent", keepRecent).put("sleep_after_min", sleepAfterMin)
        .put("check_every_min", checkEveryMin).put("files", files.key).put("notifications", notifications)
        .put("quiet", quiet).put("quiet_from", quietFrom).put("quiet_to", quietTo)
        .put("background", background).put("zoom", textZoom).put("hide_bar_on_keyboard", hideBarOnKeyboard)

    /** Applies the known keys of [o]; unknown keys and values outside the offered choices are ignored. */
    fun patch(o: JSONObject) {
        if (o.has("sleep")) sleep = o.optBoolean("sleep", sleep)
        if (o.has("keep_recent")) keepRecent = o.optInt("keep_recent", keepRecent).takeIf { it in KEEP_RECENT } ?: keepRecent
        if (o.has("sleep_after_min")) sleepAfterMin = o.optInt("sleep_after_min").takeIf { it in SLEEP_AFTER } ?: sleepAfterMin
        if (o.has("check_every_min")) checkEveryMin = o.optInt("check_every_min").takeIf { it in CHECK_EVERY } ?: checkEveryMin
        if (o.has("files")) files = FilesMode.of(o.optString("files"))
        if (o.has("notifications")) notifications = o.optBoolean("notifications", notifications)
        if (o.has("quiet")) quiet = o.optBoolean("quiet", quiet)
        // a value that is no time leaves the old one
        if (o.has("quiet_from")) quietFrom = Night.cleanTime(o.optString("quiet_from")) ?: quietFrom
        if (o.has("quiet_to")) quietTo = Night.cleanTime(o.optString("quiet_to")) ?: quietTo
        if (o.has("background")) background = o.optBoolean("background", background)
        if (o.has("zoom")) textZoom = o.optInt("zoom").takeIf { it in ZOOM } ?: textZoom
        if (o.has("hide_bar_on_keyboard")) hideBarOnKeyboard = o.optBoolean("hide_bar_on_keyboard", hideBarOnKeyboard)
    }

    /** «Тихие часы» are on at [min] (minutes since midnight). */
    fun quietAt(min: Long): Boolean {
        val from = AutoReply.parseHm(quietFrom) ?: return false
        val to = AutoReply.parseHm(quietTo) ?: return false
        return quiet && Night.windowKey(from, to, min) != null
    }

    companion object {
        val KEEP_RECENT = listOf(0, 1, 2, 3, 5)
        val SLEEP_AFTER = listOf(2, 5, 10, 30, 60)
        val CHECK_EVERY = listOf(5, 10, 15, 30, 60)
        val ZOOM = listOf(85, 90, 100, 110, 125, 150)
        fun fromJson(o: JSONObject?) = Settings().also { if (o != null) it.patch(o) }
    }
}

/**
 * The account list and the shared settings, in `files/accounts.json` (atomic writes).
 * Profiles of removed accounts that could not be deleted at once wait in `pending_delete`.
 */
class Store private constructor(private val file: AtomicFile?) {
    val accounts = mutableListOf<Account>()
    var active: String? = null
    var settings = Settings()
    val groups = Groups()
    val pendingDelete = mutableSetOf<String>()
    /** accounts.json is there but could not be read at start: kept as accounts.json.bad, never saved over in this run. */
    var loadFailed = false
        private set

    fun account(id: String?) = accounts.firstOrNull { it.id == id }

    fun add(name: String?): Account {
        val n = accounts.size + 1
        val a = Account(
            id = newId(),
            name = name?.trim()?.take(40)?.ifBlank { null } ?: "Аккаунт $n",
            color = COLORS[(accounts.size) % COLORS.size],
        )
        accounts.add(a)
        return a
    }

    fun move(id: String, to: Int) {
        val i = accounts.indexOfFirst { it.id == id }
        if (i < 0) return
        val a = accounts.removeAt(i)
        accounts.add(to.coerceIn(0, accounts.size), a)
    }

    fun save() {
        val file = file ?: return // the demo
        if (loadFailed) {
            android.util.Log.w("HivoWA", "accounts.json could not be read at start: not saved over")
            return
        }
        val o = JSONObject()
            .put("version", 1)
            .put("active", active ?: JSONObject.NULL)
            .put("accounts", JSONArray().also { arr -> accounts.forEach { arr.put(it.toJson()) } })
            .put("settings", settings.toJson())
            .put("groups", groups.toJson())
            .put("pending_delete", JSONArray(pendingDelete.toList()))
        val out = file.startWrite()
        try {
            out.write(o.toString(1).toByteArray())
            file.finishWrite(out)
        } catch (e: Exception) {
            file.failWrite(out)
            throw e
        }
    }

    private fun load() {
        val o = when (val r = readSafe(file!!) { it }) {
            is Read.Ok -> r.value
            Read.Missing -> return
            Read.Failed -> {
                loadFailed = true
                return
            }
        }
        o.optJSONArray("accounts")?.let { arr ->
            for (i in 0 until arr.length()) {
                val a = arr.optJSONObject(i)?.let(Account::fromJson) ?: continue
                if (accounts.none { it.id == a.id }) accounts.add(a)
            }
        }
        active = o.optString("active").takeIf { id -> accounts.any { it.id == id } } ?: accounts.firstOrNull()?.id
        settings = Settings.fromJson(o.optJSONObject("settings"))
        o.optJSONObject("groups")?.let { g ->
            groups.current = g.optString("current")
            groups.set(g.optJSONArray("list"), accounts.map { it.id }.toSet())
        }
        o.optJSONArray("pending_delete")?.let { arr ->
            for (i in 0 until arr.length()) arr.optString(i).takeIf(::validId)?.let(pendingDelete::add)
        }
    }

    /** What [readSafe] found. */
    sealed class Read<out T> {
        class Ok<T>(val value: T) : Read<T>()
        /** No file at all: a fresh start. */
        data object Missing : Read<Nothing>()
        /** A file that cannot be read or parsed: it is kept as `<name>.bad`; nothing may be saved over it. */
        data object Failed : Read<Nothing>()
    }

    companion object {
        /**
         * Reads an app file written with [AtomicFile] (which itself falls back to the copy of an unfinished write).
         * A file that is there but does not parse is copied to `<name>.bad` and reported as [Read.Failed]: the caller
         * then starts empty and must not save over it, so the user's accounts and settings are never lost to a
         * broken or newer file.
         */
        fun <T> readSafe(file: AtomicFile, parse: (JSONObject) -> T): Read<T> {
            val base = file.baseFile
            val bytes = try {
                file.readFully()
            } catch (_: java.io.FileNotFoundException) {
                return Read.Missing
            } catch (e: Exception) {
                android.util.Log.w("HivoWA", "${base.name} cannot be read: ${e.javaClass.simpleName}")
                return Read.Failed
            }
            return try {
                Read.Ok(parse(JSONObject(String(bytes))))
            } catch (e: Exception) {
                android.util.Log.w("HivoWA", "${base.name} is broken (${e.javaClass.simpleName}): kept as ${base.name}.bad")
                runCatching { File(base.parentFile, base.name + ".bad").writeBytes(bytes) }
                Read.Failed
            }
        }

        /** Tile colours offered for accounts (WhatsApp/Telegram-like avatar palette). */
        val COLORS = listOf("#00A884", "#F7891F", "#7B61FF", "#E53935", "#8E44AD", "#00A3BF", "#E91E63", "#5C6BC0")
        private val rnd = SecureRandom()

        fun validId(s: String?) = s != null && s.length == 16 && s.all { it in '0'..'9' || it in 'a'..'f' }
        fun validColor(s: String?) = s != null && Regex("^#[0-9A-Fa-f]{6}$").matches(s)
        fun newId(): String = ByteArray(8).also(rnd::nextBytes).joinToString("") { "%02x".format(it) }

        /**
         * Demo mode (Settings → «Демо-режим»): made-up accounts that show a local demo page instead of WhatsApp,
         * for a look around and for screenshots. Kept in memory only; the real accounts are not touched.
         */
        fun demo(settings: Settings): Store {
            val now = System.currentTimeMillis()
            val s = Store(null)
            s.settings = settings
            listOf(
                Account("d000000000000001", "Работа", "#00A884", keepAwake = true, lastUsed = now, phone = "79990001001", whatsappName = "Андрей Смирнов"),
                Account("d000000000000002", "Личный", "#F7891F", lastUsed = now - 60_000, phone = "79990001002", whatsappName = "Нина"),
                Account("d000000000000003", "Магазин «Ромашка»", "#7B61FF", lastUsed = now - 120_000, phone = "79990001003"),
                Account("d000000000000004", "Доставка", "#8E44AD", unread = 2, phone = "79990001004"),
                Account("d000000000000005", "Аккаунт 5", "#E53935", unread = 0),
            ).forEach(s.accounts::add)
            s.active = s.accounts[0].id
            s.groups.list += Group("g1", "Работа", "#7B61FF", mutableListOf(s.accounts[0].id, s.accounts[2].id, s.accounts[3].id))
            s.groups.list += Group("g2", "Личное", "#F7891F", mutableListOf(s.accounts[1].id), notify = false)
            return s
        }

        fun open(context: Context) = Store(AtomicFile(File(context.filesDir, "accounts.json"))).also { it.load() }
    }
}

/** Which of the app's files could not be written last time (a full disk): the settings page tells the user. */
object Saves {
    private val bad = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    fun failed(name: String) { bad.add(name) }
    fun ok(name: String) { bad.remove(name) }

    val problem: String
        get() = bad.sorted().takeIf { it.isNotEmpty() }
            ?.let { "Не удалось сохранить ${it.joinToString(", ")}. Проверьте свободное место в памяти телефона." }.orEmpty()
}
