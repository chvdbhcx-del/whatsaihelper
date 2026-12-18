# The settings page calls these through addJavascriptInterface
-keepclassmembers class app.hivo.wa.SettingsPanel$SettingsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-dontwarn org.bouncycastle.**
