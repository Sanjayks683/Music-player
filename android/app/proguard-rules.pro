# The web engine calls these by name.
-keepclassmembers,allowoptimization class app.afterglow.stage.JsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes RuntimeVisibleAnnotations,JavascriptInterface

# Readable stack traces in logcat.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# ML Kit, the translator. Its libraries bring their own rules, but two things are found by name only: the parts it lists
# in the manifest, and what its native code calls back. A mistake there would end the app, not just the translation.
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-keep class com.google.mlkit.nl.translate.internal.TranslateJni { *; }
-keep class com.google.mlkit.nl.languageid.IdentifiedLanguage { *; }
-keep class com.google.mlkit.nl.languageid.bundled.internal.ThickLanguageIdentifier { *; }
