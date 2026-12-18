package app.hivo.wa

import android.app.Application

class HivoApp : Application() {
    val hub by lazy { Hub(this) }
}
