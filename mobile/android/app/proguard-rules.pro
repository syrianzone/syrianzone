-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
# Retrofit interfaces are resolved by reflection.
-keep,allowobfuscation interface zone.syrian.api.apis.**
# EnumQueryConverterFactory reads each generated query enum's wire value
# through its `getValue` accessor, by reflection.
-keepclassmembers enum zone.syrian.api.apis.** { public *** getValue(); }
