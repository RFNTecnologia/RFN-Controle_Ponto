import java.util.Properties
import org.gradle.api.GradleException

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Carrega as configurações do arquivo secrets.properties
val localProperties = Properties()
val localPropertiesFile = rootProject.file("secrets.properties")

if (!localPropertiesFile.isFile) {
    throw GradleException(
        "Arquivo secrets.properties não encontrado na raiz do projeto."
    )
}

localPropertiesFile.inputStream().use {
    localProperties.load(it)
}

val supabaseUrl =
    localProperties.getProperty("SUPABASE_URL")?.trim().orEmpty()

val supabasePublishableKey =
    localProperties.getProperty("SUPABASE_PUBLISHABLE_KEY")?.trim().orEmpty()

if (supabaseUrl.isBlank()) {
    throw GradleException("SUPABASE_URL está vazia no secrets.properties.")
}

if (supabasePublishableKey.isBlank()) {
    throw GradleException(
        "SUPABASE_PUBLISHABLE_KEY está vazia no secrets.properties."
    )
}

android {
    namespace = "com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto"

    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }

    defaultConfig {
        applicationId = "com.example.rfntecnologiadesenvolvimentosoluesparasoftwarepontofcil_sistemadecontroledeponto"

        minSdk = 26
        targetSdk = 36

        versionCode = 1
        versionName = "1.0"

        testInstrumentationRunner =
            "androidx.test.runner.AndroidJUnitRunner"

        // Configurações de conexão com Supabase
        buildConfigField(
            "String",
            "SUPABASE_URL",
            "\"$supabaseUrl\""
        )

        buildConfigField(
            "String",
            "SUPABASE_PUBLISHABLE_KEY",
            "\"$supabasePublishableKey\""
        )
    }

    buildTypes {
        release {
            optimization {
                enable = false
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // Jetpack Compose
    implementation(platform(libs.androidx.compose.bom))

    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.runtime)
    implementation(libs.androidx.compose.foundation)

    // Android
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)

    // Supabase
    implementation(platform(libs.supabase.bom))
    implementation(libs.supabase.auth)
    implementation(libs.supabase.postgrest)
    implementation(libs.supabase.storage)

    // Cliente HTTP para Android
    implementation(libs.ktor.client.android)

    // Testes
    testImplementation(libs.junit)

    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.junit)

    // Ferramentas de desenvolvimento
    debugImplementation(libs.androidx.compose.ui.test.manifest)
    debugImplementation(libs.androidx.compose.ui.tooling)
}
