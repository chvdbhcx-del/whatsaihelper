plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The version lives here; the build number is HIVOWA_BUILD (the CI run, 0 for a hand build).
// The in-app updater compares both with the hivowa-v<version>-build.<n> releases (one for both apps: the
// version must equal hivowa/Cargo.toml, hivowa.yml checks it).
val appVersion = "0.1.1"
val buildNumber = (System.getenv("HIVOWA_BUILD") ?: "0").toInt()
require(buildNumber in 0..999) { "HIVOWA_BUILD must be 0..999" }
val (vMajor, vMinor, vPatch) = appVersion.split(".").map { it.toInt() }

android {
    namespace = "app.hivo.wa"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.hivo.wa"
        minSdk = 26
        targetSdk = 36
        versionCode = ((vMajor * 100 + vMinor) * 100 + vPatch) * 1000 + buildNumber
        versionName = appVersion
        buildConfigField("int", "HIVOWA_BUILD", buildNumber.toString())
    }

    // Release key: HIVOWA_KEYSTORE (file) + HIVOWA_KEYSTORE_PASSWORD, alias "hivowa". Every release and every
    // test APK must be signed with it, or Android refuses to install an update over the installed app.
    val keystore = System.getenv("HIVOWA_KEYSTORE")?.let { file(it) }?.takeIf { it.isFile }
    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = keystore
                storePassword = System.getenv("HIVOWA_KEYSTORE_PASSWORD")
                keyAlias = "hivowa"
                keyPassword = System.getenv("HIVOWA_KEYSTORE_PASSWORD")
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources.excludes += setOf("META-INF/versions/**", "META-INF/*.kotlin_module", "**/*.properties")
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all { test ->
            // what was expected and what came, in the log of the build
            test.testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
            (project.findProperty("hivo.shots") as String?)?.let { test.systemProperty("hivo.shots", it) }
        }
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
        disable += setOf("GradleDependency", "NewerVersionAvailable", "OldTargetApi", "AndroidGradlePluginVersion")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    // the three buttons of the capsule (Dock) as separate ones for TalkBack
    implementation("androidx.customview:customview:1.1.0")
    implementation("androidx.webkit:webkit:1.18.0")
    // Ed25519 + BLAKE2b for the minisign signature of updates (R8 keeps only what is used)
    implementation("org.bouncycastle:bcprov-jdk18on:1.82")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    // renders the real account strip on the JVM (AccountBarRenderTest), screenshots with -Phivo.shots=<dir>
    testImplementation("org.robolectric:robolectric:4.18.1")
}

// Shared with the Windows app (hivowa/): the Hivo tokens and icons, the WhatsApp page's motion layer and the module
// pages (ui/ → assets/ui/), and the scripts the modules run in a WhatsApp page (src/*.js → assets/inject/)
val hivoUi = tasks.register<Copy>("hivoUi") {
    into(layout.buildDirectory.dir("generated/hivo-ui"))
    from(rootProject.file("../hivowa/ui")) {
        include("family.css", "fonts/*", "logo.png", "hivo.css", "number.js", "icons.js", "family-icons.js", "motion.js", "autoreply.js", "autoreply.css", "repeat.js", "repeat.css",
            "templates.js", "night.js", "sort.js", "backup.js", "lockset.js", "groups.js", "groups.css", "broadcast.js", "broadcast.css", "net.css", "net.js", "inbox.js", "inbox.css", "motion.css")
        into("ui")
    }
    from(rootProject.file("../hivowa/src")) {
        include("font.js", "autoreply.js", "broadcast.js", "repeat.js", "templates.js", "labels.js", "personal.js", "own.js")
        into("inject")
    }
}
android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/hivo-ui"))
tasks.named("preBuild") { dependsOn(hivoUi) }
