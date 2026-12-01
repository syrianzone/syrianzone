package zone.syrian.android.core.network

import retrofit2.Converter
import retrofit2.Retrofit
import java.lang.reflect.Type

/**
 * The generated query enums (`deirMinusEzMinusZor("deir-ez-zor")`, `_3(3)`)
 * carry their wire value in `value`, but Retrofit writes a query parameter
 * with `toString()`, which is the Kotlin constant name. This sends `value`.
 */
object EnumQueryConverterFactory : Converter.Factory() {
    override fun stringConverter(
        type: Type,
        annotations: Array<out Annotation>,
        retrofit: Retrofit,
    ): Converter<*, String>? {
        val enumClass = (type as? Class<*>)?.takeIf { it.isEnum } ?: return null
        val getter = runCatching { enumClass.getMethod("getValue") }.getOrNull() ?: return null
        return Converter<Any, String> { getter.invoke(it).toString() }
    }
}
