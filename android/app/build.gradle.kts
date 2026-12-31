import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

/** Puts the built web engine (web/dist) into the APK as assets/web. Falls back to a small notice page. */
abstract class PrepareWebAssets @Inject constructor(private val files: FileSystemOperations) : DefaultTask() {
    /** A file collection, so a folder that does not exist yet is not an error. */
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val webDist: ConfigurableFileCollection

    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val placeholder: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @TaskAction
    fun copy() {
        val dist = webDist.singleFile
        val built = dist.resolve("index.html").isFile
        if (!built) {
            logger.warn("w: web engine not found at $dist. The APK will only show a placeholder page.")
            logger.warn("w: run `npm ci && npm run build` in web/ first, then build the app again.")
        }
        files.sync {
            from(if (built) dist else placeholder)
            exclude("**/*.map")
            into(output.dir("web"))
        }
    }
}

val prepareWebAssets = tasks.register<PrepareWebAssets>("prepareWebAssets") {
    // -PwebDist=/some/folder builds with another copy of the engine.
    webDist.from(rootDir.resolve(providers.gradleProperty("webDist").getOrElse("../web/dist")))
    placeholder.set(layout.projectDirectory.dir("src/placeholder"))
}

android {
    namespace = "app.afterglow"
    compileSdk = 35
    buildToolsVersion = "35.0.0"

    defaultConfig {
        applicationId = "app.afterglow"
        minSdk = 29
        targetSdk = 35
        versionCode = 17
        versionName = "1.4.10"
    }

    signingConfigs {
        // A personal sideload key with well-known passwords. It exists so that every build, local or CI, debug or
        // release, installs over the previous one. It proves nothing about who built the APK.
        create("sideload") {
            storeFile = rootDir.resolve("keystore/afterglow-debug.jks")
            storePassword = "android"
            keyAlias = "afterglow"
            keyPassword = "android"
        }
    }

    buildTypes {
        // The translator is native code. The tablet needs one kind of it, the emulator another.
        debug {
            signingConfig = signingConfigs.getByName("sideload")
            ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
        }
        release {
            signingConfig = signingConfigs.getByName("sideload")
            ndk { abiFilters += "arm64-v8a" }
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        // Already compressed; storing them as is lets the WebView read them without inflating.
        noCompress += listOf("woff2", "webp", "avif")
    }

    packaging {
        resources.excludes += listOf("META-INF/*.version", "META-INF/**/LICENSE*", "kotlin/**", "DebugProbesKt.bin")
        // Packed in the APK and unpacked when installing: half the size to download.
        jniLibs.useLegacyPackaging = true
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = false
        // Versions are pinned to what compileSdk 35 supports.
        disable += listOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(prepareWebAssets, PrepareWebAssets::output)
    }
}

dependencies {
    implementation(libs.androidx.core)
    implementation(libs.androidx.activity)
    implementation(libs.androidx.webkit)
    implementation(libs.media3.exoplayer)
    implementation(libs.media3.session)
    implementation(libs.mlkit.translate)
    implementation(libs.mlkit.language)

    testImplementation(libs.junit)
    testImplementation(libs.json)
}
