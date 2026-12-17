import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Phiên bản đọc từ android/version.properties (sửa ở đó, không sửa ở đây)
val versionProps = Properties().apply {
    rootProject.file("version.properties").inputStream().use { load(it) }
}
val appVersionName: String = versionProps.getProperty("versionName", "1.0.0")
val appVersionCode: Int = versionProps.getProperty("versionCode", "1").toInt()

// Khoá ký APK: ưu tiên biến môi trường (GitHub Secrets), không có thì dùng khoá trong android/keystore/.
// Giữ nguyên khoá giữa các bản thì app mới cài đè (cập nhật) được.
val ksFile = System.getenv("SONGTV_KEYSTORE")?.takeIf { it.isNotBlank() }
    ?.let { file(it) } ?: rootProject.file("keystore/songtv-release.jks")
val ksPass = System.getenv("SONGTV_KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() } ?: "songtv-apk-2026"
val ksAlias = System.getenv("SONGTV_KEY_ALIAS")?.takeIf { it.isNotBlank() } ?: "songtv"
val ksKeyPass = System.getenv("SONGTV_KEY_PASSWORD")?.takeIf { it.isNotBlank() } ?: ksPass

android {
    namespace = "vn.songtv.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "vn.songtv.app"
        minSdk = 21
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
    }

    signingConfigs {
        create("release") {
            storeFile = ksFile
            storePassword = ksPass
            keyAlias = ksAlias
            keyPassword = ksKeyPass
        }
    }

    lint { checkReleaseBuilds = false; abortOnError = false }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            signingConfig = signingConfigs.getByName("release")
        }
    }
    buildFeatures {
        buildConfig = true
        compose = true // giao diện TV (thư mục tv/)
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    packaging { resources.excludes += setOf("META-INF/*.kotlin_module") }
}

// Tên file APK: SongTV-<version>.apk
android.applicationVariants.all {
    val variant = this
    outputs.all {
        (this as com.android.build.gradle.internal.api.BaseVariantOutputImpl).outputFileName =
            "SongTV-${variant.versionName}${if (variant.buildType.name == "debug") "-debug" else ""}.apk"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.4.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.4.1")
    implementation("com.google.zxing:core:3.5.3")
    implementation("androidx.media3:media3-ui:1.4.1")
    implementation("io.coil-kt:coil:2.7.0")

    // Giao diện TV (Jetpack Compose) — phong cách giống PhimTV
    val composeBom = platform("androidx.compose:compose-bom:2024.09.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
