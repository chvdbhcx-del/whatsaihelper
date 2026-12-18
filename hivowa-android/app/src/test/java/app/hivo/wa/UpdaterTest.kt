package app.hivo.wa

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterTest {
    private fun rel(tag: String, pre: Boolean = false, apkUrl: String? = null): Updater.Release {
        val base = "${Updater.RELEASE_PREFIX}$tag/"
        return Updater.Release(
            tag, false, pre,
            listOf(
                Updater.Asset("HivoWA-0.2.0-android.apk", apkUrl ?: "${base}HivoWA-0.2.0-android.apk"),
                Updater.Asset(Updater.SUMS_NAME, base + Updater.SUMS_NAME),
            ),
        )
    }

    @Test
    fun tags() {
        assertTrue(Updater.isNewer("hivowa-android-v0.2.0-build.3", "0.1.0", 9))
        assertTrue(Updater.isNewer("hivowa-android-v0.1.0-build.10", "0.1.0", 9))
        assertFalse(Updater.isNewer("hivowa-android-v0.1.0-build.9", "0.1.0", 9))
        assertFalse(Updater.isNewer("hivowa-android-v0.1.0-build.10", "0.1.0", 0))
        // the common releases of both apps
        assertTrue(Updater.isNewer("hivowa-v0.2.0-build.8", "0.1.1", 7))
        assertFalse(Updater.isNewer("hivowa-v0.2.0-build.8", "0.2.0", 8))
        assertFalse(Updater.isNewer("hivowa-android-v1.0-build.1", "0.1.0", 1))
        assertFalse(Updater.isNewer("hivowa-androidx-v1.0.0-build.1", "0.1.0", 1))
        assertFalse(Updater.isNewer("hivowa-max-v1.0.0-build.1", "0.1.0", 1))
    }

    @Test
    fun picksNewestStable() {
        val u = Updater.pick(
            listOf(
                rel("hivowa-android-v0.1.0-build.5"),
                rel("hivowa-android-v0.3.0-build.7", pre = true),
                rel("hivowa-android-v0.2.0-build.6"),
            ),
            "0.1.0", 4,
        )!!
        assertEquals("hivowa-android-v0.2.0-build.6", u.tag)
        assertEquals(6, u.build)
        assertEquals("0.2.0", u.version)
    }

    @Test
    fun commonRelease() {
        val tag = "hivowa-v0.2.0-build.8"
        val base = "${Updater.RELEASE_PREFIX}$tag/"
        val both = Updater.Release(
            tag, false, false,
            listOf(
                Updater.Asset("HivoWA-0.2.0-windows-x64-setup.exe", base + "HivoWA-0.2.0-windows-x64-setup.exe"),
                Updater.Asset("SHA256SUMS-hivowa.txt", base + "SHA256SUMS-hivowa.txt"),
                Updater.Asset("HivoWA-0.2.0-android.apk", base + "HivoWA-0.2.0-android.apk"),
                Updater.Asset(Updater.SUMS_NAME, base + Updater.SUMS_NAME),
            ),
        )
        // a Windows-only release (up to 0.1.7) has no APK and is skipped
        val windowsOnly = Updater.Release(
            "hivowa-v0.3.0-build.9", false, false,
            listOf(Updater.Asset("SHA256SUMS-hivowa.txt", "${Updater.RELEASE_PREFIX}hivowa-v0.3.0-build.9/SHA256SUMS-hivowa.txt")),
        )
        val u = Updater.pick(listOf(windowsOnly, both, rel("hivowa-android-v0.1.1-build.7")), "0.1.1", 7)!!
        assertEquals(tag, u.tag)
        assertEquals(base + "HivoWA-0.2.0-android.apk", u.apkUrl)
        assertEquals(base + Updater.SUMS_NAME, u.sumsUrl)
        // the bridge release of the same build is not newer than the common one
        assertNull(Updater.pick(listOf(both, rel("hivowa-android-v0.2.0-build.8")), "0.2.0", 8))
    }

    @Test
    fun foreignUrlsRefused() {
        assertNull(Updater.pick(listOf(rel("hivowa-android-v0.2.0-build.6", apkUrl = "https://evil.example/x.apk")), "0.1.0", 1))
    }

    @Test
    fun releasesJson() {
        val json = """[{"tag_name":"hivowa-android-v0.2.0-build.2","draft":false,"prerelease":false,
            "assets":[{"name":"a.apk","browser_download_url":"https://x/a.apk"}]}]"""
        val r = Updater.parseReleases(json)
        assertEquals("hivowa-android-v0.2.0-build.2", r[0].tag)
        assertEquals("a.apk", r[0].assets[0].name)
    }

    @Test
    fun sums() {
        val s = "${"a".repeat(64)}  HivoWA-0.2.0-android.apk\n"
        assertEquals("a".repeat(64), Updater.expectedSum(s, "HivoWA-0.2.0-android.apk"))
        assertNull(Updater.expectedSum(s, "other.apk"))
    }

    /** Signed by .github/scripts/minisign.mjs with the real Hivo WA key (same vector as hivowa/src/update.rs). */
    private val signedSums = "x  a.exe\n"
    private val signedSig = "untrusted comment: signature from Hivo WA update key 806BBCF0A4B204D5\n" +
        "RUTVBLKk8LxrgBipqcJiTY5dzOLVRIj19ZZ77Dct4/NsXeuchLl4MHBAVTlUKrV+Oy7URVyOzcJISB2AAusPwsgXDBngmNzFoA4=\n" +
        "trusted comment: timestamp:1\tfile:S.txt\ttag:hivowa-v9.9.9-build.1\n" +
        "yGVN77lNUao047fn2J6QLeuKnKNzk6DnL3C2c7tHGMicPlKtxIslnW6GbPeRFeMSishKU7t8UFysnhnfK6NqBg==\n"

    @Test
    fun realSignature() {
        Updater.checkSignature(signedSums.toByteArray(), signedSig, "hivowa-v9.9.9-build.1")
        assertThrows(Minisign.Invalid::class.java) {
            Updater.checkSignature(signedSums.toByteArray(), signedSig, "hivowa-v9.9.9-build.2")
        }
        assertThrows(Minisign.Invalid::class.java) {
            Updater.checkSignature(signedSums.replace('a', 'b').toByteArray(), signedSig, "hivowa-v9.9.9-build.1")
        }
        // a changed trusted comment breaks the global signature
        assertThrows(Minisign.Invalid::class.java) {
            Updater.checkSignature(signedSums.toByteArray(), signedSig.replace("build.1", "build.7"), "hivowa-v9.9.9-build.7")
        }
    }
}
