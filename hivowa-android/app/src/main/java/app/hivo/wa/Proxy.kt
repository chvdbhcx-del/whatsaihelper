package app.hivo.wa

import android.content.Context
import android.util.AtomicFile
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.File

/**
 * «Прокси»: on Android a WebView can only take one proxy for the whole app (androidx.webkit ProxyController), so
 * here it is one setting for all accounts, unlike the Windows app's per-account proxies and WireGuard. HTTP proxies
 * may have a login (answered in [Page] when the proxy asks); Android's WebView cannot log in to a SOCKS5 proxy.
 * The page never gets the saved password back: only [view].
 */
class Proxy(private val app: Context) {
    data class Spec(val scheme: String, val host: String, val port: Int, val user: String = "", val pass: String = "") {
        val label get() = "$scheme://$host:$port"
        fun rule() = "$scheme://$host:$port"
        fun toJson(): JSONObject = JSONObject().put("scheme", scheme).put("host", host).put("port", port).put("user", user).put("pass", pass)

        companion object {
            fun fromJson(o: JSONObject) = Spec(o.optString("scheme"), o.optString("host"), o.optInt("port"), o.optString("user"), o.optString("pass"))
        }
    }

    private val file = AtomicFile(File(app.filesDir, "proxy.json"))
    @Volatile var spec: Spec? = load()
        private set
    /** The proxy took effect (false: still switching, or this WebView cannot). */
    @Volatile var applied = false
        private set
    val supported get() = WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)

    private fun load(): Spec? = try {
        JSONObject(String(file.readFully())).optJSONObject("proxy")?.let(Spec::fromJson)?.takeIf { it.host.isNotEmpty() }
    } catch (_: Exception) {
        null
    }

    private fun store() {
        val out = file.startWrite()
        try {
            out.write(JSONObject().put("proxy", spec?.toJson() ?: JSONObject.NULL).toString().toByteArray())
            file.finishWrite(out)
        } catch (_: Exception) {
            file.failWrite(out)
        }
    }

    /** Applies the saved proxy to every WebView of the app; [done] runs on the main thread once it took effect. */
    fun apply(done: () -> Unit = {}) {
        if (!supported) return
        val s = spec
        val c = ProxyController.getInstance()
        val exec = java.util.concurrent.Executor { it.run() }
        applied = false
        if (s == null) {
            c.clearProxyOverride(exec) {
                applied = true
                done()
            }
        } else {
            // nothing goes around it: not even local addresses
            val cfg = ProxyConfig.Builder().addProxyRule(s.rule()).build()
            c.setProxyOverride(cfg, exec) {
                applied = true
                done()
            }
        }
    }

    /** Saves what the user typed ("" = no proxy); an error text for a bad one. */
    fun set(text: String): String? {
        if (!supported) return "Эта версия Android System WebView не умеет прокси. Обновите её в Google Play."
        val t = text.trim()
        val s = if (t.isEmpty()) null else parse(t).getOrElse { return it.message }
        spec = s
        store()
        return null
    }

    /** For the settings page: never the password. */
    fun view(): JSONObject = JSONObject().put("supported", supported).put("on", spec != null)
        .put("label", spec?.label ?: "").put("login", !spec?.user.isNullOrEmpty()).put("applied", applied)

    /** The proxy asked for a login: the saved one, if it is this proxy. */
    fun credentialsFor(host: String?): Pair<String, String>? {
        val s = spec ?: return null
        if (s.user.isEmpty() || !host.equals(s.host, ignoreCase = true)) return null
        return s.user to s.pass
    }

    companion object {
        /** socks5://логин:пароль@1.2.3.4:1080, http://1.2.3.4:3128, 1.2.3.4:1080, 1.2.3.4:1080:логин:пароль. */
        fun parse(text: String): Result<Spec> = runCatching {
            var t = text.trim()
            var scheme = "http"
            val sep = t.indexOf("://")
            if (sep >= 0) {
                scheme = when (val s = t.substring(0, sep).lowercase()) {
                    "socks5", "socks5h", "socks" -> "socks5"
                    "http" -> "http"
                    "https" -> throw IllegalArgumentException("HTTPS-прокси WebView не поддерживает: укажите http:// или socks5://")
                    else -> throw IllegalArgumentException("Не понял тип прокси «$s»: укажите http:// или socks5://")
                }
                t = t.substring(sep + 3)
            }
            t = t.trimEnd('/')
            var user = ""
            var pass = ""
            val at = t.lastIndexOf('@')
            val hostPort: String
            if (at >= 0) {
                val cred = t.substring(0, at)
                hostPort = t.substring(at + 1)
                val c = cred.indexOf(':')
                user = if (c >= 0) cred.substring(0, c) else cred
                pass = if (c >= 0) cred.substring(c + 1) else ""
            } else {
                val parts = t.split(':')
                if (parts.size == 4) {
                    user = parts[2]
                    pass = parts[3]
                    hostPort = parts[0] + ":" + parts[1]
                } else {
                    hostPort = t
                }
            }
            val c = hostPort.lastIndexOf(':')
            if (c <= 0) throw IllegalArgumentException("Укажите адрес и порт прокси, например 1.2.3.4:1080")
            val host = hostPort.substring(0, c).trim().removePrefix("[").removeSuffix("]")
            val port = hostPort.substring(c + 1).trim().toIntOrNull()?.takeIf { it in 1..65535 }
                ?: throw IllegalArgumentException("Укажите порт прокси числом от 1 до 65535")
            if (host.isEmpty() || host.any { it.isWhitespace() || it in "/?#@" }) throw IllegalArgumentException("Укажите адрес прокси, например 1.2.3.4")
            if (scheme == "socks5" && user.isNotEmpty()) {
                throw IllegalArgumentException("Прокси должен быть HTTP, если у него логин: Android WebView не умеет входить в SOCKS5 с логином. SOCKS5 без логина работает.")
            }
            Spec(scheme, host, port, user, pass)
        }
    }
}
