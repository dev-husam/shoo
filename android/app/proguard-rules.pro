# Shoo! release shrinking rules (R8, see android/app/build.gradle).
#
# Capacitor's own consumer rules (shipped in @capacitor/android) already keep every
# @CapacitorPlugin class and its @PluginMethod methods, which the bridge finds by reflection
# using the class names in assets/capacitor.plugins.json. The default
# proguard-android-optimize.txt keeps @JavascriptInterface methods used by the WebView bridge.

# Keep line numbers so Play Console can de-obfuscate crash stack traces with mapping.txt
# (the release workflow uploads mapping.txt next to the .aab).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Belt and braces for the WebView bridge: any class exposing a JS interface keeps it.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
