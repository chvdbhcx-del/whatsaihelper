package app.hivo.wa

import android.annotation.SuppressLint
import android.content.Context
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.ProfileStore
import androidx.webkit.ScriptHandler
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * One account's WhatsApp page: a WebView in the account's own profile (cookies, storage, cache, service workers),
 * created with a [MutableContextWrapper] so that it outlives the activity (the app keeps receiving messages
 * while its screen is closed) and moves into a new activity when one starts.
 */
class Page(private val hub: Hub, val account: Account) {
    var web: WebView? = null
        private set
    private val ctx = MutableContextWrapper(hub.app)
    private var guard: ScriptHandler? = null

    /** A background check keeps a sleeping account loaded until this time (elapsedRealtime). */
    var checkingUntil = 0L
    var checkedAt = 0L

    val asleep get() = web == null

    // the blank / stuck page watchdog (Hub.watch): when the page was (re)loaded, its last answer and what it said
    var loadedAt = 0L
    var lastBeat = 0L
        private set
    var uiOk = false
        private set
    var online = true
        private set
    /** Reloads by the watchdog lately (elapsedRealtime). */
    val reloads = mutableListOf<Long>()

    fun attach(context: Context) {
        ctx.baseContext = context
    }

    @SuppressLint("SetJavaScriptEnabled", "RequiresFeature") // profiles only with hub.multiProfile
    fun load(): WebView {
        web?.let { return it }
        val w = WebView(ctx)
        val demo = hub.demo
        if (hub.multiProfile && !demo) {
            ProfileStore.getInstance().getOrCreateProfile(account.profile)
            WebViewCompat.setProfile(w, account.profile)
        }
        w.setBackgroundColor(0)
        w.isVerticalScrollBarEnabled = false
        w.overScrollMode = View.OVER_SCROLL_NEVER
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            // no file:// or content:// pages, no access to the phone's files from a page
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = true
            textZoom = hub.store.settings.textZoom
            // web.whatsapp.com serves only desktop browsers: look like Chrome on Windows (the phone's Chrome version)
            userAgentString = Rules.desktopUserAgent(userAgentString)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(w.settings, false)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, "hivoWa", Rules.MAX_ORIGINS) { _, message, origin, isMainFrame, _ ->
                if (isMainFrame && origin.toString().trimEnd('/') in Rules.MAX_ORIGINS) {
                    message.data?.let { onMessage(it) }
                }
            }
        }
        web = w
        installGuard()
        w.webViewClient = Client()
        w.webChromeClient = Chrome()
        w.setDownloadListener { url, _, contentDisposition, mime, _ ->
            hub.downloads.start(this, url, URLUtil.guessFileName(url, contentDisposition, mime), mime)
        }
        w.loadUrl(if (demo) "https://${Rules.ASSETS_HOST}/assets/ui/demo.html#${account.id}" else Rules.START_URL)
        watchLoaded()
        return w
    }

    private fun watchLoaded() {
        loadedAt = android.os.SystemClock.elapsedRealtime()
        lastBeat = 0L
        uiOk = false
        online = true
    }

    /** Asks the page for a sign of life; the answer (if the page still runs) comes back on the main thread. */
    fun ping(now: Long) {
        val w = web ?: return
        if (now - lastAsk < Watchdog.ASK_MS) return
        lastAsk = now
        w.evaluateJavascript(Watchdog.BEAT_JS) { r ->
            if (w !== web) return@evaluateJavascript
            val s = r?.trim('"').orEmpty()
            lastBeat = android.os.SystemClock.elapsedRealtime()
            uiOk = s.startsWith("1")
            online = s.getOrNull(1) != '0'
        }
    }

    private var lastAsk = 0L

    /** The watchdog loads WhatsApp again (also from about:blank or an error page, which a reload would keep). */
    fun restart() {
        val w = web ?: return
        watchLoaded()
        if (hub.demo) w.reload() else w.loadUrl(Rules.START_URL)
    }

    /** The guard script (assets/guard.js) with this account's choices, before every WhatsApp document. */
    fun installGuard() {
        val w = web ?: return
        guard?.remove()
        guard = null
        val script = hub.guardScript(account)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            guard = WebViewCompat.addDocumentStartJavaScript(w, script, setOf("*"))
        }
    }

    /** New media choices take effect at once in the loaded page (the guard reads them on every query). */
    fun pushMedia() {
        installGuard()
        web?.evaluateJavascript("window.__hvMedia && window.__hvMedia(${hub.mediaJson(account)})", null)
    }

    fun reload() {
        if (web != null) watchLoaded()
        web?.reload()
    }

    fun destroy() {
        val w = web ?: return
        web = null
        guard = null
        (w.parent as? android.view.ViewGroup)?.removeView(w)
        w.stopLoading()
        w.loadUrl("about:blank")
        w.destroy()
    }

    private fun onMessage(data: String) {
        val o = try {
            JSONObject(data)
        } catch (_: Exception) {
            return
        }
        when (o.optString("t")) {
            "media-error" -> hub.mediaProblem(account, o.optString("d"), o.optString("e"))
            "media-ok" -> hub.mediaOk(account, o.optString("d"))
            "say" -> hub.onReport(this, o.optString("text"))
            "files-off" -> hub.toast("Файлы отключены в настройках Hivo WA")
            "dl-start", "dl-chunk", "dl-end", "dl-fail" -> hub.downloads.onPageMessage(o)
        }
    }

    private inner class Client : WebViewClient() {
        // the app-wide proxy asks for its login (Proxy.kt); anything else asking for one is refused
        override fun onReceivedHttpAuthRequest(view: WebView, handler: android.webkit.HttpAuthHandler, host: String?, realm: String?) {
            val c = hub.proxy.credentialsFor(host)
            if (c != null) handler.proceed(c.first, c.second) else handler.cancel()
        }

        // demo pages come from the app's assets and go nowhere
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (hub.demo && request.url.host == Rules.ASSETS_HOST) hub.assets.shouldInterceptRequest(request.url) else null

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (hub.demo) return true
            val url = request.url.toString()
            return when (Rules.navigation(url)) {
                Rules.Nav.INSIDE -> false
                Rules.Nav.EXTERNAL -> {
                    hub.openExternal(request.url)
                    true
                }
                Rules.Nav.BLOCK -> true
            }
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            // older WebViews without document-start scripts: as early as this API allows
            if (guard == null && url != null && Rules.navigation(url) == Rules.Nav.INSIDE) {
                view.evaluateJavascript(hub.guardScript(account), null)
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // The page's renderer crashed or was killed to free memory: drop this WebView, never the app.
            if (view === web) hub.onPageGone(this@Page)
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onReceivedTitle(view: WebView, title: String?) {
            hub.onTitle(this@Page, title)
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            hub.media.onRequest(this@Page, request)
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            hub.media.onCanceled(request)
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback) {
            callback.invoke(origin, false, false)
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            return hub.pickFiles(this@Page, callback, params)
        }

        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message?) = false

        override fun onShowCustomView(view: View, callback: CustomViewCallback) {
            hub.showFullscreen(view, callback)
        }

        override fun onHideCustomView() {
            hub.hideFullscreen()
        }

        override fun onConsoleMessage(consoleMessage: ConsoleMessage?) = true
    }
}

/** The blank / stuck page watchdog's rules (Hub.watch); the same as the Windows app's watch_verdict. */
object Watchdog {
    enum class Verdict { FINE, RELOAD, GIVE_UP }

    /** The page answers "<ui><online>": 1/0 WhatsApp shows something (https, a real DOM), 1/0 navigator.onLine. */
    const val BEAT_JS = "(function(){try{var b=document.body;var n=b?b.getElementsByTagName('*').length:0;" +
        "return (location.protocol==='https:'&&n>=8?'1':'0')+(navigator.onLine?'1':'0');}catch(e){return '00';}})()"
    const val ASK_MS = 25_000L
    /** After a (re)load the page is not judged for this long, plus [BACKOFF_MS] per recent reload. */
    const val GRACE_MS = 45_000L
    const val BACKOFF_MS = 60_000L
    /** No answer for this long (the tick asks every 30 s): the page hangs or is gone. */
    const val SILENT_MS = 75_000L
    /** Answers but shows no WhatsApp this long after the load. */
    const val STUCK_MS = 120_000L
    const val WINDOW_MS = 10 * 60_000L
    const val MAX_RELOADS = 3

    /** [since]: when the page was loaded (or the app came on screen); [lastBeat] 0 = no answer yet. */
    fun verdict(since: Long, lastBeat: Long, uiOk: Boolean, online: Boolean, recentReloads: Int, now: Long, offline: Boolean): Verdict {
        if (since <= 0L) return Verdict.FINE
        val grace = GRACE_MS + BACKOFF_MS * recentReloads
        val age = now - since
        // offline: an error page or a stalled load says nothing about the page
        if (age < grace || offline || (lastBeat > 0L && !online)) return Verdict.FINE
        val silent = lastBeat <= 0L || now - lastBeat >= SILENT_MS
        val stuck = !uiOk && age >= maxOf(grace, STUCK_MS)
        return when {
            !(silent || stuck) -> Verdict.FINE
            recentReloads >= MAX_RELOADS -> Verdict.GIVE_UP
            else -> Verdict.RELOAD
        }
    }
}
