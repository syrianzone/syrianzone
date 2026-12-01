plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.hilt) apply false
    alias(libs.plugins.spotless)
}

// ktlint (with the Compose rules) formats and lints every hand-written Kotlin
// file; api/src/main/kotlin belongs to the OpenAPI generator and is skipped.
spotless {
    // Settings live here rather than in an .editorconfig, which the repo ignores.
    val ktlintRules =
        mapOf(
            "ktlint_code_style" to "ktlint_official",
            "max_line_length" to "140",
            // Composables are named like types (HomeScreen).
            "ktlint_function_naming_ignore_when_annotated_with" to "Composable",
            // Whether the chosen theme is dark (it can differ from the device's setting).
            "compose_allowed_composition_locals" to "LocalDarkTheme",
        )
    kotlin {
        target("app/src/**/*.kt", "api/src/test/**/*.kt")
        ktlint(libs.versions.ktlint.get())
            .editorConfigOverride(ktlintRules)
            .customRuleSets(
                listOf(
                    libs.compose.rules.ktlint
                        .get()
                        .toString(),
                ),
            )
    }
    kotlinGradle {
        target("*.gradle.kts", "*/build.gradle.kts")
        ktlint(libs.versions.ktlint.get()).editorConfigOverride(ktlintRules)
    }
}
