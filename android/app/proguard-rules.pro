# The web engine calls these by name.
-keepclassmembers,allowoptimization class app.afterglow.stage.JsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes RuntimeVisibleAnnotations,JavascriptInterface

# Readable stack traces in logcat.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
