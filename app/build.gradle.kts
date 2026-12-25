plugins {
  alias(libs.plugins.android.application)
}

android {
  namespace = "no.kianosh.inventarium"
  compileSdk = 36

  defaultConfig {
    applicationId = "no.kianosh.inventarium"
    minSdk = 26
    targetSdk = 36
    // GitHub builds set these (see .github/workflows/release.yml); local builds stay 1 / "1.0".
    versionCode = (System.getenv("APP_VERSION_CODE") ?: "1").toInt()
    versionName = System.getenv("APP_VERSION_NAME") ?: "1.0"
    // Where the app looks for updates: the releases of this GitHub repository.
    // The text recognition model brings native code for every processor type (about 10 MB each).
    // Phones from the last ten years are 64-bit ARM, so only that one is packed.
    ndk { abiFilters += listOf("arm64-v8a") }
    buildConfigField("String", "UPDATE_REPO", "\"${System.getenv("GITHUB_REPOSITORY") ?: "Kianosh-Solheim/inventarium"}\"")
  }

  signingConfigs {
    create("release") {
      storeFile = file(System.getenv("KEYSTORE_PATH") ?: "${rootDir}/release.jks")
      storePassword = System.getenv("STORE_PASSWORD")
      keyAlias = System.getenv("KEY_ALIAS") ?: "upload"
      keyPassword = System.getenv("KEY_PASSWORD")
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      // Signed with the release key when it is there (GitHub builds); otherwise left unsigned.
      val key = file(System.getenv("KEYSTORE_PATH") ?: "${rootDir}/release.jks")
      signingConfig = if (key.exists()) signingConfigs.getByName("release") else null
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures { buildConfig = true }

  testOptions { unitTests.isReturnDefaultValues = true }

  dependenciesInfo {
    includeInApk = false
    includeInBundle = false
  }
}

dependencies {
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.activity)
  implementation(libs.androidx.webkit)
  implementation(libs.androidx.work)
  implementation(libs.androidx.documentfile)
  implementation(libs.gms.code.scanner)
  implementation(libs.mlkit.text.recognition)
  implementation(libs.androidx.fragment)
  testImplementation(libs.junit)
  testImplementation(libs.json)
}
