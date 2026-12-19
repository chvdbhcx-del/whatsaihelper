package app.hivo.wa

import android.app.Application
import android.content.ComponentCallbacks2
import android.util.Log
import androidx.core.content.edit
import java.io.File

class HivoApp : Application() {
    val hub by lazy { Hub(this) }

    /**
     * The app crashed [CRASH_LOOP] times within [CRASH_LOOP_MS] before this start: it starts careful — only the
     * open account loads, the others sleep, no background checks, «Автоответы» and «Автоповтор» wait (the broadcast
     * never resumes by itself after a restart anyway). Ends by itself after [Hub.SAFE_MS] without a crash.
     */
    var safeStart = false
        private set

    override fun onCreate() {
        super.onCreate()
        installCrashGuard()
    }

    /**
     * Any uncaught exception: written to files/crash.log (the thread and the stack, no message texts or keys)
     * and counted in prefs, then handed to the handler that was there before (Android's: the process ends).
     */
    private fun installCrashGuard() {
        val prefs = getSharedPreferences(CRASH_PREFS, MODE_PRIVATE)
        val now = System.currentTimeMillis()
        safeStart = crashTimes().count { now - it in 0 until CRASH_LOOP_MS } >= CRASH_LOOP
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try {
                val t = System.currentTimeMillis()
                val times = (crashTimes().filter { t - it in 0 until CRASH_LOOP_MS } + t).takeLast(10)
                // commit, not apply: the process ends right after this
                prefs.edit(commit = true) { putString(CRASH_TIMES, times.joinToString(",")) }
                val log = File(filesDir, "crash.log")
                if (log.length() > 256 * 1024) log.renameTo(File(filesDir, "crash.log.old"))
                log.appendText("$t thread ${thread.name}: ${Log.getStackTraceString(e)}\n")
            } catch (_: Throwable) {
            }
            previous?.uncaughtException(thread, e)
        }
    }

    private fun crashTimes(): List<Long> =
        getSharedPreferences(CRASH_PREFS, MODE_PRIVATE).getString(CRASH_TIMES, "").orEmpty()
            .split(',').mapNotNull { it.toLongOrNull() }

    /** The app has run long enough without a crash: the count starts over, a careful start is over. */
    fun markStable() {
        safeStart = false
        getSharedPreferences(CRASH_PREFS, MODE_PRIVATE).edit { remove(CRASH_TIMES) }
    }

    /** Android is short of memory: accounts not opened for longest go to sleep first, so the app is not killed. */
    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        when {
            level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL && level < ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> hub.trimMemory(all = true)
            level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && level < ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> hub.trimMemory(all = false)
            level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE -> hub.trimMemory(all = true)
        }
    }

    companion object {
        private const val CRASH_PREFS = "crash_guard"
        private const val CRASH_TIMES = "times"
        const val CRASH_LOOP = 3
        const val CRASH_LOOP_MS = 10 * 60_000L
    }
}
