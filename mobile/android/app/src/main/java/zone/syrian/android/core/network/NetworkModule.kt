package zone.syrian.android.core.network

import android.content.Context
import android.os.Build
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.serialization.json.Json
import okhttp3.Cache
import okhttp3.CacheControl
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import zone.syrian.android.BuildConfig
import zone.syrian.api.apis.BootstrapApi
import zone.syrian.api.apis.CrossingApiApi
import zone.syrian.api.apis.EventsApi
import zone.syrian.api.apis.GlobalSearchApi
import zone.syrian.api.apis.PhonebookApiApi
import zone.syrian.api.apis.PlaceApi
import zone.syrian.api.apis.PrayerApi
import zone.syrian.api.apis.WeatherApi
import zone.syrian.api.infrastructure.Serializer
import java.io.IOException
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

/**
 * One HTTP client for the API and images. Internet in Syria is slow and paid
 * by the megabyte, so responses go through a disk cache that honours the
 * server's `Cache-Control`/`ETag` (a repeat visit is a 304 or nothing at all),
 * and when the network is gone a GET falls back to whatever is cached.
 */
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {
    const val BASE_URL = "https://syrian.zone/api/"
    private const val HTTP_CACHE_BYTES = 32L * 1024 * 1024
    private const val STALE_DAYS = 30

    @Provides
    @Singleton
    fun json(): Json =
        Json {
            serializersModule = Serializer.kotlinxSerializationAdapters
            ignoreUnknownKeys = true
            // A nullable field the server leaves out reads as null.
            explicitNulls = false
            coerceInputValues = true
        }

    @Provides
    @Singleton
    fun okHttpClient(
        @ApplicationContext context: Context,
    ): OkHttpClient =
        OkHttpClient
            .Builder()
            .cache(Cache(context.cacheDir.resolve("http"), HTTP_CACHE_BYTES))
            .addInterceptor(UserAgentInterceptor)
            .addInterceptor(OfflineFallbackInterceptor)
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()

    @Provides
    @Singleton
    fun retrofit(
        client: OkHttpClient,
        json: Json,
    ): Retrofit =
        Retrofit
            .Builder()
            .baseUrl(BASE_URL)
            .client(client)
            .addConverterFactory(EnumQueryConverterFactory)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()

    @Provides fun bootstrapApi(retrofit: Retrofit): BootstrapApi = retrofit.create(BootstrapApi::class.java)

    @Provides fun searchApi(retrofit: Retrofit): GlobalSearchApi = retrofit.create(GlobalSearchApi::class.java)

    @Provides fun phonebookApi(retrofit: Retrofit): PhonebookApiApi = retrofit.create(PhonebookApiApi::class.java)

    @Provides fun crossingApi(retrofit: Retrofit): CrossingApiApi = retrofit.create(CrossingApiApi::class.java)

    @Provides fun placeApi(retrofit: Retrofit): PlaceApi = retrofit.create(PlaceApi::class.java)

    @Provides fun prayerApi(retrofit: Retrofit): PrayerApi = retrofit.create(PrayerApi::class.java)

    @Provides fun weatherApi(retrofit: Retrofit): WeatherApi = retrofit.create(WeatherApi::class.java)

    @Provides fun eventsApi(retrofit: Retrofit): EventsApi = retrofit.create(EventsApi::class.java)

    private object UserAgentInterceptor : Interceptor {
        private val userAgent = "SyrianZoneAndroid/${BuildConfig.VERSION_NAME} (Android ${Build.VERSION.RELEASE})"

        override fun intercept(chain: Interceptor.Chain): Response =
            chain.proceed(
                chain
                    .request()
                    .newBuilder()
                    .header("User-Agent", userAgent)
                    .header("Accept", "application/json")
                    .build(),
            )
    }

    /** Offline, a GET is answered from the cache however old the copy is (up to a month). */
    private object OfflineFallbackInterceptor : Interceptor {
        override fun intercept(chain: Interceptor.Chain): Response {
            val request = chain.request()
            return try {
                chain.proceed(request)
            } catch (error: IOException) {
                if (request.method != "GET") throw error
                val cacheOnly =
                    CacheControl
                        .Builder()
                        .onlyIfCached()
                        .maxStale(STALE_DAYS, TimeUnit.DAYS)
                        .build()
                val cached = chain.proceed(request.newBuilder().cacheControl(cacheOnly).build())
                if (!cached.isSuccessful) {
                    cached.close()
                    throw error
                }
                cached
            }
        }
    }
}
