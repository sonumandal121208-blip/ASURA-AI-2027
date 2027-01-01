# Keep the origin-checked WebView JavaScript bridge methods intact
-keepclassmembers class com.asura.companion.AsuraBridgeInterface {
    @android.webkit.JavascriptInterface <methods>;
}

# OkHttp release rules
-dontwarn okhttp3.**
-dontwarn okio.**
