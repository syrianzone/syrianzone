// The Syrian Zone API client: Retrofit interfaces and kotlinx.serialization
// models generated from docs/reference/openapi.json. Everything under
// src/main/kotlin is written by scripts/generate.sh — never edit it by hand.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    api(libs.retrofit)
    api(libs.okhttp)
    api(libs.kotlinx.serialization.json)
    implementation(libs.retrofit.kotlinx.serialization)

    testImplementation(libs.junit)
}

// The generator, pinned in the version catalog and resolved like any other
// dependency; scripts/generate.sh runs it through this task.
val openApiGenerator: Configuration by configurations.creating

dependencies {
    openApiGenerator(libs.openapi.generator.cli)
}

tasks.register<JavaExec>("generateApi") {
    description = "Generates the API client from the filtered spec (run scripts/generate.sh instead)."
    group = "openapi"
    classpath = openApiGenerator
    mainClass.set("org.openapitools.codegen.OpenAPIGenerator")
    val spec = providers.gradleProperty("spec")
    val output = layout.buildDirectory.dir("openapi")
    outputs.upToDateWhen { false }
    val outputDir = output.map { it.asFile }
    doFirst { outputDir.get().deleteRecursively() }
    argumentProviders.add(
        CommandLineArgumentProvider {
            listOf(
                "generate",
                "--input-spec",
                spec.get(),
                "--generator-name",
                "kotlin",
                "--library",
                "jvm-retrofit2",
                "--output",
                output.get().asFile.path,
                "--package-name",
                "zone.syrian.api",
                "--type-mappings",
                "number=kotlin.Double",
                "--additional-properties",
                listOf(
                    "serializationLibrary=kotlinx_serialization",
                    "useCoroutines=true",
                    "enumUnknownDefaultCase=true",
                    "omitGradleWrapper=true",
                    "sourceFolder=src/main/kotlin",
                ).joinToString(","),
                "--global-property",
                "apiDocs=false,modelDocs=false,apiTests=false,modelTests=false",
            )
        },
    )
}
